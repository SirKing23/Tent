import { useCallback, useState } from "react";

import { useFocusReload } from "../../../hooks/useFocusReload";
import { persistPhoto } from "../../../services/photoStorage";
import { createTimestampId } from "../../../utils/id";
import { getBillingItems } from "../../bills/services/billingRepository";
import type { BillingItem } from "../../bills/types";
import { syncAllReminderAlerts } from "../../reminders/services/reminderSync";
import {
  contractMatchesDraft,
  contractToFormValues,
  contractValuesToDraft,
  defaultContractValues,
  pickCurrentContract,
  validateContractDraft,
} from "../../tenancy/logic/occupancy";
import {
  getContracts,
  getTenancies,
  reconcilePropertyTenants,
} from "../../tenancy/services/tenancyRepository";
import type {
  Contract,
  ContractFormValues,
  ContractDraft,
} from "../../tenancy/types";
import { getTenantName } from "../../tenants/logic/tenantRules";
import { getTenants } from "../../tenants/services/tenantRepository";
import type { Tenant } from "../../tenants/types";
import type { ValidationResult } from "../../../types/validation";
import {
  buildPropertyRecord,
  propertyToDraft,
} from "../logic/propertyRules";
import {
  deletePropertyRecord,
  getBuildings,
  getChildUnits,
  getProperties,
  savePropertyRecord,
} from "../services/propertyRepository";
import type { Property, PropertyDraft } from "../types";

const EMPTY_PROPERTY_DRAFT: PropertyDraft = {
  name: "",
  type: "Building",
  parentBuildingId: null,
  street: "",
  street2: "",
  barangay: "",
  city: "",
  province: "",
  zipCode: "",
  country: "Philippines",
  monthlyRent: null,
  photos: [],
  billIds: [],
  subMeterBillIds: [],
  fixedBillShares: {},
  tenantIds: [],
};

/**
 * Multi-step property form: owns the draft, reference data, relation toggles,
 * photo persistence, save, and the child-unit delete guard.
 */
export function usePropertyForm({
  id,
  presetParentBuildingId,
  presetType,
}: {
  id?: string;
  presetParentBuildingId?: string;
  presetType?: string;
}) {
  const [form, setForm] = useState<PropertyDraft>(() => ({
    ...EMPTY_PROPERTY_DRAFT,
    parentBuildingId: presetParentBuildingId ?? null,
    type: presetType === "Unit" ? "Unit" : "Building",
  }));
  const [bills, setBills] = useState<BillingItem[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [buildings, setBuildings] = useState<Property[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  // Contract step: one draft per linked tenant, skipped entirely when the user
  // has no contract to record.
  const [contractValues, setContractValues] = useState<
    Record<string, ContractFormValues>
  >({});
  // Contracts as saved, so an edit can be detected and replaced.
  const [savedContracts, setSavedContracts] = useState<
    Record<string, Contract>
  >({});
  const [noContractNeeded, setNoContractNeeded] = useState(false);

  // Re-loads on focus so bills/tenants created from this screen appear.
  useFocusReload(
    useCallback(() => {
      void (async () => {
        const [billsData, tenantsData, buildingsData, tenancies, contracts] =
          await Promise.all([
            getBillingItems(),
            getTenants(),
            getBuildings(),
            getTenancies(),
            getContracts(),
          ]);
        setBills(billsData);
        setTenants(tenantsData);
        setBuildings(buildingsData);

        if (!id) return;
        const existing = (await getProperties()).find((item) => item.id === id);
        if (!existing) return;

        const draft = propertyToDraft(existing);
        setForm(draft);

        // Pre-fill the contract step from the current occupancy so editing an
        // existing property keeps its agreed terms.
        const prefilled: Record<string, ContractFormValues> = {};
        const saved: Record<string, Contract> = {};
        for (const tenantId of draft.tenantIds) {
          const tenancy = tenancies.find(
            (item) =>
              item.propertyId === existing.id &&
              item.tenantId === tenantId &&
              (item.status === "Active" || item.status === "Upcoming"),
          );
          const contract = tenancy
            ? pickCurrentContract(
                contracts.filter((item) => item.tenancyId === tenancy.id),
              )
            : undefined;
          prefilled[tenantId] = contract
            ? contractToFormValues(contract)
            : defaultContractValues(draft.monthlyRent);
          if (contract) saved[tenantId] = contract;
        }
        setContractValues(prefilled);
        setSavedContracts(saved);
      })();
    }, [id]),
  );

  const update = useCallback(
    <K extends keyof PropertyDraft>(field: K, value: PropertyDraft[K]) =>
      setForm((current) => ({ ...current, [field]: value })),
    [],
  );

  const applyParentAddress = useCallback(
    (buildingId: string) => {
      const building = buildings.find((item) => item.id === buildingId);
      if (!building) return;
      setForm((current) => ({
        ...current,
        street: building.street,
        street2: building.street2,
        barangay: building.barangay,
        city: building.city,
        province: building.province,
        zipCode: building.zipCode,
        country: building.country,
      }));
    },
    [buildings],
  );

  const clearAddress = useCallback(
    () =>
      setForm((current) => ({
        ...current,
        street: "",
        street2: "",
        barangay: "",
        city: "",
        province: "",
        zipCode: "",
        country: "Philippines",
      })),
    [],
  );

  const toggleBill = useCallback((billId: string) => {
    setForm((current) => {
      const isSelected = current.billIds.includes(billId);
      return {
        ...current,
        billIds: isSelected
          ? current.billIds.filter((id) => id !== billId)
          : [...current.billIds, billId],
        subMeterBillIds: isSelected
          ? current.subMeterBillIds.filter((id) => id !== billId)
          : current.subMeterBillIds,
        fixedBillShares: isSelected
          ? Object.fromEntries(
              Object.entries(current.fixedBillShares).filter(
                ([id]) => id !== billId,
              ),
            )
          : current.fixedBillShares,
      };
    });
  }, []);

  const toggleSubMeterBill = useCallback((billId: string) => {
    setForm((current) => ({
      ...current,
      subMeterBillIds: current.subMeterBillIds.includes(billId)
        ? current.subMeterBillIds.filter((id) => id !== billId)
        : [...current.subMeterBillIds, billId],
    }));
  }, []);

  const toggleFixedShare = useCallback((billId: string) => {
    setForm((current) => {
      const shares = { ...current.fixedBillShares };
      if (shares[billId] !== undefined) {
        delete shares[billId];
      } else {
        shares[billId] = 0;
      }
      return { ...current, fixedBillShares: shares };
    });
  }, []);

  const setFixedShareAmount = useCallback((billId: string, amount: number) => {
    setForm((current) => ({
      ...current,
      fixedBillShares: { ...current.fixedBillShares, [billId]: amount },
    }));
  }, []);

  const toggleTenant = useCallback((tenantId: string) => {
    setForm((current) => ({
      ...current,
      tenantIds: current.tenantIds.includes(tenantId)
        ? current.tenantIds.filter((id) => id !== tenantId)
        : [...current.tenantIds, tenantId],
    }));
  }, []);

  /** Contract values for a tenant, defaulting to a fresh one-year term. */
  const contractFor = useCallback(
    (tenantId: string): ContractFormValues =>
      contractValues[tenantId] ?? defaultContractValues(form.monthlyRent),
    [contractValues, form.monthlyRent],
  );

  const updateContract = useCallback(
    (tenantId: string, patch: Partial<ContractFormValues>) =>
      setContractValues((current) => ({
        ...current,
        [tenantId]: {
          ...(current[tenantId] ?? defaultContractValues(form.monthlyRent)),
          ...patch,
        },
      })),
    [form.monthlyRent],
  );

  /**
   * Contracts whose drafted terms differ from what is saved. Saving replaces
   * them: the old contract is terminated and the edit becomes a new contract.
   */
  const getContractChanges = useCallback(
    (): { tenantId: string; contractNumber: string }[] => {
      if (noContractNeeded) return [];

      return form.tenantIds.flatMap((tenantId) => {
        const saved = savedContracts[tenantId];
        if (!saved) return [];
        const draft = contractValuesToDraft(contractFor(tenantId));
        if (contractMatchesDraft(saved, draft)) return [];
        return [{ tenantId, contractNumber: saved.contractNumber }];
      });
    },
    [contractFor, form.tenantIds, noContractNeeded, savedContracts],
  );

  /** Validates every contract card; returns the first problem found. */
  const validateContracts = useCallback((): ValidationResult => {
    if (noContractNeeded) return { valid: true };

    for (const tenantId of form.tenantIds) {
      const draft: ContractDraft = contractValuesToDraft(contractFor(tenantId));
      const result = validateContractDraft(draft);
      if (result.valid) continue;

      const tenant = tenants.find((item) => item.id === tenantId);
      return {
        ...result,
        message: tenant
          ? `${getTenantName(tenant)}: ${result.message}`
          : result.message,
      };
    }
    return { valid: true };
  }, [contractFor, form.tenantIds, noContractNeeded, tenants]);

  const addPhotos = useCallback((uris: string[]) => {
    setForm((current) => ({ ...current, photos: [...current.photos, ...uris] }));
  }, []);

  const removePhoto = useCallback((index: number) => {
    setForm((current) => ({
      ...current,
      photos: current.photos.filter((_, itemIndex) => itemIndex !== index),
    }));
  }, []);

  const save = useCallback(async () => {
    setIsSaving(true);
    try {
      // Copy freshly picked photos into app-private storage; existing
      // app-private paths are returned unchanged.
      const persistedPhotos = (
        await Promise.all(
          form.photos.map((photo) => persistPhoto(photo, "property-photo")),
        )
      ).filter((photo): photo is string => Boolean(photo));

      const record = buildPropertyRecord({
        id: id ?? createTimestampId(),
        draft: form,
        persistedPhotos,
        bills,
        parentBillIds: buildings.find(
          (building) => building.id === form.parentBuildingId,
        )?.billIds,
        createdAt: new Date().toISOString(),
      });

      await savePropertyRecord(record);
      // Keep the occupancy history aligned with tenants picked in this form.
      // A sync failure must not report the saved property as failed.
      try {
        const contractsByTenant: Record<string, ContractDraft> = {};
        if (!noContractNeeded) {
          for (const tenantId of form.tenantIds) {
            contractsByTenant[tenantId] = contractValuesToDraft(
              contractFor(tenantId),
            );
          }
        }
        await reconcilePropertyTenants(record, {
          contractsByTenant,
          skipContracts: noContractNeeded,
          replaceChangedContracts: true,
        });
        // Contracts can carry reminders; refresh the device alerts.
        void syncAllReminderAlerts();
      } catch (error) {
        console.error("Unable to sync occupancy history:", error);
      }
    } finally {
      setIsSaving(false);
    }
  }, [bills, buildings, contractFor, form, id, noContractNeeded]);

  /** A building can only be removed once its units are gone or reassigned. */
  const countChildUnits = useCallback(
    async () => (id ? (await getChildUnits(id)).length : 0),
    [id],
  );

  const deleteRecord = useCallback(async () => {
    if (id) await deletePropertyRecord(id);
  }, [id]);

  return {
    form,
    bills,
    tenants,
    buildings,
    isSaving,
    update,
    applyParentAddress,
    clearAddress,
    toggleBill,
    toggleSubMeterBill,
    toggleFixedShare,
    setFixedShareAmount,
    toggleTenant,
    contractFor,
    updateContract,
    noContractNeeded,
    setNoContractNeeded,
    getContractChanges,
    validateContracts,
    addPhotos,
    removePhoto,
    save,
    countChildUnits,
    deleteRecord,
  };
}
