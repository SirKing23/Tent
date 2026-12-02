import { getBillingItems } from "../../bills/services/billingRepository";
import { getProperties } from "../../properties/services/propertyRepository";
import { getContracts, getTenancies } from "../../tenancy/services/tenancyRepository";
import { getTenants } from "../../tenants/services/tenantRepository";
import { syncReminderNotifications } from "./reminderNotifications";
import { getReminders } from "./reminderRepository";

/**
 * Re-schedules every device alert from the database: manual reminders plus the
 * reminders configured on bills and contracts. Call it after anything that can
 * change either list, so a saved form schedules its alerts immediately.
 */
export async function syncAllReminderAlerts(): Promise<void> {
  try {
    const [reminders, bills, contracts, tenancies, tenants, properties] =
      await Promise.all([
        getReminders(),
        getBillingItems(),
        getContracts(),
        getTenancies(),
        getTenants(),
        getProperties(),
      ]);
    await syncReminderNotifications(
      reminders,
      bills,
      contracts,
      tenancies,
      tenants,
      properties,
    );
  } catch (error) {
    console.warn("Unable to refresh reminder alerts:", error);
  }
}
