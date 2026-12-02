import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { BottomSheet, useSheetReveal } from "../../../../components/BottomSheet";
import { LEASE_TYPES } from "../../../constants/tenancy";
import { formatCurrency, getActiveCurrency } from "../../../utils/currency";
import { formatDateMDY } from "../../../utils/date";
import { filterTenants, getTenantName } from "../../tenants/logic/tenantRules";
import type { Tenant } from "../../tenants/types";
import type { Property } from "../../properties/types";
import {
  contractToFormValues,
  contractValuesToDraft,
  defaultContractValues,
  formatDateValue,
  getContractDisplayStatus,
  isFixedTermLease,
  parseDateOnly,
  toDateOnly,
  validateAssignment,
  validateMoveOut,
  type PropertyOccupancy,
  type TenancyWithContracts,
} from "../logic/occupancy";
import { describePaymentSchedule } from "../logic/paymentSchedule";
import type {
  AssignTenantInput,
  ContractDraft,
  ContractFormValues,
} from "../types";
import { ContractPaymentFields } from "./ContractPaymentFields";
import { StatusPill } from "./PropertyOccupancySection";

const PRIMARY = "#5041df";

function Label({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Date;
  onChange: (value: Date) => void;
}) {
  const [open, setOpen] = useState(false);
  const handleChange = (event: DateTimePickerEvent, next?: Date) => {
    if (Platform.OS !== "ios") setOpen(false);
    if (event.type === "set" && next) onChange(next);
  };

  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <Pressable onPress={() => setOpen((current) => !current)} style={styles.inputLike}>
        <Text style={styles.inputText}>{formatDateMDY(value)}</Text>
        <MaterialCommunityIcons
          color="#475569"
          name="calendar-month-outline"
          size={20}
        />
      </Pressable>
      {open ? (
        <View style={styles.pickerWrap}>
          <DateTimePicker
            display={Platform.OS === "ios" ? "spinner" : "default"}
            mode="date"
            onChange={handleChange}
            value={value}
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

function TextField({
  label,
  value,
  onChange,
  placeholder,
  keyboardType = "default",
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "decimal-pad" | "number-pad";
  multiline?: boolean;
}) {
  const revealFocusedInput = useSheetReveal();

  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChange}
        onFocus={revealFocusedInput}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        style={[styles.input, multiline && styles.inputMultiline]}
        value={value}
      />
    </View>
  );
}

function AmountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const revealFocusedInput = useSheetReveal();

  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <View style={styles.amountRow}>
        <Text style={styles.currency}>{getActiveCurrency().symbol}</Text>
        <TextInput
          keyboardType="decimal-pad"
          onChangeText={onChange}
          onFocus={revealFocusedInput}
          placeholder="0.00"
          placeholderTextColor="#94A3B8"
          style={[styles.input, styles.amountInput]}
          value={value}
        />
      </View>
    </View>
  );
}

function ChipGroup<T extends string>({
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
    <View style={styles.field}>
      <Label>{label}</Label>
      <View style={styles.chips}>
        {options.map((option) => (
          <Pressable
            key={option}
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

/** Lease, dates, amounts, payment schedule, and reminders for one contract. */
function ContractTermsFields({
  values,
  onChange,
}: {
  values: ContractFormValues;
  onChange: (patch: Partial<ContractFormValues>) => void;
}) {
  return (
    <>
      <ChipGroup
        label="Lease type"
        onChange={(leaseType) => onChange({ leaseType })}
        options={LEASE_TYPES}
        value={values.leaseType}
      />
      <DateField
        label="Contract start"
        onChange={(date) => onChange({ startDate: toDateOnly(date) })}
        value={parseDateOnly(values.startDate) ?? new Date()}
      />
      {isFixedTermLease(values.leaseType) ? (
        <DateField
          label="Contract end"
          onChange={(date) => onChange({ endDate: toDateOnly(date) })}
          value={parseDateOnly(values.endDate) ?? new Date()}
        />
      ) : null}
      <AmountField
        label="Monthly rent"
        onChange={(monthlyRent) => onChange({ monthlyRent })}
        value={values.monthlyRent}
      />
      <AmountField
        label="Security deposit (optional)"
        onChange={(securityDeposit) => onChange({ securityDeposit })}
        value={values.securityDeposit}
      />
      <AmountField
        label="Advance payment (optional)"
        onChange={(advancePayment) => onChange({ advancePayment })}
        value={values.advancePayment}
      />
      <ContractPaymentFields onChange={onChange} values={values} />
      <TextField
        label="Additional terms (optional)"
        multiline
        onChange={(terms) => onChange({ terms })}
        placeholder="Anything else agreed with the tenant"
        value={values.terms}
      />
    </>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.primaryBtn, disabled && styles.disabled]}
    >
      <Text style={styles.primaryBtnText}>{label}</Text>
    </Pressable>
  );
}

function DangerButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.dangerBtn, disabled && styles.disabled]}
    >
      <Text style={styles.dangerBtnText}>{label}</Text>
    </Pressable>
  );
}

function addOneDay(date: Date): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  return next;
}

export function AssignTenantSheet({
  property,
  tenants,
  occupancy,
  onClose,
  onSubmit,
}: {
  property: Property;
  tenants: readonly Tenant[];
  occupancy: PropertyOccupancy;
  onClose: () => void;
  onSubmit: (input: AssignTenantInput) => Promise<void>;
}) {
  const router = useRouter();
  const today = new Date();
  const occupiedIds = new Set(
    [occupancy.activeTenancy, occupancy.upcomingTenancy]
      .filter((entry): entry is TenancyWithContracts => Boolean(entry))
      .map((entry) => entry.tenancy.tenantId),
  );
  // Occupants linked without a contract can be completed from here.
  const preselect =
    occupancy.linkedTenants.find((tenant) => !occupiedIds.has(tenant.id))?.id ??
    "";

  const [tenantId, setTenantId] = useState(preselect);
  const [search, setSearch] = useState("");
  const [moveInDate, setMoveInDate] = useState(today);
  const [contract, setContract] = useState<ContractFormValues>(() =>
    defaultContractValues(property.monthlyRent),
  );
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const options = filterTenants(tenants, search).filter(
    (tenant) => !occupiedIds.has(tenant.id),
  );
  const selectedTenant = tenants.find((tenant) => tenant.id === tenantId);

  const patchContract = (patch: Partial<ContractFormValues>) =>
    setContract((current) => ({ ...current, ...patch }));

  const submit = async () => {
    if (!tenantId) {
      Alert.alert("Select a tenant", "Choose who is moving in.");
      return;
    }
    const draft: ContractDraft = contractValuesToDraft(contract);
    const validation = validateAssignment({
      moveInDate: toDateOnly(moveInDate),
      ...draft,
    });
    if (!validation.valid) {
      Alert.alert(validation.title, validation.message);
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit({
        propertyId: property.id,
        tenantId,
        moveInDate: toDateOnly(moveInDate),
        notes,
        ...draft,
      });
      onClose();
    } catch (error) {
      console.error("Unable to assign tenant:", error);
      Alert.alert("Save failed", "The tenancy could not be saved. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet onClose={onClose} visible>
      <Text style={styles.title}>Add tenant</Text>
      <Text style={styles.subtitle}>
        {property.name} · {formatDateMDY(today)}
      </Text>

      {selectedTenant ? (
        <View style={styles.selectedTenant}>
          <MaterialCommunityIcons color={PRIMARY} name="account-check" size={18} />
          <Text style={styles.selectedTenantText}>
            {getTenantName(selectedTenant)}
          </Text>
          <Pressable onPress={() => setTenantId("")}>
            <Text style={styles.linkText}>Change</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.searchRow}>
            <MaterialCommunityIcons color="#7890ae" name="magnify" size={18} />
            <TextInput
              onChangeText={setSearch}
              placeholder="Search tenants"
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
              value={search}
            />
          </View>
          <View style={styles.tenantList}>
            {options.length === 0 ? (
              <Text style={styles.none}>No available tenant matches.</Text>
            ) : (
              options.map((tenant) => (
                <Pressable
                  key={tenant.id}
                  onPress={() => setTenantId(tenant.id)}
                  style={styles.tenantOption}
                >
                  <Text style={styles.tenantOptionName}>
                    {getTenantName(tenant)}
                  </Text>
                  <Text style={styles.tenantOptionPhone}>{tenant.phone}</Text>
                </Pressable>
              ))
            )}
          </View>
          <Pressable
            onPress={() => router.push("/tenants-AddNewTenants")}
            style={styles.newTenantBtn}
          >
            <MaterialCommunityIcons color={PRIMARY} name="account-plus" size={17} />
            <Text style={styles.newTenantText}>Create a new tenant</Text>
          </Pressable>
        </>
      )}

      <DateField label="Move-in date" onChange={setMoveInDate} value={moveInDate} />

      <ContractTermsFields onChange={patchContract} values={contract} />

      <TextField
        label="Notes (optional)"
        multiline
        onChange={setNotes}
        placeholder="Anything to remember about this move-in"
        value={notes}
      />

      <PrimaryButton
        disabled={isSaving}
        label={isSaving ? "Saving…" : "Start tenancy"}
        onPress={() => void submit()}
      />
      <Pressable onPress={onClose} style={styles.cancelBtn}>
        <Text style={styles.cancelText}>Cancel</Text>
      </Pressable>
    </BottomSheet>
  );
}

export function MoveOutSheet({
  entry,
  onClose,
  onSubmit,
}: {
  entry: TenancyWithContracts;
  onClose: () => void;
  onSubmit: (values: {
    moveOutDate: string;
    reason: string;
    notes: string;
  }) => Promise<void>;
}) {
  const [moveOutDate, setMoveOutDate] = useState(new Date());
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const contract = entry.currentContract;

  const submit = async () => {
    const moveOutValue = toDateOnly(moveOutDate);
    const validation = validateMoveOut(entry.tenancy.moveInDate, moveOutValue);
    if (!validation.valid) {
      Alert.alert(validation.title, validation.message);
      return;
    }
    setIsSaving(true);
    try {
      await onSubmit({ moveOutDate: moveOutValue, reason, notes });
      onClose();
    } catch (error) {
      console.error("Unable to record move-out:", error);
      Alert.alert("Save failed", "The move-out could not be saved. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet onClose={onClose} visible>
      <Text style={styles.title}>Move out</Text>
      <Text style={styles.subtitle}>
        Close this occupancy without deleting the tenant or its history.
      </Text>

      <View style={styles.summaryCard}>
        <Text style={styles.summaryName}>
          {entry.tenant ? getTenantName(entry.tenant) : "Tenant"}
        </Text>
        <Text style={styles.summaryMeta}>
          Moved in {formatDateValue(entry.tenancy.moveInDate)}
        </Text>
        {contract ? (
          <Text style={styles.summaryMeta}>
            {contract.contractNumber} · {formatCurrency(contract.monthlyRent)} ·
            ends {formatDateValue(contract.endDate)}
          </Text>
        ) : (
          <Text style={styles.summaryMeta}>No contract on record</Text>
        )}
      </View>

      <DateField
        label="Actual move-out date"
        onChange={setMoveOutDate}
        value={moveOutDate}
      />
      <TextField
        label="Reason for leaving (optional)"
        onChange={setReason}
        placeholder="e.g. relocated, lease ended"
        value={reason}
      />
      <TextField
        label="Move-out notes (optional)"
        multiline
        onChange={setNotes}
        placeholder="Anything to remember about this move-out"
        value={notes}
      />

      <DangerButton
        disabled={isSaving}
        label={isSaving ? "Saving…" : "Confirm move out"}
        onPress={() => void submit()}
      />
      <Pressable onPress={onClose} style={styles.cancelBtn}>
        <Text style={styles.cancelText}>Cancel</Text>
      </Pressable>
    </BottomSheet>
  );
}

export function ContractSheet({
  entry,
  manageable,
  onClose,
  onRenew,
  onTerminate,
}: {
  entry: TenancyWithContracts;
  manageable: boolean;
  onClose: () => void;
  onRenew: (draft: ContractDraft) => Promise<void>;
  onTerminate: (date: string, reason: string) => Promise<void>;
}) {
  const contract = entry.currentContract;
  const [mode, setMode] = useState<"view" | "renew" | "terminate">("view");
  // Renewals start from the current terms, moved to the day after the old end.
  const [values, setValues] = useState<ContractFormValues>(() => {
    const base = contract
      ? contractToFormValues(contract)
      : defaultContractValues();
    return contract
      ? {
          ...base,
          startDate: contract.endDate
            ? toDateOnly(addOneDay(new Date(contract.endDate)))
            : toDateOnly(new Date()),
        }
      : base;
  });
  const [terminateDate, setTerminateDate] = useState(new Date());
  const [terminateReason, setTerminateReason] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const canManage =
    manageable &&
    Boolean(contract) &&
    (contract!.status === "Active" || contract!.status === "Upcoming");

  const submitRenewal = async () => {
    if (!contract) return;
    const draft: ContractDraft = contractValuesToDraft(values);
    const validation = validateAssignment({
      moveInDate: entry.tenancy.moveInDate,
      ...draft,
    });
    if (!validation.valid) {
      Alert.alert(validation.title, validation.message);
      return;
    }
    setIsSaving(true);
    try {
      await onRenew(draft);
      onClose();
    } catch (error) {
      console.error("Unable to renew contract:", error);
      Alert.alert("Save failed", "The renewal could not be saved. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const submitTermination = async () => {
    if (!contract) return;
    setIsSaving(true);
    try {
      await onTerminate(toDateOnly(terminateDate), terminateReason);
      onClose();
    } catch (error) {
      console.error("Unable to terminate contract:", error);
      Alert.alert("Save failed", "The contract could not be closed. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet onClose={onClose} visible>
      <View style={styles.sheetHeader}>
        <Text style={styles.title}>
          {mode === "renew"
            ? "Renew contract"
            : mode === "terminate"
              ? "Terminate contract"
              : "Contract"}
        </Text>
        {contract ? <StatusPill status={getContractDisplayStatus(contract)} /> : null}
      </View>
      <Text style={styles.subtitle}>
        {entry.tenant ? getTenantName(entry.tenant) : "Tenant"} ·{" "}
        {formatDateValue(entry.tenancy.moveInDate)} –{" "}
        {entry.tenancy.moveOutDate
          ? formatDateValue(entry.tenancy.moveOutDate)
          : "present"}
      </Text>

      {mode === "view" ? (
        <>
          {contract ? (
            <View style={styles.summaryCard}>
              <Text style={styles.summaryName}>{contract.contractNumber}</Text>
              <Text style={styles.summaryMeta}>
                {formatDateValue(contract.startDate)} –{" "}
                {formatDateValue(contract.endDate)}
              </Text>
              <Text style={styles.summaryMeta}>
                {contract.leaseType} · {describePaymentSchedule(contract)}
              </Text>
              <Text style={styles.summaryAmount}>
                {formatCurrency(contract.monthlyRent)} / month
              </Text>
              {contract.securityDeposit > 0 ? (
                <Text style={styles.summaryMeta}>
                  Deposit {formatCurrency(contract.securityDeposit)}
                </Text>
              ) : null}
              {contract.advancePayment > 0 ? (
                <Text style={styles.summaryMeta}>
                  Advance {formatCurrency(contract.advancePayment)}
                </Text>
              ) : null}
              {contract.terms ? (
                <Text style={styles.summaryTerms}>{contract.terms}</Text>
              ) : null}
              {contract.status === "Terminated" ? (
                <Text style={styles.summaryMeta}>
                  Terminated {formatDateValue(contract.terminationDate)}
                  {contract.terminationReason
                    ? ` · ${contract.terminationReason}`
                    : ""}
                </Text>
              ) : null}
            </View>
          ) : (
            <Text style={styles.none}>No contract on record for this stay.</Text>
          )}

          {entry.contracts.length > 1 ? (
            <View style={styles.field}>
              <Label>Contract history</Label>
              {entry.contracts.slice(1).map((previous) => (
                <View key={previous.id} style={styles.previousRow}>
                  <Text style={styles.previousText}>
                    {previous.contractNumber} ·{" "}
                    {formatDateValue(previous.startDate)} –{" "}
                    {formatDateValue(previous.endDate)}
                  </Text>
                  <StatusPill status={previous.status} />
                </View>
              ))}
            </View>
          ) : null}

          {canManage ? (
            <>
              <PrimaryButton
                label="Renew contract"
                onPress={() => setMode("renew")}
              />
              <DangerButton
                label="Terminate contract"
                onPress={() => setMode("terminate")}
              />
            </>
          ) : null}
        </>
      ) : null}

      {mode === "renew" ? (
        <>
          <ContractTermsFields
            onChange={(patch) =>
              setValues((current) => ({ ...current, ...patch }))
            }
            values={values}
          />
          <PrimaryButton
            disabled={isSaving}
            label={isSaving ? "Saving…" : "Create renewal"}
            onPress={() => void submitRenewal()}
          />
        </>
      ) : null}

      {mode === "terminate" ? (
        <>
          <Text style={styles.warning}>
            Ending the contract does not move the tenant out. Record a move-out
            separately when they leave.
          </Text>
          <DateField
            label="Termination date"
            onChange={setTerminateDate}
            value={terminateDate}
          />
          <TextField
            label="Reason (optional)"
            multiline
            onChange={setTerminateReason}
            placeholder="Why the contract is ending"
            value={terminateReason}
          />
          <DangerButton
            disabled={isSaving}
            label={isSaving ? "Saving…" : "Terminate contract"}
            onPress={() => void submitTermination()}
          />
        </>
      ) : null}

      <Pressable onPress={onClose} style={styles.cancelBtn}>
        <Text style={styles.cancelText}>
          {mode === "view" ? "Close" : "Cancel"}
        </Text>
      </Pressable>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { color: "#0d162a", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#637b99", fontSize: 12, marginBottom: 12, marginTop: 3 },
  sheetHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  field: { marginTop: 10 },
  label: {
    color: "#29466c",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
  },
  inputLike: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 45,
    paddingHorizontal: 13,
  },
  inputText: { color: "#1b2e49", fontSize: 14 },
  input: {
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 13,
    borderWidth: 1,
    color: "#1b2e49",
    fontSize: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  inputMultiline: { minHeight: 74, textAlignVertical: "top" },
  pickerWrap: { backgroundColor: "#f8fafc", borderRadius: 12, marginTop: 6 },
  doneBtn: { alignSelf: "flex-end", paddingHorizontal: 16, paddingVertical: 8 },
  doneText: { color: PRIMARY, fontSize: 13, fontWeight: "800" },
  amountRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  currency: { color: "#526986", fontSize: 14, fontWeight: "800" },
  amountInput: { flex: 1 },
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
  searchRow: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#dfe7f0",
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 12,
  },
  searchInput: { color: "#1b2e49", flex: 1, fontSize: 13, paddingVertical: 10 },
  tenantList: { maxHeight: 190, marginTop: 6 },
  tenantOption: {
    borderBottomColor: "#eef1f6",
    borderBottomWidth: 1,
    paddingVertical: 9,
  },
  tenantOptionName: { color: "#0d162a", fontSize: 13, fontWeight: "700" },
  tenantOptionPhone: { color: "#8b9bb0", fontSize: 11, marginTop: 1 },
  selectedTenant: {
    alignItems: "center",
    backgroundColor: "#EBECFF",
    borderRadius: 13,
    flexDirection: "row",
    gap: 8,
    padding: 12,
  },
  selectedTenantText: {
    color: "#0d162a",
    flex: 1,
    fontSize: 14,
    fontWeight: "800",
  },
  linkText: { color: PRIMARY, fontSize: 12, fontWeight: "800" },
  newTenantBtn: {
    alignItems: "center",
    borderRadius: 13,
    flexDirection: "row",
    gap: 6,
    marginTop: 8,
    paddingVertical: 10,
  },
  newTenantText: { color: PRIMARY, fontSize: 13, fontWeight: "800" },
  none: { color: "#8b9bb0", fontSize: 13, fontStyle: "italic", marginTop: 8 },
  summaryCard: {
    backgroundColor: "#f8fafc",
    borderColor: "#eef1f6",
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
    padding: 12,
  },
  summaryName: { color: "#0d162a", fontSize: 14, fontWeight: "800" },
  summaryMeta: { color: "#637b99", fontSize: 11, marginTop: 3 },
  summaryAmount: {
    color: PRIMARY,
    fontSize: 16,
    fontWeight: "800",
    marginTop: 5,
  },
  summaryTerms: { color: "#526986", fontSize: 12, marginTop: 6 },
  previousRow: {
    alignItems: "center",
    borderBottomColor: "#eef1f6",
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 7,
  },
  previousText: { color: "#526986", flex: 1, fontSize: 11 },
  warning: {
    backgroundColor: "#fff7ed",
    borderRadius: 12,
    color: "#B45309",
    fontSize: 12,
    marginTop: 10,
    padding: 10,
  },
  primaryBtn: {
    alignItems: "center",
    backgroundColor: PRIMARY,
    borderRadius: 14,
    marginTop: 14,
    paddingVertical: 13,
  },
  primaryBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  dangerBtn: {
    alignItems: "center",
    backgroundColor: "#fdecec",
    borderRadius: 14,
    marginTop: 10,
    paddingVertical: 13,
  },
  dangerBtnText: { color: "#B91C1C", fontSize: 14, fontWeight: "800" },
  disabled: { opacity: 0.6 },
  cancelBtn: { alignItems: "center", paddingVertical: 12 },
  cancelText: { color: "#637b99", fontSize: 13, fontWeight: "700" },
});
