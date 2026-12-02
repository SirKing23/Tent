import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { reminderOffsetLabel } from "../../../constants/reminders";
import { formatCurrency } from "../../../utils/currency";
import { getTenantName } from "../../tenants/logic/tenantRules";
import {
  formatDateValue,
  getContractDisplayStatus,
  getDateOnly,
  getTenancyDuration,
  type PropertyOccupancy,
  type TenancyWithContracts,
} from "../logic/occupancy";
import {
  describePaymentSchedule,
  getUpcomingPaymentDates,
} from "../logic/paymentSchedule";

const STATUS_STYLE: Record<string, { background: string; color: string }> = {
  Occupied: { background: "#e3f8f0", color: "#047857" },
  Vacant: { background: "#eef2f8", color: "#637b99" },
  Active: { background: "#e3f8f0", color: "#047857" },
  Upcoming: { background: "#eef0ff", color: "#4C45F5" },
  Completed: { background: "#eef2f8", color: "#526986" },
  Expired: { background: "#fff1dd", color: "#B45309" },
  Renewed: { background: "#eef0ff", color: "#4C45F5" },
  Terminated: { background: "#fdecec", color: "#B91C1C" },
};

export function StatusPill({ status }: { status: string }) {
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.Completed;
  return (
    <View style={[styles.pill, { backgroundColor: style.background }]}>
      <Text style={[styles.pillText, { color: style.color }]}>{status}</Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text numberOfLines={2} style={styles.rowValue}>
        {value}
      </Text>
    </View>
  );
}

const contractPeriod = (entry: TenancyWithContracts): string => {
  const contract = entry.currentContract;
  if (!contract) return "No contract on record";
  return contract.endDate
    ? `${formatDateValue(contract.startDate)} – ${formatDateValue(contract.endDate)}`
    : `${formatDateValue(contract.startDate)} – ongoing`;
};

export function PropertyOccupancySection({
  occupancy,
  onAddTenant,
  onMoveOut,
  onOpenContract,
}: {
  occupancy: PropertyOccupancy;
  onAddTenant: () => void;
  onMoveOut: () => void;
  onOpenContract: (entry: TenancyWithContracts) => void;
}) {
  const { activeTenancy, linkedTenants, status } = occupancy;
  const contract = activeTenancy?.currentContract;
  const nextPayment = contract
    ? getUpcomingPaymentDates(contract, getDateOnly(), 1)[0]
    : undefined;
  const tenantNames = activeTenancy?.tenant
    ? getTenantName(activeTenancy.tenant)
    : linkedTenants.map(getTenantName).join(", ");
  const occupied = status === "Occupied";

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>Occupancy</Text>
        <StatusPill status={status} />
      </View>

      {occupied ? (
        <>
          <Row label="Tenant" value={tenantNames || "—"} />
          {activeTenancy ? (
            <>
              <Row
                label="Move-in"
                value={formatDateValue(activeTenancy.tenancy.moveInDate)}
              />
              <Row
                label="Tenancy duration"
                value={getTenancyDuration(
                  activeTenancy.tenancy.moveInDate,
                  activeTenancy.tenancy.moveOutDate,
                )}
              />
            </>
          ) : null}
          {contract && activeTenancy ? (
            <>
              <Row label="Contract" value={contract.contractNumber} />
              <Row label="Contract period" value={contractPeriod(activeTenancy)} />
              <Row
                label="Monthly rent"
                value={formatCurrency(contract.monthlyRent)}
              />
              {contract.securityDeposit > 0 ? (
                <Row
                  label="Security deposit"
                  value={formatCurrency(contract.securityDeposit)}
                />
              ) : null}
              <Row label="Payment" value={describePaymentSchedule(contract)} />
              {nextPayment ? (
                <Row label="Next payment" value={formatDateValue(nextPayment)} />
              ) : null}
              {contract.reminder?.slots.length ? (
                <Row
                  label="Reminders"
                  value={contract.reminder.slots
                    .map((slot) => reminderOffsetLabel(slot.offset))
                    .join(", ")}
                />
              ) : null}
              <View style={styles.statusRow}>
                <Text style={styles.rowLabel}>Contract status</Text>
                <StatusPill status={getContractDisplayStatus(contract)} />
              </View>
            </>
          ) : (
            <Text style={styles.warning}>
              No contract recorded for this occupant. Set one up to track the
              rent and lease dates.
            </Text>
          )}
          {occupancy.upcomingTenancy?.tenant ? (
            <Text style={styles.upcoming}>
              Upcoming: {getTenantName(occupancy.upcomingTenancy.tenant)} on{" "}
              {formatDateValue(occupancy.upcomingTenancy.tenancy.moveInDate)}
            </Text>
          ) : null}

          <View style={styles.actions}>
            {contract && activeTenancy ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenContract(activeTenancy)}
                style={[styles.action, styles.actionPrimary]}
              >
                <MaterialCommunityIcons
                  color="#fff"
                  name="file-document-edit-outline"
                  size={16}
                />
                <Text style={styles.actionPrimaryText}>Manage contract</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={activeTenancy ? onMoveOut : onAddTenant}
              style={[styles.action, styles.actionDanger]}
            >
              <MaterialCommunityIcons
                color="#B91C1C"
                name={activeTenancy ? "logout" : "file-document-plus-outline"}
                size={16}
              />
              <Text style={styles.actionDangerText}>
                {activeTenancy ? "Move out" : "Set up contract"}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.vacantText}>
            This property is vacant and ready for a new tenant.
          </Text>
          {occupancy.lastTenancy?.tenant ? (
            <>
              <Row
                label="Last tenant"
                value={getTenantName(occupancy.lastTenancy.tenant)}
              />
              <Row
                label="Last occupied"
                value={
                  occupancy.lastTenancy.tenancy.moveOutDate
                    ? formatDateValue(occupancy.lastTenancy.tenancy.moveOutDate)
                    : "—"
                }
              />
            </>
          ) : null}
          {occupancy.upcomingTenancy?.tenant ? (
            <Row
              label="Moving in"
              value={`${getTenantName(occupancy.upcomingTenancy.tenant)} · ${formatDateValue(occupancy.upcomingTenancy.tenancy.moveInDate)}`}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={onAddTenant}
            style={[styles.action, styles.actionPrimary, styles.addAction]}
          >
            <MaterialCommunityIcons color="#fff" name="account-plus" size={17} />
            <Text style={styles.actionPrimaryText}>Add tenant</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

export function PropertyHistorySection({
  history,
  onOpenEntry,
}: {
  history: TenancyWithContracts[];
  onOpenEntry: (entry: TenancyWithContracts) => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        Property History ({history.length})
      </Text>

      {history.length === 0 ? (
        <Text style={styles.none}>No occupancy history yet.</Text>
      ) : (
        history.map((entry) => {
          const contract = entry.currentContract;
          const moveOut = entry.tenancy.moveOutDate;
          return (
            <Pressable
              key={entry.tenancy.id}
              accessibilityLabel={`Open occupancy for ${entry.tenant ? getTenantName(entry.tenant) : "tenant"}`}
              onPress={() => onOpenEntry(entry)}
              style={styles.historyCard}
            >
              <View style={styles.historyHeader}>
                <Text numberOfLines={1} style={styles.historyName}>
                  {entry.tenant ? getTenantName(entry.tenant) : "Removed tenant"}
                </Text>
                <StatusPill status={entry.tenancy.status} />
              </View>
              <Text style={styles.historyMeta}>
                {formatDateValue(entry.tenancy.moveInDate)} –{" "}
                {moveOut ? formatDateValue(moveOut) : "present"}
              </Text>
              <Text numberOfLines={1} style={styles.historyMeta}>
                {contract
                  ? `${contract.contractNumber} · ${formatCurrency(contract.monthlyRent)}`
                  : "No contract on record"}
                {contract ? ` · ${getContractDisplayStatus(contract)}` : ""}
              </Text>
              <MaterialCommunityIcons
                color="#94A3B8"
                name="chevron-right"
                size={18}
                style={styles.historyChevron}
              />
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingVertical: 4 },
  headerRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  sectionTitle: {
    color: "#5041df",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  pill: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontSize: 10, fontWeight: "800" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 5,
  },
  rowLabel: { color: "#637b99", flex: 1, fontSize: 13 },
  rowValue: {
    color: "#0d162a",
    flex: 2,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "right",
  },
  statusRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  warning: {
    backgroundColor: "#fff7ed",
    borderRadius: 12,
    color: "#B45309",
    fontSize: 12,
    marginTop: 8,
    padding: 10,
  },
  upcoming: { color: "#4C45F5", fontSize: 12, marginTop: 8 },
  vacantText: { color: "#637b99", fontSize: 13, marginBottom: 8 },
  none: { color: "#8b9bb0", fontSize: 13, fontStyle: "italic" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  action: {
    alignItems: "center",
    borderRadius: 13,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  addAction: { marginTop: 12, alignSelf: "flex-start" },
  actionPrimary: { backgroundColor: "#5041df" },
  actionPrimaryText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  actionDanger: {
    backgroundColor: "#fdecec",
    borderColor: "#f3c7c7",
    borderWidth: 1,
  },
  actionDangerText: { color: "#B91C1C", fontSize: 13, fontWeight: "800" },
  historyCard: {
    backgroundColor: "#f8fafc",
    borderColor: "#eef1f6",
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 8,
    padding: 12,
    paddingRight: 28,
  },
  historyHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
  },
  historyName: {
    color: "#0d162a",
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
  },
  historyMeta: { color: "#637b99", fontSize: 11, marginTop: 3 },
  historyChevron: { position: "absolute", right: 8, top: "45%" },
});
