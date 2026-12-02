import type { ReminderRepeat } from "../features/reminders/types";

export const REMINDER_REPEATS = [
  "none",
  "daily",
  "weekly",
  "monthly",
] as const satisfies readonly ReminderRepeat[];

export const REMINDER_REPEAT_LABELS: Record<ReminderRepeat, string> = {
  none: "Never",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

/** Short labels used by the calendar header (Sunday-first to match the grid). */
export const WEEKDAY_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

/** Fallback time for reminders created for another day. */
export const DEFAULT_REMINDER_HOUR = 9;

/** Days before a due date an alert can fire. */
export const REMINDER_OFFSETS = [7, 3, 2, 1, 0] as const;

export type ReminderOffset = (typeof REMINDER_OFFSETS)[number];

/** Options offered in the bill and contract reminder pickers, longest first. */
export const REMINDER_OFFSET_OPTIONS: readonly {
  offset: ReminderOffset;
  label: string;
}[] = [
  { offset: 7, label: "7 days before" },
  { offset: 3, label: "3 days before" },
  { offset: 2, label: "2 days before" },
  { offset: 1, label: "1 day before" },
  { offset: 0, label: "On the due date" },
];

export const isReminderOffset = (value: unknown): value is ReminderOffset =>
  typeof value === "number" &&
  (REMINDER_OFFSETS as readonly number[]).includes(value);

export const reminderOffsetLabel = (offset: ReminderOffset): string =>
  REMINDER_OFFSET_OPTIONS.find((option) => option.offset === offset)?.label ??
  `${offset} days before`;
