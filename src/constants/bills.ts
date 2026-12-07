/** How one month's consumption is entered for a metered bill. */
export const READING_MODES = ["Meter reading", "Total consumption"] as const;

export type ReadingMode = (typeof READING_MODES)[number];

/**
 * The single metered billing type. It replaces the older separate
 * `Meter reading` and `Total consumption` types; the reading mode decides how
 * consumption is captured.
 */
export const METERED_BILLING_TYPE = "Meter / Total consumption";

/** Values stored by earlier builds, still accepted when read from the database. */
export const LEGACY_METERED_BILLING_TYPES = [
  "Meter reading",
  "Total consumption",
] as const;

export const BILLING_TYPES = [
  "Fixed amount per month",
  METERED_BILLING_TYPE,
  "Split across units",
  "Per Person",
] as const;

export const UTILITY_TYPES = [
  "Internet",
  "Water",
  "Electricity",
  "Rent",
  "Other bills",
] as const;

export const DUE_DATE_TYPES = [
  "Fixed date",
  "No Due date",
  "Recurring monthly",
] as const;

export const RECURRING_RULES = [
  "Day of the month",
  "First day of the month",
  "Every last day of the month",
] as const;
