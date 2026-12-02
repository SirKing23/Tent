import type { Contract, Tenancy } from "../../types";
import {
  buildContractReminder,
  describePaymentSchedule,
  generatePaymentDueDates,
  getContractReminderOccurrencesForDay,
  getPaymentDatesInRange,
  getUpcomingPaymentDates,
  parseContractReminder,
} from "../paymentSchedule";

const contract = (overrides: Partial<Contract> = {}): Contract => ({
  id: "contract-1",
  tenancyId: "tenancy-1",
  contractNumber: "C-0001",
  startDate: "2026-01-15",
  endDate: "2026-12-31",
  monthlyRent: 15000,
  securityDeposit: 0,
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
  createdAt: "2026-01-15T00:00:00.000Z",
  ...overrides,
});

const tenancy = (overrides: Partial<Tenancy> = {}): Tenancy => ({
  id: "tenancy-1",
  propertyId: "property-1",
  tenantId: "tenant-1",
  moveInDate: "2026-01-15",
  moveOutDate: null,
  status: "Active",
  moveOutReason: "",
  notes: "",
  createdAt: "2026-01-15T00:00:00.000Z",
  ...overrides,
});

describe("generatePaymentDueDates", () => {
  it("steps every 3, 6, or 12 months from the first date", () => {
    expect(
      generatePaymentDueDates({
        frequency: "Quarterly",
        firstDueDate: "2026-01-15",
        endDate: "2026-12-31",
      }),
    ).toEqual(["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"]);

    expect(
      generatePaymentDueDates({
        frequency: "Semi-annual",
        firstDueDate: "2026-01-15",
        endDate: "2026-12-31",
      }),
    ).toEqual(["2026-01-15", "2026-07-15"]);

    expect(
      generatePaymentDueDates({
        frequency: "Annual",
        firstDueDate: "2026-01-15",
        endDate: "2027-12-31",
      }),
    ).toEqual(["2026-01-15", "2027-01-15"]);
  });

  it("returns nothing for monthly and weekly schedules", () => {
    expect(
      generatePaymentDueDates({
        frequency: "Monthly",
        firstDueDate: "2026-01-15",
        endDate: "2026-12-31",
      }),
    ).toEqual([]);
  });
});

describe("getPaymentDatesInRange", () => {
  it("lists monthly payments on the due day, clamped to short months", () => {
    const dates = getPaymentDatesInRange(contract({ paymentDueDay: 31 }), {
      from: "2026-01-01",
      to: "2026-04-30",
    });

    expect(dates).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("lists weekly payments on the chosen weekday", () => {
    // 2026-01-01, 01-08, 01-15, and 01-22 are all Thursdays (4).
    const dates = getPaymentDatesInRange(
      contract({ paymentFrequency: "Weekly", paymentWeekday: 4 }),
      { from: "2026-01-01", to: "2026-01-22" },
    );

    expect(dates).toEqual([
      "2026-01-01",
      "2026-01-08",
      "2026-01-15",
      "2026-01-22",
    ]);
  });

  it("keeps edited quarterly dates instead of regenerating them", () => {
    const dates = getPaymentDatesInRange(
      contract({
        paymentFrequency: "Quarterly",
        paymentDueDates: ["2026-01-15", "2026-05-01", "2026-07-15"],
      }),
      { from: "2026-01-01", to: "2026-12-31" },
    );

    expect(dates).toEqual(["2026-01-15", "2026-05-01", "2026-07-15"]);
  });
});

describe("getUpcomingPaymentDates and describePaymentSchedule", () => {
  it("returns the next payments and a readable schedule", () => {
    const monthly = contract({ paymentDueDay: 5 });

    expect(getUpcomingPaymentDates(monthly, "2026-03-01", 2)).toEqual([
      "2026-03-05",
      "2026-04-05",
    ]);
    expect(describePaymentSchedule(monthly)).toBe("Monthly · day 5");
  });

  it("summarizes weekly and step-based schedules", () => {
    expect(
      describePaymentSchedule(
        contract({ paymentFrequency: "Weekly", paymentWeekday: 1 }),
      ),
    ).toBe("Weekly · Mon");
    expect(
      describePaymentSchedule(
        contract({
          paymentFrequency: "Semi-annual",
          paymentDueDates: ["2026-01-15", "2026-07-15"],
        }),
      ),
    ).toBe("Semi-annual · 2 dates from 01/15/2026");
  });
});

describe("contract reminders", () => {
  it("round-trips reminder slots with the longer leads", () => {
    const settings = buildContractReminder({ 7: "08:00", 0: "17:30" });
    expect(settings).toEqual({
      slots: [
        { offset: 7, time: "08:00" },
        { offset: 0, time: "17:30" },
      ],
    });
    expect(parseContractReminder(JSON.stringify(settings))).toEqual(settings);
  });

  it("produces an occurrence on the alert day for each payment", () => {
    const monthly = contract({
      paymentDueDay: 5,
      reminder: { slots: [{ offset: 2, time: "09:00" }] },
    });

    const onAlertDay = getContractReminderOccurrencesForDay({
      contracts: [monthly],
      tenancies: [tenancy()],
      day: new Date(2026, 2, 3),
    });
    expect(onAlertDay).toHaveLength(1);
    expect(onAlertDay[0].date.getHours()).toBe(9);
    expect(onAlertDay[0].dueDate.getDate()).toBe(5);

    const onDueDay = getContractReminderOccurrencesForDay({
      contracts: [monthly],
      tenancies: [tenancy()],
      day: new Date(2026, 2, 5),
    });
    expect(onDueDay).toHaveLength(0);
  });

  it("does not remind for closed contracts", () => {
    const closed = contract({
      status: "Terminated",
      paymentDueDay: 5,
      reminder: { slots: [{ offset: 0, time: "09:00" }] },
    });

    expect(
      getContractReminderOccurrencesForDay({
        contracts: [closed],
        tenancies: [tenancy()],
        day: new Date(2026, 2, 5),
      }),
    ).toHaveLength(0);
  });
});
