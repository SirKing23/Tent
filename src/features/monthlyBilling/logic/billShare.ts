import type { BillingItem } from "../../bills/types";
import { resolveBillDueDate } from "../../dashboard/logic/dashboardData";
import type { Property } from "../../properties/types";
import { getTenantName } from "../../tenants/logic/tenantRules";
import type { Tenant } from "../../tenants/types";
import { formatDateMDY } from "../../../utils/date";
import type {
  BuildingBillLine,
  BuildingMonthlyBilling,
  UnitMonthlyBilling,
} from "../types";

/** One utility line as shown on the shareable invoice. */
export type ShareableBill = {
  id: string;
  name: string;
  utilityType: BillingItem["utilityType"];
  displayUnit: string;
  amount?: number;
  dueDate?: string;
  reading?: number;
  previousReading?: number;
  consumption?: number;
  /** Price per unit computed from the building's invoice, when applicable. */
  rate?: number;
  /** Stored photo of the utility bill itself. */
  photoUri?: string;
  /** Photo of the unit's own sub-meter, recorded by the tenant/owner. */
  subMeterPhotoUri?: string;
};

export type BillShareTarget = {
  kind: "building" | "unit";
  property: Property;
  period: string;
  recipients: string[];
  bills: ShareableBill[];
};

const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const activeTenantNames = (tenants: readonly Tenant[]): string[] =>
  tenants
    .filter((tenant) => tenant.tenantStatus === "Active")
    .map((tenant) => getTenantName(tenant))
    .filter(Boolean);

const resolveDueDate = (
  bill: BillingItem,
  period: string,
): string | undefined => {
  const dueDate = resolveBillDueDate(bill, period);
  return dueDate ? formatDateMDY(dueDate) : undefined;
};

const toShareableBill = (
  line: Pick<
    BuildingBillLine,
    "bill" | "reading" | "previousReading" | "consumption"
  > & {
    amount?: number;
    rate?: number;
    photoUri?: string;
    subMeterPhotoUri?: string;
  },
  period: string,
): ShareableBill => ({
  id: line.bill.id,
  name: line.bill.name,
  utilityType: line.bill.utilityType,
  displayUnit: line.bill.displayUnit,
  amount: line.amount,
  dueDate: resolveDueDate(line.bill, period),
  reading: line.reading,
  previousReading: line.previousReading,
  consumption: line.consumption,
  rate: line.rate,
  photoUri: line.photoUri,
  subMeterPhotoUri: line.subMeterPhotoUri,
});

export const buildBuildingShareTarget = ({
  billing,
  period,
  tenants,
}: {
  billing: BuildingMonthlyBilling;
  period: string;
  tenants: readonly Tenant[];
}): BillShareTarget => {
  const tenantsById = new Map(tenants.map((tenant) => [tenant.id, tenant]));
  const linkedTenants = billing.property.tenantIds
    .map((tenantId) => tenantsById.get(tenantId))
    .filter((tenant): tenant is Tenant => Boolean(tenant));

  return {
    kind: "building",
    property: billing.property,
    period,
    recipients: activeTenantNames(linkedTenants),
    bills: billing.lines.map((line) =>
      toShareableBill(
        { ...line, amount: line.invoiceAmount, photoUri: line.entry?.photoUri },
        period,
      ),
    ),
  };
};

/**
 * A unit is billed with the building's rate per unit, so the invoice a tenant
 * receives has to show it. `ratesByBillId` carries the building line's rate.
 */
export const buildUnitShareTarget = ({
  unit,
  period,
  ratesByBillId,
  photosByBillId,
}: {
  unit: UnitMonthlyBilling;
  period: string;
  ratesByBillId?: ReadonlyMap<string, number | undefined>;
  /** The building's bill photo, shown for the utilities it covers. */
  photosByBillId?: ReadonlyMap<string, string | undefined>;
}): BillShareTarget => ({
  kind: "unit",
  property: unit.property,
  period,
  recipients: activeTenantNames(unit.tenants),
  bills: unit.lines.map((line) => {
    // A unit sub-meter belongs to the building's bill, so the utility's own
    // photo travels with it; the unit's reading photo is offered separately.
    const buildingPhoto = photosByBillId?.get(line.bill.id);
    const unitPhoto = line.photoUri;
    const isSubMeter = line.source !== "independent";

    return toShareableBill(
      {
        ...line,
        rate: ratesByBillId?.get(line.bill.id),
        photoUri: isSubMeter ? buildingPhoto ?? unitPhoto : unitPhoto,
        subMeterPhotoUri:
          isSubMeter && unitPhoto && unitPhoto !== buildingPhoto
            ? unitPhoto
            : undefined,
      },
      period,
    );
  }),
});

/** Utilities with a recorded amount are checked by default. */
export const getDefaultShareSelection = (target: BillShareTarget): string[] =>
  target.bills
    .filter((bill) => bill.amount !== undefined)
    .map((bill) => bill.id);

/**
 * Bills whose recorded photos are included by default: every selected bill
 * that already has the given photo.
 */
export const getDefaultSharePhotoSelection = (
  target: BillShareTarget,
  selectedBillIds: readonly string[],
  kind: "bill" | "sub-meter" = "bill",
): string[] =>
  target.bills
    .filter((bill) => {
      if (!selectedBillIds.includes(bill.id)) return false;
      return kind === "sub-meter" ? bill.subMeterPhotoUri : bill.photoUri;
    })
    .map((bill) => bill.id);


export const getSelectedBills = (
  target: BillShareTarget,
  selectedIds: readonly string[],
): ShareableBill[] =>
  target.bills.filter((bill) => selectedIds.includes(bill.id));

export const getInvoiceTotal = (bills: readonly ShareableBill[]): number =>
  round2(bills.reduce((total, bill) => total + (bill.amount ?? 0), 0));
