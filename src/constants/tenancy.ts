export const TENANCY_STATUSES = [
  "Upcoming",
  "Active",
  "Completed",
  "Terminated",
] as const;

export const CONTRACT_STATUSES = [
  "Upcoming",
  "Active",
  "Expired",
  "Renewed",
  "Terminated",
] as const;

export const LEASE_TYPES = [
  "Fixed-term",
  "Month-to-month",
  "Weekly",
  "Short-term",
  "Indefinite",
] as const;

export const PAYMENT_FREQUENCIES = [
  "Monthly",
  "Quarterly",
  "Semi-annual",
  "Annual",
  "Weekly",
] as const;

/** Lease types that must carry an end date. */
export const FIXED_TERM_LEASE_TYPES = ["Fixed-term", "Short-term"] as const;
