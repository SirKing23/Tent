import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { reminderOffsetLabel } from "../../../constants/reminders";
import { formatDateMDY } from "../../../utils/date";
import { formatReminderTime } from "../../bills/logic/billReminders";
import type { ContractReminderOccurrence } from "../../tenancy/logic/paymentSchedule";

/**
 * A contract payment reminder on the Reminders page. It is derived from the
 * contract, so it is read-only here: tapping opens the property summary that
 * owns the tenancy and contract.
 */
export function ContractReminderCard({
  occurrence,
  onPress,
}: {
  occurrence: ContractReminderOccurrence;
  onPress: () => void;
}) {
  const title = occurrence.property?.name ?? "Rent payment";

  return (
    <View className="mb-2 rounded-2xl border border-emerald-100 bg-white">
      <Pressable
        accessibilityLabel={`Open contract for ${title}`}
        accessibilityRole="button"
        className="flex-row items-center px-3.5 py-3 active:opacity-70"
        onPress={onPress}
      >
        <View className="mr-3 h-10 w-10 items-center justify-center rounded-full bg-emerald-50">
          <MaterialCommunityIcons
            color="#047857"
            name="cash-multiple"
            size={20}
          />
        </View>

        <View className="flex-1">
          <View className="flex-row items-center">
            <Text
              className="mr-2 text-sm font-semibold text-slate-900"
              numberOfLines={1}
            >
              {title}
            </Text>
            <View className="rounded-full bg-emerald-50 px-2 py-0.5">
              <Text className="text-[9px] font-bold uppercase tracking-wide text-[#047857]">
                Rent
              </Text>
            </View>
          </View>
          <Text className="mt-0.5 text-xs text-slate-500">
            {formatReminderTime(occurrence.slot.time)} ·{" "}
            {reminderOffsetLabel(occurrence.slot.offset)}
          </Text>
          <Text className="mt-1 text-xs text-slate-400">
            Due {formatDateMDY(occurrence.dueDate)}
            {occurrence.contract.contractNumber
              ? ` · ${occurrence.contract.contractNumber}`
              : ""}
          </Text>
        </View>

        <MaterialCommunityIcons name="chevron-right" size={20} color="#94A3B8" />
      </Pressable>
    </View>
  );
}
