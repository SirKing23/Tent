import type { ReminderOffset } from "../../../constants/reminders";
import type {
  CONTRACT_STATUSES,
  LEASE_TYPES,
  PAYMENT_FREQUENCIES,
  TENANCY_STATUSES,
} from "../../../constants/tenancy";

export type TenancyStatus = (typeof TENANCY_STATUSES)[number];
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export type LeaseType = (typeof LEASE_TYPES)[number];
export type PaymentFrequency = (typeof PAYMENT_FREQUENCIES)[number];

/** One tenant occupying one property; preserved after move-out. */
export type Tenancy = {
  id: string;
  propertyId: string;
  tenantId: string;
  /** `YYYY-MM-DD` */
  moveInDate: string;
  /** `YYYY-MM-DD`; `null` while the tenant still occupies the property. */
  moveOutDate: string | null;
  status: TenancyStatus;
  moveOutReason: string;
  notes: string;
  createdAt: string;
};

/** A rental agreement. Renewals add a new row; earlier rows stay untouched. */
export type Contract = {
  id: string;
  tenancyId: string;
  contractNumber: string;
  /** `YYYY-MM-DD` */
  startDate: string;
  /** `YYYY-MM-DD`; `null` for open-ended leases. */
  endDate: string | null;
  monthlyRent: number;
  securityDeposit: number;
  advancePayment: number;
  paymentFrequency: PaymentFrequency;
  /** Monthly payments fall on this day of every month. */
  paymentDueDay: number | null;
  /** Weekly payments fall on this weekday (0 = Sunday … 6 = Saturday). */
  paymentWeekday: number | null;
  /** Explicit due dates (`YYYY-MM-DD`) for quarterly, semi-annual, annual. */
  paymentDueDates: string[];
  reminder?: ContractReminderSettings;
  leaseType: LeaseType;
  terms: string;
  status: ContractStatus;
  terminationDate: string | null;
  terminationReason: string;
  createdAt: string;
};

export type ContractReminderSlot = {
  offset: ReminderOffset;
  /** Local time of day as `HH:mm`. */
  time: string;
};

export type ContractReminderSettings = { slots: ContractReminderSlot[] };

/** Contract fields captured by the assignment and renewal forms. */
export type ContractDraft = {
  startDate: string;
  endDate: string | null;
  monthlyRent: number;
  securityDeposit: number;
  advancePayment: number;
  paymentFrequency: PaymentFrequency;
  paymentDueDay: number | null;
  paymentWeekday: number | null;
  paymentDueDates: string[];
  reminder?: ContractReminderSettings;
  leaseType: LeaseType;
  terms: string;
};

/** Contract fields as typed in the property wizard (amounts stay as text). */
export type ContractFormValues = {
  leaseType: LeaseType;
  /** `YYYY-MM-DD` */
  startDate: string;
  /** `YYYY-MM-DD`; ignored for open-ended leases. */
  endDate: string;
  monthlyRent: string;
  securityDeposit: string;
  advancePayment: string;
  paymentFrequency: PaymentFrequency;
  /** Monthly due day (1–31) as text. */
  paymentDueDay: string;
  /** Weekly due weekday (0–6) as text. */
  paymentWeekday: string;
  /** Quarterly / semi-annual / annual due dates (`YYYY-MM-DD`). */
  paymentDueDates: string[];
  reminderEnabled: boolean;
  reminderTimes: Partial<Record<ReminderOffset, string>>;
  terms: string;
};

export type AssignTenantInput = ContractDraft & {
  propertyId: string;
  tenantId: string;
  moveInDate: string;
  notes: string;
};
