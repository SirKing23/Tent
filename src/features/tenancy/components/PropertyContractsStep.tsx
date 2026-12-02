import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { EmptyState } from "../../../../components/FormKit";
import { LEASE_TYPES } from "../../../constants/tenancy";
import { formatCurrency, getActiveCurrency } from "../../../utils/currency";
import { formatDateMDY } from "../../../utils/date";
import { getTenantName } from "../../tenants/logic/tenantRules";
import type { Tenant } from "../../tenants/types";
import {
  isFixedTermLease,
  parseDateOnly,
  toDateOnly,
} from "../logic/occupancy";
import type { ContractFormValues, LeaseType } from "../types";
import { ContractPaymentFields } from "./ContractPaymentFields";

const PRIMARY = "#5041df";

function FieldLabel({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

function DateField({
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
    <View style={styles.dateField}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        accessibilityLabel={`Select ${label.toLowerCase()}`}
        onPress={() => setOpen((current) => !current)}
        style={styles.dateButton}
      >
        <Text style={styles.dateText}>{formatDateMDY(date)}</Text>
        <MaterialCommunityIcons
          color="#526986"
          name="calendar-month-outline"
          size={17}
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

function AmountInput({
  label,
  value,
  onChange,
  onFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
}) {
  return (
    <View style={styles.amountField}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.amountRow}>
        <Text style={styles.currency}>{getActiveCurrency().symbol}</Text>
        <TextInput
          keyboardType="decimal-pad"
          onChangeText={onChange}
          onFocus={onFocus}
          placeholder="0.00"
          placeholderTextColor="#96a4b7"
          style={styles.amountInput}
          value={value}
        />
      </View>
    </View>
  );
}

function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.chipsField}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.chips}>
        {options.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: value === option }}
            onPress={() => onChange(option)}
            style={[styles.chip, value === option && styles.chipActive]}
          >
            <Text
              style={[
                styles.chipText,
                value === option && styles.chipTextActive,
              ]}
            >
              {option}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Contract terms for one tenant, as captured by the property wizard. */
function ContractCard({
  tenant,
  values,
  onChange,
  onFieldFocus,
}: {
  tenant: Tenant;
  values: ContractFormValues;
  onChange: (patch: Partial<ContractFormValues>) => void;
  onFieldFocus?: () => void;
}) {
  const monthlyRent = Number(values.monthlyRent.replace(/,/g, ""));

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {`${tenant.firstName[0] ?? ""}${tenant.lastName[0] ?? ""}`}
          </Text>
        </View>
        <View style={styles.cardHeaderText}>
          <Text numberOfLines={1} style={styles.cardName}>
            {getTenantName(tenant)}
          </Text>
          <Text numberOfLines={1} style={styles.cardMeta}>
            {values.leaseType}
            {Number.isFinite(monthlyRent) && monthlyRent > 0
              ? ` · ${formatCurrency(monthlyRent)} / month`
              : ""}
          </Text>
        </View>
      </View>

      <Chips
        label="Lease type"
        onChange={(next: LeaseType) => onChange({ leaseType: next })}
        options={LEASE_TYPES}
        value={values.leaseType}
      />

      <View style={styles.dateRow}>
        <DateField
          label="Contract start"
          onChange={(startDate) => onChange({ startDate })}
          value={values.startDate}
        />
        {isFixedTermLease(values.leaseType) ? (
          <DateField
            label="Contract end"
            onChange={(endDate) => onChange({ endDate })}
            value={values.endDate}
          />
        ) : null}
      </View>

      <AmountInput
        label="Monthly rent"
        onChange={(monthlyRentValue) => onChange({ monthlyRent: monthlyRentValue })}
        onFocus={onFieldFocus}
        value={values.monthlyRent}
      />

      <View style={styles.dateRow}>
        <AmountInput
          label="Security deposit"
          onChange={(securityDeposit) => onChange({ securityDeposit })}
          onFocus={onFieldFocus}
          value={values.securityDeposit}
        />
        <AmountInput
          label="Advance payment"
          onChange={(advancePayment) => onChange({ advancePayment })}
          onFocus={onFieldFocus}
          value={values.advancePayment}
        />
      </View>

      <ContractPaymentFields onChange={onChange} values={values} />

      <View style={styles.amountField}>
        <FieldLabel>Additional terms (optional)</FieldLabel>
        <TextInput
          multiline
          onChangeText={(terms) => onChange({ terms })}
          onFocus={onFieldFocus}
          placeholder="Anything else agreed with the tenant"
          placeholderTextColor="#96a4b7"
          style={[styles.textInput, styles.termsInput]}
          value={values.terms}
        />
      </View>
    </View>
  );
}

export function PropertyContractsStep({
  tenants,
  valuesFor,
  noContractNeeded,
  onToggleNoContract,
  onChange,
  onFieldFocus,
}: {
  tenants: readonly Tenant[];
  valuesFor: (tenantId: string) => ContractFormValues;
  noContractNeeded: boolean;
  onToggleNoContract: (value: boolean) => void;
  onChange: (tenantId: string, patch: Partial<ContractFormValues>) => void;
  /** Keeps the focused input above the keyboard. */
  onFieldFocus?: () => void;
}) {
  if (tenants.length === 0) {
    return (
      <EmptyState
        icon="account-off-outline"
        subtitle="Select tenants in the previous step to set up their contracts."
        title="No tenants selected"
      />
    );
  }

  return (
    <>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: noContractNeeded }}
        onPress={() => onToggleNoContract(!noContractNeeded)}
        style={styles.noContractRow}
      >
        <View
          style={[
            styles.checkbox,
            noContractNeeded && styles.checkboxChecked,
          ]}
        >
          {noContractNeeded ? (
            <MaterialCommunityIcons color="#fff" name="check" size={14} />
          ) : null}
        </View>
        <View style={styles.noContractText}>
          <Text style={styles.noContractLabel}>No contract needed</Text>
          <Text style={styles.noContractSub}>
            {noContractNeeded
              ? "Occupancy is recorded without a contract."
              : "Skip contracts for the tenants selected above"}
          </Text>
        </View>
      </Pressable>

      {noContractNeeded ? (
        <View style={styles.skippedNote}>
          <Text style={styles.skippedText}>
            Tenants are still recorded as occupants. You can add a contract
            later from Property Summary.
          </Text>
        </View>
      ) : (
        tenants.map((tenant) => (
          <ContractCard
            key={tenant.id}
            onChange={(patch) => onChange(tenant.id, patch)}
            onFieldFocus={onFieldFocus}
            tenant={tenant}
            values={valuesFor(tenant.id)}
          />
        ))
      )}
    </>
  );
}

const styles = StyleSheet.create({
  noContractRow: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
    padding: 13,
  },
  checkbox: {
    alignItems: "center",
    borderColor: "#c8d4e3",
    borderRadius: 6,
    borderWidth: 1.5,
    height: 22,
    justifyContent: "center",
    width: 22,
  },
  checkboxChecked: { backgroundColor: PRIMARY, borderColor: PRIMARY },
  noContractText: { flex: 1 },
  noContractLabel: {
    color: "#0d162a",
    fontSize: 14,
    fontWeight: "800",
  },
  noContractSub: { color: "#637b99", fontSize: 11, marginTop: 2 },
  skippedNote: {
    backgroundColor: "#f1f5f9",
    borderRadius: 14,
    padding: 14,
  },
  skippedText: { color: "#526986", fontSize: 12, lineHeight: 18 },
  card: {
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
    padding: 14,
  },
  cardHeader: {
    alignItems: "center",
    borderBottomColor: "#eef1f6",
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
    paddingBottom: 10,
  },
  avatar: {
    alignItems: "center",
    backgroundColor: "#EBECFF",
    borderRadius: 12,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  avatarText: { color: PRIMARY, fontSize: 14, fontWeight: "800" },
  cardHeaderText: { flex: 1 },
  cardName: { color: "#0d162a", fontSize: 14, fontWeight: "800" },
  cardMeta: { color: "#637b99", fontSize: 11, marginTop: 2 },
  label: {
    color: "#29466c",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  chipsField: { marginBottom: 12 },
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
  dateRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  dateField: { flex: 1 },
  dateButton: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 44,
    paddingHorizontal: 12,
  },
  dateText: { color: "#1b2e49", fontSize: 13 },
  pickerWrap: { backgroundColor: "#f8fafc", borderRadius: 12, marginTop: 6 },
  doneBtn: { alignSelf: "flex-end", paddingHorizontal: 14, paddingVertical: 6 },
  doneText: { color: PRIMARY, fontSize: 13, fontWeight: "800" },
  amountField: { flex: 1, marginBottom: 12 },
  amountRow: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  currency: { color: "#526986", fontSize: 13, fontWeight: "800" },
  amountInput: { color: "#1b2e49", flex: 1, fontSize: 13, paddingVertical: 9 },
  textInput: {
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 12,
    borderWidth: 1,
    color: "#1b2e49",
    fontSize: 13,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  termsInput: { minHeight: 74, textAlignVertical: "top" },
});
