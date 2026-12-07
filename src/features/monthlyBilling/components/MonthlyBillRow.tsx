import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { formatCurrency, formatCurrencyAbsolute } from "../../../utils/currency";
import {
  getUtilityIcon,
  getUtilityIconStyle,
} from "../../bills/components/utilityIcons";
import { isSubMeterEligible } from "../../bills/logic/billingRules";
import { isRentBillId } from "../logic/monthlyBilling";
import type { BuildingBillLine } from "../types";
import { PaymentStatus } from "./PaymentStatus";

export function MonthlyBillRow({
  line,
  onPress,
  onLongPress,
}: {
  line: BuildingBillLine;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { backgroundColor, iconColor } = getUtilityIconStyle(
    line.bill.utilityType,
  );
  const rateText =
    line.rate !== undefined
      ? ` · ${formatCurrency(line.rate)}/${line.bill.displayUnit || "unit"}`
      : "";

  return (
    <Pressable
      accessibilityHint={
        onLongPress
          ? "Long press to edit or delete this one-off bill"
          : undefined
      }
      accessibilityLabel={`Set ${line.bill.name} amount`}
      className="flex-row items-center border-b border-[#eef1f6] py-3 active:opacity-70"
      delayLongPress={400}
      onLongPress={onLongPress}
      onPress={onPress}
    >
      <View
        className="mr-3 h-10 w-10 items-center justify-center rounded-[13px]"
        style={{ backgroundColor }}
      >
        <MaterialCommunityIcons
          color={iconColor}
          name={getUtilityIcon(line.bill.utilityType)}
          size={22}
        />
      </View>

      <View className="min-w-0 flex-1 pr-2">
        <View className="flex-row items-center">
          <Text
            className="mr-1.5 shrink text-sm font-extrabold text-[#0d162a]"
            numberOfLines={1}
          >
            {line.bill.name}
          </Text>
          {line.entry?.photoUri ? (
            <MaterialCommunityIcons color="#0891B2" name="camera" size={13} />
          ) : null}
        </View>
        <Text className="text-[11px] text-[#637b99]" numberOfLines={1}>
          {line.bill.billingType}
          {line.consumption !== undefined
            ? ` · ${line.consumption} ${line.bill.displayUnit || "units"}`
            : ""}
          {rateText}
        </Text>
        {isRentBillId(line.bill.id) ? (
          <Text className="mt-0.5 text-[11px] font-semibold text-[#047857]">
            Rent income from tenants
          </Text>
        ) : line.missing ? (
          <Text className="mt-0.5 text-[11px] font-semibold text-[#B45309]">
            {isSubMeterEligible(line.bill.billingType)
              ? "Enter readings or consumption, plus the invoice"
              : "Enter the invoice amount"}
          </Text>
        ) : (
          <View className="mt-0.5">
            <View className="flex-row items-center">
              <Text className="text-[10px] text-[#637b99]">Tenant share </Text>
              <Text className="text-[11px] font-bold text-[#047857]">
                {formatCurrencyAbsolute(line.coveredAmount)}
              </Text>
            </View>
            <View className="mt-0.5 flex-row items-center">
              <Text className="text-[10px] text-[#637b99]">Owner share </Text>
              <Text
                className={`text-[11px] font-bold ${
                  (line.ownerAmount ?? 0) < 0
                    ? "text-[#DC2626]"
                    : "text-[#4C45F5]"
                }`}
              >
                {formatCurrencyAbsolute(line.ownerAmount ?? 0)}
              </Text>
            </View>
          </View>
        )}
      </View>

      <View className="items-end">
        <Text className="text-sm font-extrabold text-[#0d162a]">
          {line.invoiceAmount !== undefined
            ? formatCurrency(line.invoiceAmount)
            : "—"}
        </Text>
        {line.ownerAmount !== undefined && line.ownerAmount < 0 ? (
          <Text className="text-[10px] font-bold text-[#DC2626]">
            Over by {formatCurrencyAbsolute(line.ownerAmount)}
          </Text>
        ) : null}
        <PaymentStatus paidAt={line.entry?.paidAt} />
      </View>
    </Pressable>
  );
}
