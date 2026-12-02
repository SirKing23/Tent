import { useCallback, useRef, useState } from "react";

import { useFocusReload } from "../../../hooks/useFocusReload";
import { getBillingItems } from "../../bills/services/billingRepository";
import type { BillingItem } from "../../bills/types";
import { getProperties } from "../../properties/services/propertyRepository";
import type { Property } from "../../properties/types";
import { getContracts, getTenancies } from "../../tenancy/services/tenancyRepository";
import type { Contract, Tenancy } from "../../tenancy/types";
import { getTenants } from "../../tenants/services/tenantRepository";
import type { Tenant } from "../../tenants/types";
import {
  deleteReminderRecord,
  getReminders,
  saveReminderRecord,
} from "../services/reminderRepository";
import { syncReminderNotifications } from "../services/reminderNotifications";
import type { Reminder } from "../types";

type ReminderSources = {
  bills: BillingItem[];
  contracts: Contract[];
  tenancies: Tenancy[];
  tenants: Tenant[];
  properties: Property[];
};

const EMPTY_SOURCES: ReminderSources = {
  bills: [],
  contracts: [],
  tenancies: [],
  tenants: [],
  properties: [],
};

/**
 * Reminder list state: load on focus, persist edits, and mirror device alerts.
 * Bills and contracts own their reminder settings; this page lists them beside
 * manual reminders.
 */
export function useReminders() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [sources, setSources] = useState<ReminderSources>(EMPTY_SOURCES);
  const sourcesRef = useRef<ReminderSources>(EMPTY_SOURCES);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async (): Promise<Reminder[]> => {
    const [loaded, bills, contracts, tenancies, tenants, properties] =
      await Promise.all([
        getReminders(),
        getBillingItems(),
        getContracts(),
        getTenancies(),
        getTenants(),
        getProperties(),
      ]);
    const nextSources = { bills, contracts, tenancies, tenants, properties };
    sourcesRef.current = nextSources;
    setSources(nextSources);
    setReminders(loaded);
    setIsLoading(false);
    return loaded;
  }, []);

  const sync = useCallback((loaded: Reminder[]) => {
    const current = sourcesRef.current;
    void syncReminderNotifications(
      loaded,
      current.bills,
      current.contracts,
      current.tenancies,
      current.tenants,
      current.properties,
    );
  }, []);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  useFocusReload(
    useCallback(() => {
      void (async () => {
        const loaded = await load();
        sync(loaded);
      })();
    }, [load, sync]),
  );

  const save = useCallback(
    async (reminder: Reminder) => {
      setIsSaving(true);
      try {
        await saveReminderRecord(reminder);
        const loaded = await load();
        sync(loaded);
      } finally {
        setIsSaving(false);
      }
    },
    [load, sync],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteReminderRecord(id);
      const loaded = await load();
      sync(loaded);
    },
    [load, sync],
  );

  return {
    reminders,
    bills: sources.bills,
    contracts: sources.contracts,
    tenancies: sources.tenancies,
    tenants: sources.tenants,
    properties: sources.properties,
    isLoading,
    isSaving,
    refresh,
    save,
    remove,
  };
}
