import { FIXED_TERM_LEASE_TYPES } from "../../../constants/tenancy";
import type { ValidationResult } from "../../../types/validation";
import { formatDateMDY } from "../../../utils/date";
import { parseDecimal } from "../../../utils/number";
import type { Property } from "../../properties/types";
import type { Tenant } from "../../tenants/types";
import type {
  Contract,
  ContractDraft,
  ContractFormValues,
  ContractStatus,
  LeaseType,
  Tenancy,
  TenancyStatus,
} from "../types";
import { buildContractReminder, generatePaymentDueDates } from "./paymentSchedule";

/** Local calendar date as `YYYY-MM-DD`. */
export const getDateOnly = (date = new Date()): string => {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

export const isFixedTermLease = (leaseType: LeaseType): boolean =>
  (FIXED_TERM_LEASE_TYPES as readonly string[]).includes(leaseType);

/** Parses `YYYY-MM-DD` as a local date; invalid input returns `null`. */
export const parseDateOnly = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return Number.isNaN(date.getTime()) ? null : date;
};

export const toDateOnly = (date: Date): string => getDateOnly(date);

export const formatDateValue = (value: string | null | undefined): string => {
  if (!value) return "—";
  const date = parseDateOnly(value);
  return date ? formatDateMDY(date) : value;
};

/**
 * A contract can pass its end date while the tenant stays. The stored status
 * stays `Active` so occupancy and contract status remain independent.
 */
export const getContractDisplayStatus = (
  contract: Contract,
  today = getDateOnly(),
): ContractStatus => {
  if (
    contract.status === "Active" &&
    contract.endDate !== null &&
    contract.endDate < today
  ) {
    return "Expired";
  }
  return contract.status;
};

export const getInitialTenancyStatus = (
  moveInDate: string,
  today = getDateOnly(),
): TenancyStatus => (moveInDate > today ? "Upcoming" : "Active");

export const getInitialContractStatus = (
  startDate: string,
  today = getDateOnly(),
): ContractStatus => (startDate > today ? "Upcoming" : "Active");

/** Newest contract first; prefers one still running, then one starting soon. */
export const pickCurrentContract = (
  contracts: readonly Contract[],
  today = getDateOnly(),
): Contract | undefined => {
  const sorted = [...contracts].sort((first, second) =>
    second.startDate.localeCompare(first.startDate),
  );
  return (
    sorted.find(
      (contract) => getContractDisplayStatus(contract, today) === "Active",
    ) ??
    sorted.find(
      (contract) => getContractDisplayStatus(contract, today) === "Upcoming",
    ) ??
    sorted[0]
  );
};

export type TenancyWithContracts = {
  tenancy: Tenancy;
  tenant?: Tenant;
  contracts: Contract[];
  currentContract?: Contract;
};

export type PropertyOccupancy = {
  status: "Occupied" | "Vacant";
  /** Tenants linked to the property, including any without a tenancy row. */
  linkedTenants: Tenant[];
  activeTenancy?: TenancyWithContracts;
  upcomingTenancy?: TenancyWithContracts;
  /** Every tenancy for the property, newest first (current one included). */
  history: TenancyWithContracts[];
  /** Most recent tenancy that already ended, used for the vacant state. */
  lastTenancy?: TenancyWithContracts;
};

export const buildPropertyOccupancy = ({
  property,
  tenancies,
  contracts,
  tenants,
  today = getDateOnly(),
}: {
  property: Property | null;
  tenancies: readonly Tenancy[];
  contracts: readonly Contract[];
  tenants: readonly Tenant[];
  today?: string;
}): PropertyOccupancy => {
  if (!property) {
    return { status: "Vacant", linkedTenants: [], history: [] };
  }

  const tenantsById = new Map(tenants.map((tenant) => [tenant.id, tenant]));

  const contractsByTenancy = new Map<string, Contract[]>();
  for (const contract of contracts) {
    const list = contractsByTenancy.get(contract.tenancyId) ?? [];
    list.push(contract);
    contractsByTenancy.set(contract.tenancyId, list);
  }

  const history = tenancies
    .filter((tenancy) => tenancy.propertyId === property.id)
    .map((tenancy): TenancyWithContracts => {
      const tenancyContracts = [
        ...(contractsByTenancy.get(tenancy.id) ?? []),
      ].sort((first, second) =>
        second.startDate.localeCompare(first.startDate),
      );
      return {
        tenancy,
        tenant: tenantsById.get(tenancy.tenantId),
        contracts: tenancyContracts,
        currentContract: pickCurrentContract(tenancyContracts, today),
      };
    })
    .sort((first, second) =>
      second.tenancy.moveInDate.localeCompare(first.tenancy.moveInDate),
    );

  const linkedTenants = property.tenantIds
    .map((tenantId) => tenantsById.get(tenantId))
    .filter((tenant): tenant is Tenant => Boolean(tenant));

  const activeTenancy = history.find(
    (entry) => entry.tenancy.status === "Active",
  );
  const upcomingTenancy = history.find(
    (entry) => entry.tenancy.status === "Upcoming",
  );

  return {
    status:
      activeTenancy || linkedTenants.length > 0 ? "Occupied" : "Vacant",
    linkedTenants,
    activeTenancy,
    upcomingTenancy,
    history,
    lastTenancy: history.find(
      (entry) => entry.tenancy.moveOutDate !== null,
    ),
  };
};

/** `8 months`, `2y 3m`, or `12 days` between move-in and move-out/today. */
export const getTenancyDuration = (
  moveInDate: string,
  moveOutDate: string | null,
  today = getDateOnly(),
): string => {
  const start = parseDateOnly(moveInDate);
  const end = parseDateOnly(moveOutDate ?? today);
  if (!start || !end || end < start) return "—";

  let months =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) months -= 1;

  if (months <= 0) {
    const days = Math.max(
      1,
      Math.round((end.getTime() - start.getTime()) / 86_400_000),
    );
    return `${days} day${days === 1 ? "" : "s"}`;
  }
  if (months < 12) return `${months} month${months === 1 ? "" : "s"}`;

  const years = Math.floor(months / 12);
  const remainder = months % 12;
  return remainder
    ? `${years}y ${remainder}m`
    : `${years} year${years === 1 ? "" : "s"}`;
};

/** Contract defaults for a tenant card: one fixed-term year from today. */
export const defaultContractValues = (
  rent: number | null = null,
): ContractFormValues => {
  const today = new Date();
  const startDate = getDateOnly(today);
  const endDate = getDateOnly(
    new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()),
  );
  return {
    leaseType: "Fixed-term",
    startDate,
    endDate,
    monthlyRent: rent !== null && rent > 0 ? String(rent) : "",
    securityDeposit: "",
    advancePayment: "",
    paymentFrequency: "Monthly",
    paymentDueDay: String(today.getDate()),
    paymentWeekday: String(today.getDay()),
    paymentDueDates: generatePaymentDueDates({
      frequency: "Quarterly",
      firstDueDate: startDate,
      endDate,
    }),
    reminderEnabled: false,
    reminderTimes: {},
    terms: "",
  };
};

export const contractToFormValues = (
  contract: Contract,
): ContractFormValues => ({
  leaseType: contract.leaseType,
  startDate: contract.startDate,
  endDate: contract.endDate ?? "",
  monthlyRent:
    contract.monthlyRent > 0 ? String(contract.monthlyRent) : "",
  securityDeposit:
    contract.securityDeposit > 0 ? String(contract.securityDeposit) : "",
  advancePayment:
    contract.advancePayment > 0 ? String(contract.advancePayment) : "",
  paymentFrequency: contract.paymentFrequency,
  // Older contracts stored no day/weekday; fall back to the start date so the
  // editor opens on a valid schedule instead of an empty one.
  paymentDueDay: contract.paymentDueDay
    ? String(contract.paymentDueDay)
    : String(parseDateOnly(contract.startDate)?.getDate() ?? 1),
  paymentWeekday:
    contract.paymentWeekday !== null
      ? String(contract.paymentWeekday)
      : String(parseDateOnly(contract.startDate)?.getDay() ?? 0),
  paymentDueDates:
    contract.paymentDueDates.length > 0
      ? [...contract.paymentDueDates]
      : generatePaymentDueDates({
          frequency: contract.paymentFrequency,
          firstDueDate: contract.startDate,
          endDate: contract.endDate,
        }),
  reminderEnabled: Boolean(contract.reminder?.slots.length),
  reminderTimes: Object.fromEntries(
    (contract.reminder?.slots ?? []).map((slot) => [slot.offset, slot.time]),
  ) as ContractFormValues["reminderTimes"],
  terms: contract.terms,
});

export const contractValuesToDraft = (
  values: ContractFormValues,
): ContractDraft => {
  const dueDay = Number.parseInt(values.paymentDueDay, 10);
  const weekday = Number.parseInt(values.paymentWeekday, 10);
  return {
    startDate: values.startDate,
    endDate: isFixedTermLease(values.leaseType) ? values.endDate || null : null,
    monthlyRent: parseDecimal(values.monthlyRent) ?? 0,
    securityDeposit: parseDecimal(values.securityDeposit) ?? 0,
    advancePayment: parseDecimal(values.advancePayment) ?? 0,
    paymentFrequency: values.paymentFrequency,
    // Only the field that belongs to the chosen frequency is stored, so the
    // schedule has a single source of truth.
    paymentDueDay:
      values.paymentFrequency === "Monthly" && Number.isInteger(dueDay)
        ? dueDay
        : null,
    paymentWeekday:
      values.paymentFrequency === "Weekly" && Number.isInteger(weekday)
        ? weekday
        : null,
    paymentDueDates:
      values.paymentFrequency === "Monthly" ||
      values.paymentFrequency === "Weekly"
        ? []
        : [...values.paymentDueDates],
    reminder: values.reminderEnabled
      ? buildContractReminder(values.reminderTimes)
      : undefined,
    leaseType: values.leaseType,
    terms: values.terms.trim(),
  };
};

const sameAmount = (first: number, second: number): boolean =>
  Math.abs(first - second) < 0.005;

const sameDates = (first: readonly string[], second: readonly string[]) =>
  first.length === second.length &&
  first.every((date, index) => date === second[index]);

const sameReminder = (
  first: Contract["reminder"],
  second: Contract["reminder"],
): boolean => {
  const slots = (settings: Contract["reminder"]) =>
    (settings?.slots ?? [])
      .map((slot) => `${slot.offset}:${slot.time}`)
      .sort()
      .join("|");
  return slots(first) === slots(second);
};

/** True when the drafted terms still match a saved contract. */
export const contractMatchesDraft = (
  contract: Contract,
  draft: ContractDraft,
): boolean =>
  contract.startDate === draft.startDate &&
  (contract.endDate ?? null) === (draft.endDate ?? null) &&
  sameAmount(contract.monthlyRent, draft.monthlyRent) &&
  sameAmount(contract.securityDeposit, draft.securityDeposit) &&
  sameAmount(contract.advancePayment, draft.advancePayment) &&
  contract.paymentFrequency === draft.paymentFrequency &&
  (contract.paymentDueDay ?? null) === (draft.paymentDueDay ?? null) &&
  (contract.paymentWeekday ?? null) === (draft.paymentWeekday ?? null) &&
  sameDates(contract.paymentDueDates, draft.paymentDueDates) &&
  sameReminder(contract.reminder, draft.reminder) &&
  contract.leaseType === draft.leaseType &&
  contract.terms === draft.terms;

export const validateContractDraft = (
  draft: ContractDraft,
): ValidationResult => {
  if (!parseDateOnly(draft.startDate)) {
    return {
      valid: false,
      title: "Missing contract start",
      message: "Choose the date the contract starts.",
    };
  }
  if (isFixedTermLease(draft.leaseType) && !draft.endDate) {
    return {
      valid: false,
      title: "Missing contract end",
      message: `A ${draft.leaseType.toLowerCase()} contract needs an end date.`,
    };
  }
  if (draft.endDate && draft.endDate < draft.startDate) {
    return {
      valid: false,
      title: "Check the contract dates",
      message: "The contract end date must be on or after the start date.",
    };
  }
  if (!Number.isFinite(draft.monthlyRent) || draft.monthlyRent < 0) {
    return {
      valid: false,
      title: "Check the rent",
      message: "Enter a valid monthly rent.",
    };
  }
  if (
    draft.paymentFrequency === "Monthly" &&
    (draft.paymentDueDay === null ||
      !Number.isInteger(draft.paymentDueDay) ||
      draft.paymentDueDay < 1 ||
      draft.paymentDueDay > 31)
  ) {
    return {
      valid: false,
      title: "Check the due day",
      message: "Choose a payment due day between 1 and 31.",
    };
  }
  if (
    draft.paymentFrequency === "Weekly" &&
    (draft.paymentWeekday === null ||
      !Number.isInteger(draft.paymentWeekday) ||
      draft.paymentWeekday < 0 ||
      draft.paymentWeekday > 6)
  ) {
    return {
      valid: false,
      title: "Check the due day",
      message: "Choose the weekday payments are due.",
    };
  }
  if (
    draft.paymentFrequency !== "Monthly" &&
    draft.paymentFrequency !== "Weekly" &&
    (draft.paymentDueDates.length === 0 ||
      draft.paymentDueDates.some((date) => !parseDateOnly(date)))
  ) {
    return {
      valid: false,
      title: "Check the payment dates",
      message: "Set at least one payment date for this schedule.",
    };
  }
  return { valid: true };
};

export const validateAssignment = ({
  moveInDate,
  ...draft
}: ContractDraft & { moveInDate: string }): ValidationResult => {
  if (!parseDateOnly(moveInDate)) {
    return {
      valid: false,
      title: "Missing move-in date",
      message: "Choose the date the tenant moves in.",
    };
  }
  return validateContractDraft(draft);
};

export const validateMoveOut = (
  moveInDate: string,
  moveOutDate: string,
): ValidationResult => {
  if (!parseDateOnly(moveOutDate)) {
    return {
      valid: false,
      title: "Missing move-out date",
      message: "Choose the date the tenant moved out.",
    };
  }
  if (moveOutDate < moveInDate) {
    return {
      valid: false,
      title: "Check the move-out date",
      message: "The move-out date cannot be before the move-in date.",
    };
  }
  return { valid: true };
};
