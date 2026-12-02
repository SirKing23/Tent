import type { SQLiteDatabase } from "expo-sqlite";

import { getDatabase } from "../../../services/database";
import { createTimestampId } from "../../../utils/id";
import type { Property } from "../../properties/types";
import {
  contractMatchesDraft,
  getDateOnly,
  getInitialContractStatus,
  getInitialTenancyStatus,
  pickCurrentContract,
} from "../logic/occupancy";
import {
  parseContractReminder,
  serializeContractReminder,
} from "../logic/paymentSchedule";
import type {
  AssignTenantInput,
  Contract,
  ContractDraft,
  ContractStatus,
  Tenancy,
  TenancyStatus,
} from "../types";

type TenancyRow = {
  id: string;
  property_id: string;
  tenant_id: string;
  move_in_date: string;
  move_out_date: string | null;
  status: TenancyStatus;
  move_out_reason: string;
  notes: string;
  created_at: string;
};

type ContractRow = {
  id: string;
  tenancy_id: string;
  contract_number: string;
  start_date: string;
  end_date: string | null;
  monthly_rent: number;
  security_deposit: number;
  advance_payment: number;
  payment_frequency: Contract["paymentFrequency"];
  payment_due_day: number | null;
  payment_weekday: number | null;
  payment_due_dates: string;
  reminder: string | null;
  lease_type: Contract["leaseType"];
  terms: string;
  status: ContractStatus;
  termination_date: string | null;
  termination_reason: string;
  created_at: string;
};

const parseDueDates = (raw: string | null | undefined): string[] => {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    return [];
  }
};

const mapTenancyRow = (row: TenancyRow): Tenancy => ({
  id: row.id,
  propertyId: row.property_id,
  tenantId: row.tenant_id,
  moveInDate: row.move_in_date,
  moveOutDate: row.move_out_date,
  status: row.status,
  moveOutReason: row.move_out_reason,
  notes: row.notes,
  createdAt: row.created_at,
});

const mapContractRow = (row: ContractRow): Contract => ({
  id: row.id,
  tenancyId: row.tenancy_id,
  contractNumber: row.contract_number,
  startDate: row.start_date,
  endDate: row.end_date,
  monthlyRent: row.monthly_rent,
  securityDeposit: row.security_deposit,
  advancePayment: row.advance_payment,
  paymentFrequency: row.payment_frequency,
  paymentDueDay: row.payment_due_day,
  paymentWeekday: row.payment_weekday,
  paymentDueDates: parseDueDates(row.payment_due_dates),
  reminder: parseContractReminder(row.reminder),
  leaseType: row.lease_type,
  terms: row.terms,
  status: row.status,
  terminationDate: row.termination_date,
  terminationReason: row.termination_reason,
  createdAt: row.created_at,
});

export async function getTenancies(): Promise<Tenancy[]> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TenancyRow>(
      "SELECT * FROM tenancies ORDER BY move_in_date DESC, rowid DESC",
    );
    return rows.map(mapTenancyRow);
  } catch (error) {
    console.error("Unable to load tenancies:", error);
    return [];
  }
}

export async function getContracts(): Promise<Contract[]> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ContractRow>(
      "SELECT * FROM contracts ORDER BY start_date DESC, rowid DESC",
    );
    return rows.map(mapContractRow);
  } catch (error) {
    console.error("Unable to load contracts:", error);
    return [];
  }
}

const nextContractNumber = (count: number): string =>
  `C-${String(count + 1).padStart(4, "0")}`;

const parseTenantIds = (raw: string | undefined): string[] => {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    return [];
  }
};

const insertContractRow = async (
  db: SQLiteDatabase,
  {
    tenancyId,
    draft,
    status,
    createdAt,
  }: {
    tenancyId: string;
    draft: ContractDraft;
    status: ContractStatus;
    createdAt: string;
  },
): Promise<void> => {
  const countRow = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM contracts",
  );

  await db.runAsync(
    `INSERT INTO contracts (
      id, tenancy_id, contract_number, start_date, end_date, monthly_rent,
      security_deposit, advance_payment, payment_frequency, payment_due_day,
      payment_weekday, payment_due_dates, reminder,
      lease_type, terms, status, termination_date, termination_reason,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?)`,
    createTimestampId(),
    tenancyId,
    nextContractNumber(countRow?.count ?? 0),
    draft.startDate,
    draft.endDate,
    draft.monthlyRent,
    draft.securityDeposit,
    draft.advancePayment,
    draft.paymentFrequency,
    draft.paymentDueDay,
    draft.paymentWeekday,
    JSON.stringify(draft.paymentDueDates),
    serializeContractReminder(draft.reminder),
    draft.leaseType,
    draft.terms,
    status,
    createdAt,
    createdAt,
  );
};

const setPropertyTenant = async (
  db: SQLiteDatabase,
  {
    propertyId,
    tenantId,
    monthlyRent,
  }: { propertyId: string; tenantId: string; monthlyRent: number | null },
): Promise<void> => {
  const row = await db.getFirstAsync<{ tenant_ids: string }>(
    "SELECT tenant_ids FROM properties WHERE id = ?",
    propertyId,
  );
  const current = parseTenantIds(row?.tenant_ids);
  const next = current.includes(tenantId) ? current : [...current, tenantId];
  await db.runAsync(
    "UPDATE properties SET tenant_ids = ?, monthly_rent = ? WHERE id = ?",
    JSON.stringify(next),
    monthlyRent !== null && monthlyRent > 0 ? monthlyRent : null,
    propertyId,
  );
};

/**
 * Starts a new tenancy and its first contract, links the tenant to the
 * property, and mirrors the contract rent into Monthly Billing.
 */
export async function assignTenant(
  input: AssignTenantInput,
  {
    updateProperty = true,
    withContract = true,
  }: { updateProperty?: boolean; withContract?: boolean } = {},
): Promise<void> {
  const db = await getDatabase();
  const today = getDateOnly();
  const now = new Date().toISOString();
  const tenancyId = createTimestampId();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO tenancies (
        id, property_id, tenant_id, move_in_date, move_out_date, status,
        move_out_reason, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, ?, '', ?, ?, ?)`,
      tenancyId,
      input.propertyId,
      input.tenantId,
      input.moveInDate,
      getInitialTenancyStatus(input.moveInDate, today),
      input.notes,
      now,
      now,
    );

    if (withContract) {
      await insertContractRow(db, {
        tenancyId,
        draft: input,
        status: getInitialContractStatus(input.startDate, today),
        createdAt: now,
      });
    }

    if (updateProperty) {
      await setPropertyTenant(db, {
        propertyId: input.propertyId,
        tenantId: input.tenantId,
        monthlyRent: input.monthlyRent,
      });
    }
  });
}

/**
 * Ends the occupancy without deleting anything: the tenancy is completed, open
 * contracts close, and the tenant leaves the property's current occupants.
 */
export async function recordMoveOut(
  {
    tenancy,
    contracts,
    moveOutDate,
    reason,
    notes,
  }: {
    tenancy: Tenancy;
    contracts: readonly Contract[];
    moveOutDate: string;
    reason: string;
    notes: string;
  },
  { updateProperty = true }: { updateProperty?: boolean } = {},
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE tenancies
       SET move_out_date = ?, status = 'Completed', move_out_reason = ?,
           notes = ?, updated_at = ?
       WHERE id = ?`,
      moveOutDate,
      reason,
      notes || tenancy.notes,
      now,
      tenancy.id,
    );

    for (const contract of contracts) {
      if (contract.status !== "Active" && contract.status !== "Upcoming") {
        continue;
      }
      const closedStatus: ContractStatus =
        contract.endDate !== null && contract.endDate <= moveOutDate
          ? "Expired"
          : "Terminated";
      await db.runAsync(
        `UPDATE contracts
         SET status = ?, termination_date = ?, termination_reason = ?,
             updated_at = ?
         WHERE id = ?`,
        closedStatus,
        moveOutDate,
        reason,
        now,
        contract.id,
      );
    }

    if (!updateProperty) return;

    const row = await db.getFirstAsync<{ tenant_ids: string }>(
      "SELECT tenant_ids FROM properties WHERE id = ?",
      tenancy.propertyId,
    );
    const next = parseTenantIds(row?.tenant_ids).filter(
      (tenantId) => tenantId !== tenancy.tenantId,
    );

    // Keep the saved rent: it documents the last agreed amount, and Monthly
    // Billing only charges it for months a tenancy actually covers.
    await db.runAsync(
      "UPDATE properties SET tenant_ids = ? WHERE id = ?",
      JSON.stringify(next),
      tenancy.propertyId,
    );
  });
}

/** Adds a renewal contract and keeps the previous one as `Renewed`. */
export async function renewContract({
  previousContract,
  propertyId,
  draft,
}: {
  previousContract: Contract;
  propertyId: string;
  draft: ContractDraft;
}): Promise<void> {
  const db = await getDatabase();
  const today = getDateOnly();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE contracts SET status = 'Renewed', updated_at = ? WHERE id = ?",
      now,
      previousContract.id,
    );
    await insertContractRow(db, {
      tenancyId: previousContract.tenancyId,
      draft,
      status: getInitialContractStatus(draft.startDate, today),
      createdAt: now,
    });
    await db.runAsync(
      "UPDATE properties SET monthly_rent = ? WHERE id = ?",
      draft.monthlyRent > 0 ? draft.monthlyRent : null,
      propertyId,
    );
  });
}

/** Adds a contract to an occupancy that does not have one yet. */
export async function createContractForTenancy({
  tenancyId,
  draft,
}: {
  tenancyId: string;
  draft: ContractDraft;
}): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await insertContractRow(db, {
      tenancyId,
      draft,
      status: getInitialContractStatus(draft.startDate, getDateOnly()),
      createdAt: now,
    });
  });
}

/**
 * Aligns tenancy records with the property's linked tenants after edits made in
 * the property form. The property row is already saved, so these writes leave
 * its tenant list untouched while still closing or opening the matching
 * tenancy/contract.
 *
 * `contractsByTenant` carries the wizard's contract step: those tenants get
 * their contract details, while `skipContracts` records occupancy only.
 */
export async function reconcilePropertyTenants(
  property: Property,
  {
    contractsByTenant,
    skipContracts = false,
    replaceChangedContracts = false,
  }: {
    contractsByTenant?: Readonly<Record<string, ContractDraft>>;
    skipContracts?: boolean;
    /** Terminate a still-open contract when its drafted terms changed. */
    replaceChangedContracts?: boolean;
  } = {},
): Promise<void> {
  const [tenancies, contracts] = await Promise.all([
    getTenancies(),
    getContracts(),
  ]);
  const today = getDateOnly();
  const propertyTenancies = tenancies.filter(
    (tenancy) => tenancy.propertyId === property.id,
  );
  const linkedTenantIds = new Set(property.tenantIds);

  for (const tenancy of propertyTenancies) {
    if (tenancy.status !== "Active") continue;
    if (linkedTenantIds.has(tenancy.tenantId)) continue;

    await recordMoveOut(
      {
        tenancy,
        contracts: contracts.filter(
          (contract) => contract.tenancyId === tenancy.id,
        ),
        moveOutDate: today,
        reason: "",
        notes: "",
      },
      { updateProperty: false },
    );
  }

  const occupied = propertyTenancies.filter(
    (tenancy) =>
      linkedTenantIds.has(tenancy.tenantId) &&
      (tenancy.status === "Active" || tenancy.status === "Upcoming"),
  );
  const occupiedTenantIds = new Set(
    occupied.map((tenancy) => tenancy.tenantId),
  );

  const draftFor = (tenantId: string): ContractDraft =>
    contractsByTenant?.[tenantId] ?? {
      startDate: today,
      endDate: null,
      monthlyRent: property.monthlyRent ?? 0,
      securityDeposit: 0,
      advancePayment: 0,
      paymentFrequency: "Monthly",
      paymentDueDay: new Date(today).getDate(),
      paymentWeekday: null,
      paymentDueDates: [],
      leaseType: "Indefinite",
      terms: "",
    };

  for (const tenantId of property.tenantIds) {
    if (occupiedTenantIds.has(tenantId)) continue;

    await assignTenant(
      {
        propertyId: property.id,
        tenantId,
        moveInDate: today,
        notes: "",
        ...draftFor(tenantId),
      },
      { updateProperty: false, withContract: !skipContracts },
    );
  }

  // Tenants already living here can receive the contract entered in the
  // wizard when their occupancy still has none.
  if (!skipContracts) {
    for (const tenancy of occupied) {
      const draft = contractsByTenant?.[tenancy.tenantId];
      if (!draft) continue;
      const openContracts = contracts.filter(
        (contract) =>
          contract.tenancyId === tenancy.id &&
          (contract.status === "Active" || contract.status === "Upcoming"),
      );
      if (openContracts.length === 0) {
        await createContractForTenancy({ tenancyId: tenancy.id, draft });
        continue;
      }
      if (!replaceChangedContracts) continue;

      const current = pickCurrentContract(openContracts);
      if (!current || contractMatchesDraft(current, draft)) continue;

      // The edited terms become a new contract; the old one stays as history.
      await terminateContract({
        contractId: current.id,
        date: today,
        reason: "Replaced by an edited contract",
      });
      await createContractForTenancy({ tenancyId: tenancy.id, draft });
    }
  }

  // Monthly Billing bills the property's saved rent, so mirror the contracts
  // entered here as the property's total rent.
  const linkedDrafts = Object.entries(contractsByTenant ?? {})
    .filter(([tenantId]) => property.tenantIds.includes(tenantId))
    .map(([, draft]) => draft);
  if (!skipContracts && linkedDrafts.length > 0) {
    const totalRent = linkedDrafts.reduce(
      (total, draft) => total + (draft.monthlyRent > 0 ? draft.monthlyRent : 0),
      0,
    );
    const db = await getDatabase();
    await db.runAsync(
      "UPDATE properties SET monthly_rent = ? WHERE id = ?",
      totalRent > 0 ? totalRent : null,
      property.id,
    );
  }
}

/** Ends the contract only; the tenant keeps occupying the property. */
export async function terminateContract({
  contractId,
  date,
  reason,
}: {
  contractId: string;
  date: string;
  reason: string;
}): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE contracts
     SET status = 'Terminated', termination_date = ?, termination_reason = ?,
         updated_at = ?
     WHERE id = ?`,
    date,
    reason,
    new Date().toISOString(),
    contractId,
  );
}
