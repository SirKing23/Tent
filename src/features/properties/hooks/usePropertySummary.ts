import { useCallback, useMemo, useState } from "react";

import { useFocusReload } from "../../../hooks/useFocusReload";
import { getBillingItems } from "../../bills/services/billingRepository";
import type { BillingItem } from "../../bills/types";
import { syncAllReminderAlerts } from "../../reminders/services/reminderSync";
import { buildPropertyOccupancy } from "../../tenancy/logic/occupancy";
import {
  assignTenant as assignTenantRecord,
  getContracts,
  getTenancies,
  recordMoveOut,
  renewContract as renewContractRecord,
  terminateContract as terminateContractRecord,
} from "../../tenancy/services/tenancyRepository";
import type {
  AssignTenantInput,
  Contract,
  ContractDraft,
  Tenancy,
} from "../../tenancy/types";
import { getTenants } from "../../tenants/services/tenantRepository";
import type { Tenant } from "../../tenants/types";
import {
  resolvePropertySummary,
  type PropertySummary,
} from "../logic/propertyRules";
import {
  getBuildings,
  getProperties,
} from "../services/propertyRepository";
import type { Property } from "../types";

/**
 * Property summary: the property, its linked bills/tenants, current occupancy,
 * and the actions that assign, end, or renew a tenancy.
 */
export function usePropertySummary(id: string | undefined) {
  const [property, setProperty] = useState<Property | null>(null);
  const [bills, setBills] = useState<BillingItem[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [buildings, setBuildings] = useState<Property[]>([]);
  const [tenancies, setTenancies] = useState<Tenancy[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);

  const refresh = useCallback(async () => {
    const [
      propertiesData,
      billsData,
      tenantsData,
      buildingsData,
      tenanciesData,
      contractsData,
    ] = await Promise.all([
      getProperties(),
      getBillingItems(),
      getTenants(),
      getBuildings(),
      getTenancies(),
      getContracts(),
    ]);
    setProperty(propertiesData.find((item) => item.id === id) ?? null);
    setBills(billsData);
    setTenants(tenantsData);
    setBuildings(buildingsData);
    setTenancies(tenanciesData);
    setContracts(contractsData);
  }, [id]);

  useFocusReload(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const summary: PropertySummary = resolvePropertySummary({
    property,
    bills,
    tenants,
    buildings,
  });

  const occupancy = useMemo(
    () => buildPropertyOccupancy({ property, tenancies, contracts, tenants }),
    [contracts, property, tenancies, tenants],
  );

  const assignTenant = useCallback(
    async (input: AssignTenantInput) => {
      await assignTenantRecord(input);
      await refresh();
      void syncAllReminderAlerts();
    },
    [refresh],
  );

  const moveOut = useCallback(
    async (params: {
      tenancy: Tenancy;
      contracts: readonly Contract[];
      moveOutDate: string;
      reason: string;
      notes: string;
    }) => {
      await recordMoveOut(params);
      await refresh();
      void syncAllReminderAlerts();
    },
    [refresh],
  );

  const renewContract = useCallback(
    async (params: {
      previousContract: Contract;
      propertyId: string;
      draft: ContractDraft;
    }) => {
      await renewContractRecord(params);
      await refresh();
      void syncAllReminderAlerts();
    },
    [refresh],
  );

  const terminateContract = useCallback(
    async (params: { contractId: string; date: string; reason: string }) => {
      await terminateContractRecord(params);
      await refresh();
      void syncAllReminderAlerts();
    },
    [refresh],
  );

  return {
    property,
    summary,
    occupancy,
    tenants,
    assignTenant,
    moveOut,
    renewContract,
    terminateContract,
    refresh,
  };
}
