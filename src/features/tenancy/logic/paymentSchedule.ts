import {
  DEFAULT_REMINDER_HOUR,
  isReminderOffset,
  REMINDER_OFFSET_OPTIONS,
  type ReminderOffset,
} from "../../../constants/reminders";
import { formatDateMDY } from "../../../utils/date";
import type { Property } from "../../properties/types";
import type { Tenant } from "../../tenants/types";
import type {
  Contract,
  ContractReminderSettings,
  ContractReminderSlot,
  PaymentFrequency,
  Tenancy,
} from "../types";
import { getDateOnly, parseDateOnly, toDateOnly } from "./occupancy";

/** Occurrences generated for scheduling and the reminders page. */
export const CONTRACT_REMINDER_HORIZON_DAYS = 180;

/** A contract's schedule never lists more than this many due dates. */
export const MAX_PAYMENT_DATES = 12;

export const DEFAULT_CONTRACT_REMINDER_TIME = `${String(DEFAULT_REMINDER_HOUR).padStart(2, "0")}:00`;

/** Months between payments; `null` for day-of-month and weekday schedules. */
export const PAYMENT_STEP_MONTHS: Record<PaymentFrequency, number | null> = {
  Monthly: null,
  Weekly: null,
  Quarterly: 3,
  "Semi-annual": 6,
  Annual: 12,
};

export const WEEKDAY_OPTIONS = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
] as const;

export const isMonthlySchedule = (frequency: PaymentFrequency): boolean =>
  frequency === "Monthly";

export const isWeeklySchedule = (frequency: PaymentFrequency): boolean =>
  frequency === "Weekly";

const clampDay = (year: number, monthIndex: number, day: number): Date => {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(Math.max(day, 1), lastDay));
};

const addMonths = (date: Date, months: number): Date =>
  clampDay(date.getFullYear(), date.getMonth() + months, date.getDate());

/**
 * Due dates for a step-based schedule (quarterly, semi-annual, annual).
 * The first date anchors the series; later dates repeat every step until the
 * contract ends (or a year ahead when the lease is open-ended).
 */
export const generatePaymentDueDates = ({
  frequency,
  firstDueDate,
  endDate,
  limit = MAX_PAYMENT_DATES,
}: {
  frequency: PaymentFrequency;
  firstDueDate: string;
  endDate: string | null;
  limit?: number;
}): string[] => {
  const step = PAYMENT_STEP_MONTHS[frequency];
  const first = parseDateOnly(firstDueDate);
  if (step === null || !first) return [];

  const end = endDate ? parseDateOnly(endDate) : null;
  const stop = end ?? addMonths(first, 12);
  const dates: string[] = [];

  for (let index = 0; dates.length < limit; index += 1) {
    const next = addMonths(first, index * step);
    if (next > stop) break;
    dates.push(toDateOnly(next));
  }
  return dates;
};

/** Picks a sensible first due date for a frequency inside the contract term. */
export const defaultFirstDueDate = ({
  frequency,
  startDate,
  endDate,
}: {
  frequency: PaymentFrequency;
  startDate: string;
  endDate: string | null;
}): string => {
  const start = parseDateOnly(startDate) ?? new Date();
  const step = PAYMENT_STEP_MONTHS[frequency];
  if (step === null) return getDateOnly(start);
  const generated = generatePaymentDueDates({
    frequency,
    firstDueDate: getDateOnly(start),
    endDate,
  });
  return generated[0] ?? getDateOnly(start);
};

export type PaymentDateCutoff = {
  /** Payments before this date are past. */
  from: string;
  /** Payments after this date are outside the horizon. */
  to: string;
};

const inRange = (date: string, cutoff: PaymentDateCutoff): boolean =>
  date >= cutoff.from && date <= cutoff.to;

/**
 * Payment dates for a contract inside `[from, to]`. Monthly and weekly
 * schedules are derived from their day/weekday; the step-based schedules use
 * the stored dates so an edited date is respected.
 */
export const getPaymentDatesInRange = (
  contract: Pick<
    Contract,
    | "paymentFrequency"
    | "paymentDueDay"
    | "paymentWeekday"
    | "paymentDueDates"
    | "startDate"
    | "endDate"
  >,
  cutoff: PaymentDateCutoff,
): string[] => {
  const from = parseDateOnly(cutoff.from);
  const to = parseDateOnly(cutoff.to);
  if (!from || !to) return [];

  if (isWeeklySchedule(contract.paymentFrequency)) {
    const weekday = contract.paymentWeekday ?? from.getDay();
    const dates: string[] = [];
    const cursor = new Date(from);
    cursor.setDate(cursor.getDate() + ((weekday - cursor.getDay() + 7) % 7));
    while (cursor <= to) {
      dates.push(toDateOnly(cursor));
      cursor.setDate(cursor.getDate() + 7);
    }
    return dates;
  }

  if (isMonthlySchedule(contract.paymentFrequency)) {
    const day = contract.paymentDueDay ?? from.getDate();
    const dates: string[] = [];
    let cursor = clampDay(from.getFullYear(), from.getMonth(), day);
    if (cursor < from) cursor = clampDay(from.getFullYear(), from.getMonth() + 1, day);
    while (cursor <= to) {
      dates.push(toDateOnly(cursor));
      cursor = clampDay(cursor.getFullYear(), cursor.getMonth() + 1, day);
    }
    return dates;
  }

  return contract.paymentDueDates
    .filter((date) => parseDateOnly(date) !== null && inRange(date, cutoff))
    .sort();
};

/** Next payment dates for display; open-ended schedules roll forward. */
export const getUpcomingPaymentDates = (
  contract: Pick<
    Contract,
    | "paymentFrequency"
    | "paymentDueDay"
    | "paymentWeekday"
    | "paymentDueDates"
    | "startDate"
    | "endDate"
  >,
  from: string,
  count = 4,
): string[] => {
  const start = parseDateOnly(from) ?? new Date();
  const horizon = addMonths(start, 24);
  const dates = getPaymentDatesInRange(contract, {
    from,
    to: toDateOnly(horizon),
  });
  return dates.slice(0, count);
};

/** Human summary, e.g. `Monthly · day 5` or `Quarterly · 03/15/2026`. */
export const describePaymentSchedule = (
  contract: Pick<
    Contract,
    | "paymentFrequency"
    | "paymentDueDay"
    | "paymentWeekday"
    | "paymentDueDates"
  >,
): string => {
  if (isMonthlySchedule(contract.paymentFrequency)) {
    return contract.paymentDueDay
      ? `${contract.paymentFrequency} · day ${contract.paymentDueDay}`
      : contract.paymentFrequency;
  }
  if (isWeeklySchedule(contract.paymentFrequency)) {
    const weekday = WEEKDAY_OPTIONS.find(
      (option) => option.value === contract.paymentWeekday,
    );
    return weekday
      ? `${contract.paymentFrequency} · ${weekday.label}`
      : contract.paymentFrequency;
  }
  const first = contract.paymentDueDates[0];
  return first
    ? `${contract.paymentFrequency} · ${contract.paymentDueDates.length} dates from ${formatDateMDY(parseDateOnly(first)!)}`
    : contract.paymentFrequency;
};

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const isValidContractReminderTime = (time: string): boolean =>
  TIME_PATTERN.test(time.trim());

export function parseContractReminder(
  raw: string | null | undefined,
): ContractReminderSettings | undefined {
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return undefined;
    const slots = (parsed as { slots?: unknown }).slots;
    if (!Array.isArray(slots)) return undefined;

    const valid: ContractReminderSlot[] = [];
    for (const slot of slots) {
      if (!slot || typeof slot !== "object") continue;
      const { offset, time } = slot as { offset?: unknown; time?: unknown };
      if (!isReminderOffset(offset)) continue;
      if (typeof time !== "string" || !isValidContractReminderTime(time)) continue;
      valid.push({ offset, time: time.trim() });
    }
    return valid.length > 0 ? { slots: valid } : undefined;
  } catch {
    return undefined;
  }
}

export function serializeContractReminder(
  settings: ContractReminderSettings | undefined,
): string | null {
  if (!settings?.slots.length) return null;
  return JSON.stringify({ slots: settings.slots });
}

/** Builds stored settings from the form's per-offset times. */
export function buildContractReminder(
  times: Partial<Record<ReminderOffset, string>>,
): ContractReminderSettings | undefined {
  const slots = REMINDER_OFFSET_OPTIONS.flatMap(({ offset }) => {
    const time = times[offset];
    return typeof time === "string" && isValidContractReminderTime(time)
      ? [{ offset, time: time.trim() }]
      : [];
  });
  return slots.length > 0 ? { slots } : undefined;
}

export type ContractReminderOccurrence = {
  contract: Contract;
  tenancy: Tenancy;
  tenant?: Tenant;
  property?: Property;
  slot: ContractReminderSlot;
  dueDate: Date;
  /** When the alert fires: due date minus the slot's offset, at its time. */
  date: Date;
};

const startOfDay = (value: Date): Date =>
  new Date(value.getFullYear(), value.getMonth(), value.getDate());

const isSameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const getTimeParts = (
  time: string,
): { hours: number; minutes: number } | null => {
  const match = TIME_PATTERN.exec(time.trim());
  if (!match) return null;
  return { hours: Number(match[1]), minutes: Number(match[2]) };
};

const isContractReminderEnabled = (contract: Contract): boolean =>
  Boolean(contract.reminder?.slots.length);

/** Contracts whose payments can still produce alerts. */
const isContractActive = (contract: Contract): boolean =>
  contract.status === "Active" || contract.status === "Upcoming";

/**
 * Reminders landing on `day` for active contracts. Payment dates come from the
 * contract's own schedule, so an edited due date moves its alert with it.
 */
export function getContractReminderOccurrencesForDay({
  contracts,
  tenancies,
  tenants = [],
  properties = [],
  day,
}: {
  contracts: readonly Contract[];
  tenancies: readonly Tenancy[];
  tenants?: readonly Tenant[];
  properties?: readonly Property[];
  day: Date;
}): ContractReminderOccurrence[] {
  const target = startOfDay(day);
  const tenantsById = new Map(tenants.map((tenant) => [tenant.id, tenant]));
  const propertiesById = new Map(
    properties.map((property) => [property.id, property]),
  );
  const tenanciesById = new Map(
    tenancies.map((tenancy) => [tenancy.id, tenancy]),
  );
  const occurrences: ContractReminderOccurrence[] = [];

  for (const contract of contracts) {
    if (!isContractReminderEnabled(contract) || !isContractActive(contract)) {
      continue;
    }
    const tenancy = tenanciesById.get(contract.tenancyId);
    if (!tenancy) continue;

    // A payment due within the longest lead still alerts on this day.
    const maxOffset = Math.max(
      ...contract.reminder!.slots.map((slot) => slot.offset),
    );
    const windowEnd = new Date(
      target.getFullYear(),
      target.getMonth(),
      target.getDate() + maxOffset,
    );
    const dates = getPaymentDatesInRange(contract, {
      from: toDateOnly(target),
      to: toDateOnly(windowEnd),
    });

    for (const value of dates) {
      const due = parseDateOnly(value);
      if (!due) continue;

      for (const slot of contract.reminder!.slots) {
        const remindOn = new Date(
          due.getFullYear(),
          due.getMonth(),
          due.getDate() - slot.offset,
        );
        if (!isSameDay(remindOn, target)) continue;

        const time = getTimeParts(slot.time);
        if (!time) continue;

        occurrences.push({
          contract,
          tenancy,
          tenant: tenantsById.get(tenancy.tenantId),
          property: propertiesById.get(tenancy.propertyId),
          slot,
          dueDate: due,
          date: new Date(
            target.getFullYear(),
            target.getMonth(),
            target.getDate(),
            time.hours,
            time.minutes,
          ),
        });
      }
    }
  }

  return occurrences.sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
}

/** The next contract alerts, earliest first. */
export function buildUpcomingContractReminderOccurrences({
  contracts,
  tenancies,
  tenants = [],
  properties = [],
  from,
  limit,
  horizonDays = CONTRACT_REMINDER_HORIZON_DAYS,
}: {
  contracts: readonly Contract[];
  tenancies: readonly Tenancy[];
  tenants?: readonly Tenant[];
  properties?: readonly Property[];
  from: Date;
  limit: number;
  horizonDays?: number;
}): ContractReminderOccurrence[] {
  if (limit <= 0) return [];

  const start = startOfDay(from);
  const occurrences: ContractReminderOccurrence[] = [];

  for (let index = 0; index <= horizonDays; index += 1) {
    const day = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + index,
    );
    for (const occurrence of getContractReminderOccurrencesForDay({
      contracts,
      tenancies,
      tenants,
      properties,
      day,
    })) {
      if (occurrence.date.getTime() <= from.getTime()) continue;
      occurrences.push(occurrence);
    }
  }

  return occurrences
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, limit);
}

/** Title/body used for a contract payment alert. */
export function describeContractReminderAlert(
  occurrence: ContractReminderOccurrence,
): { title: string; body: string } {
  const when =
    occurrence.slot.offset === 0
      ? "is due today"
      : occurrence.slot.offset === 1
        ? "is due tomorrow"
        : `is due in ${occurrence.slot.offset} days`;
  const place = occurrence.property?.name
    ? `Rent for ${occurrence.property.name}`
    : "Rent payment";
  const due = occurrence.dueDate.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const tenant = occurrence.tenant
    ? ` · ${occurrence.tenant.firstName} ${occurrence.tenant.lastName}`.trim()
    : "";
  return { title: `${place} ${when}`, body: `Due ${due}${tenant}.` };
}
