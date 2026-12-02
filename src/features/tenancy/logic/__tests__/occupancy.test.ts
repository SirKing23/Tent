import type { Property } from "../../../properties/types";
import type { Tenant } from "../../../tenants/types";
import type { Contract, Tenancy } from "../../types";
import {
  buildPropertyOccupancy,
  contractMatchesDraft,
  contractToFormValues,
  contractValuesToDraft,
  defaultContractValues,
  getContractDisplayStatus,
  getTenancyDuration,
  validateAssignment,
  validateContractDraft,
  validateMoveOut,
} from "../occupancy";

const property = (overrides: Partial<Property> = {}): Property => ({
  id: "property-1",
  name: "Unit A",
  type: "Unit",
  parentBuildingId: null,
  street: "",
  street2: "",
  barangay: "",
  city: "Makati",
  province: "Metro Manila",
  zipCode: "",
  country: "Philippines",
  monthlyRent: 15000,
  photos: [],
  billIds: [],
  subMeterBillIds: [],
  fixedBillShares: {},
  tenantIds: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

const tenant = (overrides: Partial<Tenant> = {}): Tenant => ({
  id: "tenant-1",
  tenantStatus: "Active",
  photo: null,
  firstName: "Ana",
  middleName: "",
  lastName: "Cruz",
  phone: "09170000000",
  email: "",
  idType: "SSS ID",
  idNumber: "1",
  idPhoto: null,
  ...overrides,
});

const tenancy = (overrides: Partial<Tenancy> = {}): Tenancy => ({
  id: "tenancy-1",
  propertyId: "property-1",
  tenantId: "tenant-1",
  moveInDate: "2026-01-05",
  moveOutDate: null,
  status: "Active",
  moveOutReason: "",
  notes: "",
  createdAt: "2026-01-05T00:00:00.000Z",
  ...overrides,
});

const contract = (overrides: Partial<Contract> = {}): Contract => ({
  id: "contract-1",
  tenancyId: "tenancy-1",
  contractNumber: "C-0001",
  startDate: "2026-01-05",
  endDate: "2026-12-31",
  monthlyRent: 15000,
  securityDeposit: 15000,
  advancePayment: 0,
  paymentFrequency: "Monthly",
  paymentDueDay: 5,
  paymentWeekday: null,
  paymentDueDates: [],
  leaseType: "Fixed-term",
  terms: "",
  status: "Active",
  terminationDate: null,
  terminationReason: "",
  createdAt: "2026-01-05T00:00:00.000Z",
  ...overrides,
});

describe("getContractDisplayStatus", () => {
  it("shows a passed end date as expired without changing the record", () => {
    expect(
      getContractDisplayStatus(contract(), "2027-01-01"),
    ).toBe("Expired");
    expect(getContractDisplayStatus(contract(), "2026-06-01")).toBe("Active");
  });

  it("keeps renewals and terminations as stored", () => {
    expect(
      getContractDisplayStatus(
        contract({ status: "Renewed", endDate: "2026-01-01" }),
        "2027-01-01",
      ),
    ).toBe("Renewed");
    expect(
      getContractDisplayStatus(
        contract({ status: "Terminated", endDate: "2026-01-01" }),
        "2027-01-01",
      ),
    ).toBe("Terminated");
  });
});

describe("buildPropertyOccupancy", () => {
  it("reports the current tenant and contract", () => {
    const occupancy = buildPropertyOccupancy({
      property: property({ tenantIds: ["tenant-1"] }),
      tenancies: [tenancy()],
      contracts: [contract()],
      tenants: [tenant()],
      today: "2026-06-01",
    });

    expect(occupancy.status).toBe("Occupied");
    expect(occupancy.activeTenancy?.tenancy.id).toBe("tenancy-1");
    expect(occupancy.activeTenancy?.tenant?.firstName).toBe("Ana");
    expect(occupancy.activeTenancy?.currentContract?.contractNumber).toBe(
      "C-0001",
    );
    expect(occupancy.history).toHaveLength(1);
  });

  it("stays occupied while the contract only expires", () => {
    const occupancy = buildPropertyOccupancy({
      property: property({ tenantIds: ["tenant-1"] }),
      tenancies: [tenancy()],
      contracts: [contract({ endDate: "2026-03-31" })],
      tenants: [tenant()],
      today: "2026-06-01",
    });

    expect(occupancy.status).toBe("Occupied");
    expect(
      getContractDisplayStatus(
        occupancy.activeTenancy!.currentContract!,
        "2026-06-01",
      ),
    ).toBe("Expired");
  });

  it("becomes vacant after a move-out and keeps the previous tenant", () => {
    const occupancy = buildPropertyOccupancy({
      property: property({ tenantIds: [] }),
      tenancies: [
        tenancy({
          status: "Completed",
          moveOutDate: "2026-05-31",
        }),
      ],
      contracts: [
        contract({ status: "Terminated", terminationDate: "2026-05-31" }),
      ],
      tenants: [tenant()],
      today: "2026-06-01",
    });

    expect(occupancy.status).toBe("Vacant");
    expect(occupancy.activeTenancy).toBeUndefined();
    expect(occupancy.lastTenancy?.tenant?.lastName).toBe("Cruz");
    expect(occupancy.history[0].tenancy.moveOutDate).toBe("2026-05-31");
  });

  it("orders history newest move-in first", () => {
    const occupancy = buildPropertyOccupancy({
      property: property({ tenantIds: ["tenant-2"] }),
      tenancies: [
        tenancy({
          id: "old",
          tenantId: "tenant-1",
          moveInDate: "2025-01-01",
          moveOutDate: "2025-12-31",
          status: "Completed",
        }),
        tenancy({
          id: "new",
          tenantId: "tenant-2",
          moveInDate: "2026-01-01",
          status: "Active",
        }),
      ],
      contracts: [],
      tenants: [
        tenant(),
        tenant({ id: "tenant-2", firstName: "Maria", lastName: "Santos" }),
      ],
      today: "2026-06-01",
    });

    expect(occupancy.history.map((entry) => entry.tenancy.id)).toEqual([
      "new",
      "old",
    ]);
    expect(occupancy.lastTenancy?.tenancy.id).toBe("old");
  });

  it("treats linked tenants without a tenancy as occupied", () => {
    const occupancy = buildPropertyOccupancy({
      property: property({ tenantIds: ["tenant-1"] }),
      tenancies: [],
      contracts: [],
      tenants: [tenant()],
    });

    expect(occupancy.status).toBe("Occupied");
    expect(occupancy.activeTenancy).toBeUndefined();
    expect(occupancy.linkedTenants).toHaveLength(1);
  });

  it("shows an upcoming tenancy without occupying the property", () => {
    const occupancy = buildPropertyOccupancy({
      property: property({ tenantIds: [] }),
      tenancies: [
        tenancy({
          status: "Upcoming",
          moveInDate: "2026-07-01",
        }),
      ],
      contracts: [contract({ status: "Upcoming", startDate: "2026-07-01" })],
      tenants: [tenant()],
      today: "2026-06-01",
    });

    expect(occupancy.status).toBe("Vacant");
    expect(occupancy.upcomingTenancy?.tenancy.id).toBe("tenancy-1");
  });
});

describe("getTenancyDuration", () => {
  it("counts completed months and years", () => {
    expect(getTenancyDuration("2026-01-05", "2026-09-04")).toBe("7 months");
    expect(getTenancyDuration("2025-01-05", "2026-03-05")).toBe("1y 2m");
    expect(getTenancyDuration("2026-01-05", "2026-02-05")).toBe("1 month");
  });

  it("falls back to days for short stays", () => {
    expect(getTenancyDuration("2026-01-05", "2026-01-15")).toBe("10 days");
  });
});

describe("assignment validation", () => {
  const base = {
    moveInDate: "2026-01-05",
    startDate: "2026-01-05",
    endDate: null,
    monthlyRent: 15000,
    securityDeposit: 0,
    advancePayment: 0,
    paymentFrequency: "Monthly" as const,
    paymentDueDay: 5,
    paymentWeekday: null,
    paymentDueDates: [],
    terms: "",
  };

  it("requires an end date for fixed-term leases", () => {
    expect(
      validateAssignment({ ...base, leaseType: "Fixed-term" }),
    ).toMatchObject({ valid: false, title: "Missing contract end" });
    expect(
      validateAssignment({
        ...base,
        leaseType: "Fixed-term",
        endDate: "2026-12-31",
      }).valid,
    ).toBe(true);
  });

  it("allows open-ended leases without an end date", () => {
    expect(
      validateAssignment({ ...base, leaseType: "Month-to-month" }).valid,
    ).toBe(true);
  });

  it("rejects an end date before the start", () => {
    expect(
      validateAssignment({
        ...base,
        leaseType: "Short-term",
        startDate: "2026-02-01",
        endDate: "2026-01-01",
      }),
    ).toMatchObject({ valid: false, title: "Check the contract dates" });
  });

  it("rejects a negative rent", () => {
    expect(
      validateAssignment({
        ...base,
        leaseType: "Indefinite",
        monthlyRent: -1,
      }),
    ).toMatchObject({ valid: false, title: "Check the rent" });
  });
});

describe("contract form values", () => {
  it("pre-fills from a saved contract and converts back to a draft", () => {
    const values = contractToFormValues(
      contract({ monthlyRent: 12000, securityDeposit: 24000 }),
    );

    expect(values.monthlyRent).toBe("12000");
    expect(values.securityDeposit).toBe("24000");
    expect(contractValuesToDraft(values)).toMatchObject({
      startDate: "2026-01-05",
      endDate: "2026-12-31",
      monthlyRent: 12000,
      securityDeposit: 24000,
      leaseType: "Fixed-term",
    });
  });

  it("drops the end date for open-ended leases", () => {
    const values = { ...defaultContractValues(), leaseType: "Month-to-month" as const };

    expect(contractValuesToDraft(values).endDate).toBeNull();
  });

  it("defaults to a one-year fixed term with the saved rent", () => {
    const values = defaultContractValues(15000);

    expect(values.leaseType).toBe("Fixed-term");
    expect(values.monthlyRent).toBe("15000");
    expect(values.startDate < values.endDate).toBe(true);
  });

  it("requires dates for fixed-term contracts", () => {
    const draft = contractValuesToDraft({
      ...defaultContractValues(15000),
      endDate: "",
    });

    expect(validateContractDraft(draft)).toMatchObject({
      valid: false,
      title: "Missing contract end",
    });
  });

  it("rejects a due day outside 1-31", () => {
    const draft = contractValuesToDraft({
      ...defaultContractValues(15000),
      paymentDueDay: "40",
    });

    expect(validateContractDraft(draft)).toMatchObject({
      valid: false,
      title: "Check the due day",
    });
  });

  it("accepts a complete contract", () => {
    expect(
      validateContractDraft(contractValuesToDraft(defaultContractValues(9000)))
        .valid,
    ).toBe(true);
  });
});

describe("contractMatchesDraft", () => {
  const saved = contract();

  it("matches the same terms after a round trip through the form", () => {
    expect(
      contractMatchesDraft(
        saved,
        contractValuesToDraft(contractToFormValues(saved)),
      ),
    ).toBe(true);
  });

  it("detects a changed rent", () => {
    expect(
      contractMatchesDraft(
        saved,
        contractValuesToDraft({
          ...contractToFormValues(saved),
          monthlyRent: "16000",
        }),
      ),
    ).toBe(false);
  });

  it("detects a changed end date or lease type", () => {
    expect(
      contractMatchesDraft(
        saved,
        contractValuesToDraft({
          ...contractToFormValues(saved),
          endDate: "2027-06-30",
        }),
      ),
    ).toBe(false);
    expect(
      contractMatchesDraft(
        saved,
        contractValuesToDraft({
          ...contractToFormValues(saved),
          leaseType: "Month-to-month",
        }),
      ),
    ).toBe(false);
  });

  it("treats blank zero amounts as unchanged", () => {
    const noDeposit = contract({ securityDeposit: 0, advancePayment: 0 });

    expect(
      contractMatchesDraft(
        noDeposit,
        contractValuesToDraft({
          ...contractToFormValues(noDeposit),
          securityDeposit: "",
          advancePayment: "",
        }),
      ),
    ).toBe(true);
  });
});

describe("move-out validation", () => {
  it("rejects a date before the move-in", () => {
    expect(validateMoveOut("2026-05-01", "2026-04-30")).toMatchObject({
      valid: false,
      title: "Check the move-out date",
    });
    expect(validateMoveOut("2026-05-01", "2026-05-01").valid).toBe(true);
  });
});
