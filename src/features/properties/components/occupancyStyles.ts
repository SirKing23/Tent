import type { PropertyOccupancy } from "../logic/propertyRules";

/** Cards display vacancy and occupancy status pills. */
export const PROPERTY_OCCUPANCY_STYLES: Record<
  PropertyOccupancy,
  { pill: string; pillText: string; label: string }
> = {
  vacant: {
    pill: "bg-[#E8F7EE]",
    pillText: "text-[#0F8A4F]",
    label: "Vacant",
  },
  occupied: {
    pill: "bg-[#E7F0FE]",
    pillText: "text-[#2563EB]",
    label: "Occupied",
  },
};
