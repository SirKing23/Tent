import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import {
  REMINDER_OFFSET_OPTIONS,
  type ReminderOffset,
} from "../../../constants/reminders";
import { PAYMENT_FREQUENCIES } from "../../../constants/tenancy";
import { formatDateMDY } from "../../../utils/date";
import { parseDateOnly, toDateOnly } from "../logic/occupancy";
import {
  DEFAULT_CONTRACT_REMINDER_TIME,
  generatePaymentDueDates,
  isMonthlySchedule,
  isWeeklySchedule,
  MAX_PAYMENT_DATES,
  WEEKDAY_OPTIONS,
} from "../logic/paymentSchedule";
import type { ContractFormValues, PaymentFrequency } from "../types";

const PRIMARY = "#5041df";
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

const formatTime = (time: string): string => {
  const match = TIME_PATTERN.exec(time);
  if (!match) return time;
  return new Date(2000, 0, 1, Number(match[1]), Number(match[2])).toLocaleTimeString(
    "en-US",
    { hour: "numeric", minute: "2-digit" },
  );
};

const timeToDate = (time: string): Date => {
  const match = TIME_PATTERN.exec(time);
  return new Date(
    2000,
    0,
    1,
    match ? Number(match[1]) : 9,
    match ? Number(match[2]) : 0,
  );
};

const dateToTime = (date: Date): string =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

function Label({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

function Chips<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <View style={styles.chips}>
        {options.map((option) => (
          <Pressable
            key={String(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: option.value === value }}
            onPress={() => onChange(option.value)}
            style={[styles.chip, option.value === value && styles.chipActive]}
          >
            <Text
              style={[
                styles.chipText,
                option.value === value && styles.chipTextActive,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function DatePickerRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const date = parseDateOnly(value) ?? new Date();
  const handleChange = (event: DateTimePickerEvent, next?: Date) => {
    if (Platform.OS !== "ios") setOpen(false);
    if (event.type === "set" && next) onChange(toDateOnly(next));
  };

  return (
    <View style={styles.dateBlock}>
      <Pressable
        accessibilityLabel={`Change ${label}`}
        onPress={() => setOpen((current) => !current)}
        style={styles.dateButton}
      >
        <Text style={styles.dateText}>{formatDateMDY(date)}</Text>
        <MaterialCommunityIcons
          color="#526986"
          name="calendar-month-outline"
          size={16}
        />
      </Pressable>
      {open ? (
        <View style={styles.pickerWrap}>
          <DateTimePicker
            display={Platform.OS === "ios" ? "spinner" : "default"}
            mode="date"
            onChange={handleChange}
            value={date}
          />
          {Platform.OS === "ios" ? (
            <Pressable onPress={() => setOpen(false)} style={styles.doneBtn}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export type ContractPaymentPatch = Partial<
  Pick<
    ContractFormValues,
    | "paymentFrequency"
    | "paymentDueDay"
    | "paymentWeekday"
    | "paymentDueDates"
    | "reminderEnabled"
    | "reminderTimes"
  >
>;

/**
 * Payment schedule and reminder controls shared by the property wizard and the
 * contract renewal sheet.
 *
 * Monthly keeps a day of the month; weekly keeps a weekday; quarterly, semi-
 * annual, and annual hold an explicit list of dates that is generated from the
 * first date and can be edited row by row.
 */
export function ContractPaymentFields({
  values,
  onChange,
}: {
  values: ContractFormValues;
  onChange: (patch: ContractPaymentPatch) => void;
}) {
  const [openTime, setOpenTime] = useState<ReminderOffset | null>(null);
  const stepBased =
    !isMonthlySchedule(values.paymentFrequency) &&
    !isWeeklySchedule(values.paymentFrequency);

  const firstDate = values.paymentDueDates[0] ?? values.startDate;

  const regenerate = (nextFirst: string, frequency = values.paymentFrequency) => {
    if (isMonthlySchedule(frequency) || isWeeklySchedule(frequency)) return;
    onChange({
      paymentDueDates: generatePaymentDueDates({
        frequency,
        firstDueDate: nextFirst,
        endDate: values.endDate || null,
      }),
    });
  };

  const changeFrequency = (frequency: PaymentFrequency) => {
    if (isMonthlySchedule(frequency)) {
      onChange({
        paymentFrequency: frequency,
        paymentDueDay:
          values.paymentDueDay || String(new Date().getDate()),
      });
      return;
    }
    if (isWeeklySchedule(frequency)) {
      onChange({
        paymentFrequency: frequency,
        paymentWeekday:
          values.paymentWeekday || String(new Date().getDay()),
      });
      return;
    }
    const anchor = values.paymentDueDates[0] ?? values.startDate;
    onChange({
      paymentFrequency: frequency,
      paymentDueDates: generatePaymentDueDates({
        frequency,
        firstDueDate: anchor,
        endDate: values.endDate || null,
      }),
    });
  };

  const changeTime = (offset: ReminderOffset, date: Date) => {
    onChange({
      reminderTimes: {
        ...values.reminderTimes,
        [offset]: dateToTime(date),
      },
    });
  };

  const toggleReminder = () => {
    if (values.reminderEnabled) {
      onChange({ reminderEnabled: false });
      return;
    }
    const times =
      Object.keys(values.reminderTimes).length > 0
        ? values.reminderTimes
        : {
            2: DEFAULT_CONTRACT_REMINDER_TIME,
            0: DEFAULT_CONTRACT_REMINDER_TIME,
          };
    onChange({ reminderEnabled: true, reminderTimes: times });
  };

  const toggleOffset = (offset: ReminderOffset) => {
    const next = { ...values.reminderTimes };
    if (next[offset]) {
      delete next[offset];
    } else {
      next[offset] = DEFAULT_CONTRACT_REMINDER_TIME;
    }
    onChange({ reminderTimes: next });
  };

  return (
    <>
      <Chips
        label="Payment frequency"
        onChange={changeFrequency}
        options={PAYMENT_FREQUENCIES.map((value) => ({ value, label: value }))}
        value={values.paymentFrequency}
      />

      {isMonthlySchedule(values.paymentFrequency) ? (
        <View style={styles.field}>
          <Label>Payment due day</Label>
          <View style={styles.dayGrid}>
            {DAYS.map((day) => (
              <Pressable
                key={day}
                accessibilityLabel={`Due on day ${day}`}
                accessibilityState={{
                  selected: values.paymentDueDay === String(day),
                }}
                onPress={() => onChange({ paymentDueDay: String(day) })}
                style={[
                  styles.dayCell,
                  values.paymentDueDay === String(day) && styles.dayCellActive,
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    values.paymentDueDay === String(day) && styles.dayTextActive,
                  ]}
                >
                  {day}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {isWeeklySchedule(values.paymentFrequency) ? (
        <Chips
          label="Payment day"
          onChange={(weekday) => onChange({ paymentWeekday: String(weekday) })}
          options={WEEKDAY_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          value={Number(values.paymentWeekday || 0)}
        />
      ) : null}

      {stepBased ? (
        <View style={styles.field}>
          <Label>Payment dates</Label>
          <Text style={styles.hint}>
            The first date sets the schedule; every date below stays editable.
          </Text>
          <DatePickerRow
            label="first payment date"
            onChange={(next) => regenerate(next)}
            value={firstDate}
          />
          {values.paymentDueDates.slice(1).map((date, index) => (
            <DatePickerRow
              key={`${index}-${date}`}
              label={`payment ${index + 2}`}
              onChange={(next) => {
                const dates = [...values.paymentDueDates];
                dates[index + 1] = next;
                onChange({ paymentDueDates: dates });
              }}
              value={date}
            />
          ))}
          {values.paymentDueDates.length >= MAX_PAYMENT_DATES ? (
            <Text style={styles.hint}>
              Showing the first {MAX_PAYMENT_DATES} payments of this contract.
            </Text>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: values.reminderEnabled }}
        onPress={toggleReminder}
        style={styles.reminderToggle}
      >
        <View
          style={[
            styles.checkbox,
            values.reminderEnabled && styles.checkboxChecked,
          ]}
        >
          {values.reminderEnabled ? (
            <MaterialCommunityIcons color="#fff" name="check" size={13} />
          ) : null}
        </View>
        <View style={styles.reminderText}>
          <Text style={styles.reminderTitle}>Remind me</Text>
          <Text style={styles.reminderHint}>
            Alerts show on the Reminders page and its calendar.
          </Text>
        </View>
      </Pressable>

      {values.reminderEnabled ? (
        <View style={styles.reminderList}>
          {REMINDER_OFFSET_OPTIONS.map((option) => {
            const time = values.reminderTimes[option.offset];
            return (
              <View key={option.offset} style={styles.reminderRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: Boolean(time) }}
                  onPress={() => toggleOffset(option.offset)}
                  style={styles.reminderOption}
                >
                  <MaterialCommunityIcons
                    color={time ? PRIMARY : "#94A3B8"}
                    name={time ? "checkbox-marked" : "checkbox-blank-outline"}
                    size={19}
                  />
                  <Text style={styles.reminderOptionLabel}>{option.label}</Text>
                </Pressable>
                {time ? (
                  <Pressable
                    accessibilityLabel={`Set time for ${option.label}`}
                    onPress={() =>
                      setOpenTime((current) =>
                        current === option.offset ? null : option.offset,
                      )
                    }
                    style={styles.timeButton}
                  >
                    <Text style={styles.timeText}>{formatTime(time)}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}

          {openTime !== null ? (
            <View style={styles.timePickerWrap}>
              <DateTimePicker
                display={Platform.OS === "ios" ? "spinner" : "default"}
                mode="time"
                onChange={(event, date) => {
                  if (Platform.OS !== "ios") setOpenTime(null);
                  if (event.type === "set" && date) changeTime(openTime, date);
                }}
                value={timeToDate(
                  values.reminderTimes[openTime] ??
                    DEFAULT_CONTRACT_REMINDER_TIME,
                )}
              />
              {Platform.OS === "ios" ? (
                <Pressable
                  onPress={() => setOpenTime(null)}
                  style={styles.doneBtn}
                >
                  <Text style={styles.doneText}>Done</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 12 },
  label: {
    color: "#29466c",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  hint: { color: "#8b9bb0", fontSize: 11, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    backgroundColor: "#f1f5f9",
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#EBECFF" },
  chipText: { color: "#526986", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: PRIMARY },
  dayGrid: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  dayCell: {
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderColor: "#e2e8f0",
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    paddingVertical: 6,
    width: "11.5%",
  },
  dayCellActive: { backgroundColor: "#EBECFF", borderColor: "#c7c2fb" },
  dayText: { color: "#526986", fontSize: 11, fontWeight: "700" },
  dayTextActive: { color: PRIMARY },
  dateBlock: { marginBottom: 6 },
  dateButton: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 42,
    paddingHorizontal: 12,
  },
  dateText: { color: "#1b2e49", fontSize: 13 },
  pickerWrap: { backgroundColor: "#f8fafc", borderRadius: 12, marginTop: 6 },
  doneBtn: { alignSelf: "flex-end", paddingHorizontal: 14, paddingVertical: 6 },
  doneText: { color: PRIMARY, fontSize: 13, fontWeight: "800" },
  reminderToggle: {
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderRadius: 13,
    flexDirection: "row",
    gap: 10,
    marginTop: 2,
    padding: 11,
  },
  checkbox: {
    alignItems: "center",
    borderColor: "#c8d4e3",
    borderRadius: 6,
    borderWidth: 1.5,
    height: 20,
    justifyContent: "center",
    width: 20,
  },
  checkboxChecked: { backgroundColor: PRIMARY, borderColor: PRIMARY },
  reminderText: { flex: 1 },
  reminderTitle: { color: "#0d162a", fontSize: 13, fontWeight: "700" },
  reminderHint: { color: "#64748b", fontSize: 11, marginTop: 2 },
  reminderList: { marginTop: 8 },
  reminderRow: {
    alignItems: "center",
    borderBottomColor: "#eef1f6",
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  reminderOption: { alignItems: "center", flexDirection: "row", gap: 8 },
  reminderOptionLabel: { color: "#29466c", fontSize: 12, fontWeight: "600" },
  timeButton: {
    backgroundColor: "#EBECFF",
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  timeText: { color: PRIMARY, fontSize: 11, fontWeight: "800" },
  timePickerWrap: { backgroundColor: "#f8fafc", borderRadius: 12, marginTop: 6 },
});
