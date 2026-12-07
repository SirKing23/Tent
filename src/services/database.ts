import * as SQLite from "expo-sqlite";

import { importLegacyAsyncStorageData } from "./legacyStorageMigration";

/** File name of the SQLite database stored in the app's documents directory. */
export const DATABASE_NAME = "myapptemplate.db";

/** Bump this when a new migration step is appended to `runMigrations`. */
const DATABASE_VERSION = 25;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Occupancy tables; also re-verified on every open so upgrades self-heal. */
const OCCUPANCY_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS tenancies (
    id TEXT PRIMARY KEY NOT NULL,
    property_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    move_in_date TEXT NOT NULL,
    move_out_date TEXT,
    status TEXT NOT NULL DEFAULT 'Active',
    move_out_reason TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_tenancies_property
    ON tenancies (property_id, move_in_date DESC);

  CREATE INDEX IF NOT EXISTS idx_tenancies_tenant
    ON tenancies (tenant_id, move_in_date DESC);

  CREATE TABLE IF NOT EXISTS contracts (
    id TEXT PRIMARY KEY NOT NULL,
    tenancy_id TEXT NOT NULL,
    contract_number TEXT NOT NULL DEFAULT '',
    start_date TEXT NOT NULL,
    end_date TEXT,
    monthly_rent REAL NOT NULL DEFAULT 0,
    security_deposit REAL NOT NULL DEFAULT 0,
    advance_payment REAL NOT NULL DEFAULT 0,
    payment_frequency TEXT NOT NULL DEFAULT 'Monthly',
    payment_due_day INTEGER,
    payment_weekday INTEGER,
    payment_due_dates TEXT NOT NULL DEFAULT '[]',
    reminder TEXT,
    lease_type TEXT NOT NULL DEFAULT 'Indefinite',
    terms TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    termination_date TEXT,
    termination_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_contracts_tenancy
    ON contracts (tenancy_id, start_date DESC);
`;

type RequiredColumn = [name: string, definition: string];

const TENANCY_COLUMNS: RequiredColumn[] = [
  ["property_id", "TEXT NOT NULL DEFAULT ''"],
  ["tenant_id", "TEXT NOT NULL DEFAULT ''"],
  ["move_in_date", "TEXT NOT NULL DEFAULT ''"],
  ["move_out_date", "TEXT"],
  ["status", "TEXT NOT NULL DEFAULT 'Active'"],
  ["move_out_reason", "TEXT NOT NULL DEFAULT ''"],
  ["notes", "TEXT NOT NULL DEFAULT ''"],
  ["created_at", "TEXT NOT NULL DEFAULT ''"],
  ["updated_at", "TEXT NOT NULL DEFAULT ''"],
];

const CONTRACT_COLUMNS: RequiredColumn[] = [
  ["tenancy_id", "TEXT NOT NULL DEFAULT ''"],
  ["contract_number", "TEXT NOT NULL DEFAULT ''"],
  ["start_date", "TEXT NOT NULL DEFAULT ''"],
  ["end_date", "TEXT"],
  ["monthly_rent", "REAL NOT NULL DEFAULT 0"],
  ["security_deposit", "REAL NOT NULL DEFAULT 0"],
  ["advance_payment", "REAL NOT NULL DEFAULT 0"],
  ["payment_frequency", "TEXT NOT NULL DEFAULT 'Monthly'"],
  ["payment_due_day", "INTEGER"],
  ["payment_weekday", "INTEGER"],
  ["payment_due_dates", "TEXT NOT NULL DEFAULT '[]'"],
  ["reminder", "TEXT"],
  ["lease_type", "TEXT NOT NULL DEFAULT 'Indefinite'"],
  ["terms", "TEXT NOT NULL DEFAULT ''"],
  ["status", "TEXT NOT NULL DEFAULT 'Active'"],
  ["termination_date", "TEXT"],
  ["termination_reason", "TEXT NOT NULL DEFAULT ''"],
  ["created_at", "TEXT NOT NULL DEFAULT ''"],
  ["updated_at", "TEXT NOT NULL DEFAULT ''"],
];

/** Adds any column a table is missing; table names come from constants only. */
const ensureColumns = async (
  db: SQLite.SQLiteDatabase,
  table: string,
  required: RequiredColumn[],
) => {
  const tableRow = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    table,
  );
  if (!tableRow) return;

  const columns = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(${table})`,
  );
  const existing = new Set(columns.map((column) => column.name));

  for (const [name, definition] of required) {
    if (existing.has(name)) continue;
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    existing.add(name);
  }
};

const OCCUPANCY_INDEXES: Record<string, string[]> = {
  tenancies: ["idx_tenancies_property", "idx_tenancies_tenant"],
  contracts: ["idx_contracts_tenancy"],
};

const TENANCY_KNOWN_COLUMNS = [
  "id",
  ...TENANCY_COLUMNS.map(([name]) => name),
];

const CONTRACT_KNOWN_COLUMNS = [
  "id",
  ...CONTRACT_COLUMNS.map(([name]) => name),
];

type TableColumn = {
  name: string;
  notnull: number;
  dflt_value: string | null;
};

/**
 * Earlier builds may have created these tables with their own required
 * columns, which `CREATE TABLE IF NOT EXISTS` cannot correct. When an unknown
 * NOT NULL column without a default is found, the table is rebuilt with the
 * canonical schema and its rows are copied across.
 */
const normalizeTable = async (
  db: SQLite.SQLiteDatabase,
  table: "tenancies" | "contracts",
  known: string[],
) => {
  const tableRow = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    table,
  );
  if (!tableRow) return;

  const columns = await db.getAllAsync<TableColumn>(
    `PRAGMA table_info(${table})`,
  );
  const hasUnknownRequired = columns.some(
    (column) =>
      column.notnull === 1 &&
      column.dflt_value === null &&
      !known.includes(column.name),
  );
  if (!hasUnknownRequired) return;

  const backup = `${table}_legacy_schema`;
  const columnList = known.join(", ");

  await db.withTransactionAsync(async () => {
    for (const index of OCCUPANCY_INDEXES[table] ?? []) {
      await db.execAsync(`DROP INDEX IF EXISTS ${index}`);
    }
    await db.execAsync(`DROP TABLE IF EXISTS ${backup}`);
    await db.execAsync(`ALTER TABLE ${table} RENAME TO ${backup}`);
    await db.execAsync(OCCUPANCY_SCHEMA_SQL);
    await db.execAsync(
      `INSERT INTO ${table} (${columnList}) SELECT ${columnList} FROM ${backup}`,
    );
    await db.execAsync(`DROP TABLE ${backup}`);
  });
};

/**
 * Repairs schema that a partial upgrade may have skipped. Runs on every open
 * (a few cheap PRAGMAs) so a database whose `user_version` advanced without
 * its DDL — e.g. an app build reloaded between version bump and migration —
 * heals instead of failing every query.
 */
const ensureSchema = async (db: SQLite.SQLiteDatabase) => {
  await ensureColumns(db, "properties", [["monthly_rent", "REAL"]]);
  await ensureColumns(db, "billing_items", [["reading_mode", "TEXT"]]);
  await ensureColumns(db, "monthly_bill_items", [["reading_mode", "TEXT"]]);
  await ensureColumns(db, "tenancies", TENANCY_COLUMNS);
  await ensureColumns(db, "contracts", CONTRACT_COLUMNS);
  await normalizeTable(db, "tenancies", TENANCY_KNOWN_COLUMNS);
  await normalizeTable(db, "contracts", CONTRACT_KNOWN_COLUMNS);

  await db.execAsync(OCCUPANCY_SCHEMA_SQL);
};

/**
 * Applies schema updates one version at a time using `PRAGMA user_version`.
 * Every step must be idempotent so an interrupted upgrade can safely re-run.
 */
const runMigrations = async (db: SQLite.SQLiteDatabase) => {
  const versionRow = await db.getFirstAsync<{ user_version: number }>(
    "PRAGMA user_version",
  );
  const currentVersion = versionRow?.user_version ?? 0;

  // Runs before the version gate: repairs a database that claims to be current
  // but is missing columns or tables.
  await ensureSchema(db);

  if (currentVersion >= DATABASE_VERSION) return;

  if (currentVersion < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS billing_items (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        utility_type TEXT NOT NULL DEFAULT 'Other bills',
        billing_type TEXT NOT NULL DEFAULT '',
        reading_mode TEXT,
        display_unit TEXT NOT NULL DEFAULT '',
        default_amount REAL,
        due_date_type TEXT NOT NULL DEFAULT '',
        fixed_due_date TEXT,
        recurring_rule TEXT,
        recurring_day INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cashbooks (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        initial_cash_in REAL NOT NULL DEFAULT 0,
        initial_cash_out REAL NOT NULL DEFAULT 0,
        date TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS cashbook_entries (
        id TEXT PRIMARY KEY NOT NULL,
        cashbook_id TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'cashIn',
        amount REAL NOT NULL DEFAULT 0,
        payment_mode TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL,
        image_uri TEXT,
        created_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_cashbook_entries_cashbook
        ON cashbook_entries (cashbook_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS tenants (
        id TEXT PRIMARY KEY NOT NULL,
        tenant_status TEXT NOT NULL DEFAULT 'Active',
        photo TEXT,
        first_name TEXT NOT NULL DEFAULT '',
        middle_name TEXT NOT NULL DEFAULT '',
        last_name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        id_type TEXT NOT NULL DEFAULT '',
        id_number TEXT NOT NULL DEFAULT '',
        id_photo TEXT
      );
    `);
  }

  if (currentVersion < 2) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS properties (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT 'Building',
        parent_building_id TEXT,
        street TEXT NOT NULL DEFAULT '',
        street2 TEXT NOT NULL DEFAULT '',
        barangay TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        province TEXT NOT NULL DEFAULT '',
        zip_code TEXT NOT NULL DEFAULT '',
        country TEXT NOT NULL DEFAULT 'Philippines',
        bill_ids TEXT NOT NULL DEFAULT '[]',
        tenant_ids TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
    `);
  }

  if (currentVersion < 3) {
    const propertyColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(properties)",
    );
    if (!propertyColumns.some((column) => column.name === "photos")) {
      await db.execAsync(
        "ALTER TABLE properties ADD COLUMN photos TEXT NOT NULL DEFAULT '[]'",
      );
    }
  }

  if (currentVersion < 4) {
    const propertyColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(properties)",
    );
    if (!propertyColumns.some((column) => column.name === "sub_meter_bill_ids")) {
      await db.execAsync(
        "ALTER TABLE properties ADD COLUMN sub_meter_bill_ids TEXT NOT NULL DEFAULT '[]'",
      );
    }
  }

  if (currentVersion < 5) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS monthly_bill_entries (
        id TEXT PRIMARY KEY NOT NULL,
        period TEXT NOT NULL,
        property_id TEXT NOT NULL,
        billing_item_id TEXT NOT NULL,
        reading REAL,
        amount REAL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE(period, property_id, billing_item_id)
      );

      CREATE INDEX IF NOT EXISTS idx_monthly_bill_entries_period
        ON monthly_bill_entries (period, property_id);
    `);
  }

  if (currentVersion < 6) {
    const entryColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(monthly_bill_entries)",
    );
    if (!entryColumns.some((column) => column.name === "photo_uri")) {
      await db.execAsync(
        "ALTER TABLE monthly_bill_entries ADD COLUMN photo_uri TEXT",
      );
    }
  }

  if (currentVersion < 7) {
    const entryColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(monthly_bill_entries)",
    );
    if (!entryColumns.some((column) => column.name === "previous_reading")) {
      await db.execAsync(
        "ALTER TABLE monthly_bill_entries ADD COLUMN previous_reading REAL",
      );
    }
  }

  if (currentVersion < 8) {
    const propertyColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(properties)",
    );
    if (!propertyColumns.some((column) => column.name === "fixed_bill_shares")) {
      await db.execAsync(
        "ALTER TABLE properties ADD COLUMN fixed_bill_shares TEXT NOT NULL DEFAULT '{}'",
      );
    }
  }

  if (currentVersion < 9) {
    const entryColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(monthly_bill_entries)",
    );
    const addColumn = async (name: string, definition: string) => {
      if (!entryColumns.some((column) => column.name === name)) {
        await db.execAsync(
          `ALTER TABLE monthly_bill_entries ADD COLUMN ${name} ${definition}`,
        );
      }
    };
    await addColumn("paid_at", "TEXT");
    await addColumn("payment_mode", "TEXT");
    await addColumn("payment_description", "TEXT");
    await addColumn("payment_proof_uri", "TEXT");
  }

  if (currentVersion < 10) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS monthly_bill_items (
        id TEXT PRIMARY KEY NOT NULL,
        period TEXT NOT NULL,
        property_id TEXT NOT NULL,
        name TEXT NOT NULL,
        utility_type TEXT NOT NULL DEFAULT 'Other bills',
        billing_type TEXT NOT NULL DEFAULT '',
        reading_mode TEXT,
        display_unit TEXT NOT NULL DEFAULT '',
        default_amount REAL,
        due_date_type TEXT NOT NULL DEFAULT '',
        fixed_due_date TEXT,
        recurring_rule TEXT,
        recurring_day INTEGER,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_monthly_bill_items_period_property
        ON monthly_bill_items (period, property_id);
    `);
  }

  if (currentVersion < 11) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        remind_at TEXT NOT NULL,
        repeat_rule TEXT NOT NULL DEFAULT 'none',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_reminders_remind_at
        ON reminders (remind_at);
    `);
  }

  if (currentVersion < 12) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS user_profile (
        id TEXT PRIMARY KEY NOT NULL,
        full_name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        currency_code TEXT NOT NULL DEFAULT 'PHP',
        currency_symbol TEXT NOT NULL DEFAULT '₱',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS app_security (
        id TEXT PRIMARY KEY NOT NULL,
        pin_hash TEXT NOT NULL,
        pin_salt TEXT NOT NULL,
        pin_algorithm TEXT NOT NULL DEFAULT 'PBKDF2-SHA256',
        pin_iterations INTEGER NOT NULL DEFAULT 100000
          CHECK (pin_iterations > 0),
        pin_length INTEGER NOT NULL DEFAULT 6,
        biometric_enabled INTEGER NOT NULL DEFAULT 0
          CHECK (biometric_enabled IN (0, 1)),
        failed_attempts INTEGER NOT NULL DEFAULT 0
          CHECK (failed_attempts >= 0),
        locked_until TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        id TEXT PRIMARY KEY NOT NULL,
        setting_key TEXT NOT NULL UNIQUE,
        setting_value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Older builds kept the profile as a JSON blob in `meta`. Copy it across so
    // an install that already entered a name/email keeps it after the upgrade.
    const legacyProfile = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM meta WHERE key = ?",
      "user.profile",
    );
    if (legacyProfile?.value) {
      try {
        const parsed = JSON.parse(legacyProfile.value) as {
          fullName?: unknown;
          email?: unknown;
        };
        const fullName =
          typeof parsed.fullName === "string" ? parsed.fullName.trim() : "";
        const email =
          typeof parsed.email === "string"
            ? parsed.email.trim().toLowerCase()
            : "";
        if (fullName || email) {
          const now = new Date().toISOString();
          await db.runAsync(
            `INSERT INTO user_profile (
              id, full_name, email, currency_code, currency_symbol,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO NOTHING`,
            "local",
            fullName,
            email,
            "PHP",
            "₱",
            now,
            now,
          );
        }
      } catch {
        // A malformed legacy row is ignored; onboarding will ask for it again.
      }
      await db.runAsync("DELETE FROM meta WHERE key = ?", "user.profile");
    }
  }

  if (currentVersion < 13) {
    const profileColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(user_profile)",
    );
    if (!profileColumns.some((column) => column.name === "photo_uri")) {
      await db.execAsync("ALTER TABLE user_profile ADD COLUMN photo_uri TEXT");
    }
  }

  // PIN length is stored so a legacy six-digit PIN can still be verified after
  // the app switched new PINs to four digits. Rows written before this column
  // existed are all six-digit, which is the column default.
  if (currentVersion < 14) {
    const securityColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(app_security)",
    );
    if (!securityColumns.some((column) => column.name === "pin_length")) {
      await db.execAsync(
        "ALTER TABLE app_security ADD COLUMN pin_length INTEGER NOT NULL DEFAULT 6",
      );
    }
  }

  // Bill reminders: JSON slots (days before the due date + time of day).
  if (currentVersion < 16) {
    const billColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(billing_items)",
    );
    if (!billColumns.some((column) => column.name === "reminder")) {
      await db.execAsync("ALTER TABLE billing_items ADD COLUMN reminder TEXT");
    }
  }

  // Optional second address line (unit/floor/building name).
  if (currentVersion < 15) {
    const propertyColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(properties)",
    );
    if (!propertyColumns.some((column) => column.name === "street2")) {
      await db.execAsync(
        "ALTER TABLE properties ADD COLUMN street2 TEXT NOT NULL DEFAULT ''",
      );
    }
  }

  // Metered bills record the day the reading was taken.
  if (currentVersion < 17) {
    const entryColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(monthly_bill_entries)",
    );
    if (!entryColumns.some((column) => column.name === "reading_date")) {
      await db.execAsync(
        "ALTER TABLE monthly_bill_entries ADD COLUMN reading_date TEXT",
      );
    }
  }

  // Rent saved on a property, billed automatically every month.
  if (currentVersion < 18) {
    const propertyColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(properties)",
    );
    if (!propertyColumns.some((column) => column.name === "monthly_rent")) {
      await db.execAsync("ALTER TABLE properties ADD COLUMN monthly_rent REAL");
    }
  }

  // Occupancy history: every tenant assignment keeps its own tenancy and
  // contract rows so moves and renewals never overwrite the past. Re-runs up
  // to v22 so a database stuck on an earlier, incomplete schema still
  // backfills (the inserts skip tenants that already have a tenancy).
  if (currentVersion < 22) {
    await db.execAsync(OCCUPANCY_SCHEMA_SQL);

    // Existing tenants linked from the property form become active tenancies
    // with an open-ended contract, so no current occupant is lost.
    const rows = await db.getAllAsync<{
      id: string;
      tenant_ids: string;
      created_at: string;
      monthly_rent: number | null;
    }>("SELECT id, tenant_ids, created_at, monthly_rent FROM properties");

    for (const row of rows) {
      let tenantIds: string[] = [];
      try {
        const parsed: unknown = JSON.parse(row.tenant_ids || "[]");
        if (Array.isArray(parsed)) {
          tenantIds = parsed.filter(
            (value): value is string => typeof value === "string",
          );
        }
      } catch {
        tenantIds = [];
      }

      for (const tenantId of tenantIds) {
        // Never add a second record for a tenant that already has a tenancy
        // (for example one assigned from Property Summary after the upgrade).
        const existing = await db.getFirstAsync<{ id: string }>(
          "SELECT id FROM tenancies WHERE property_id = ? AND tenant_id = ? LIMIT 1",
          row.id,
          tenantId,
        );
        if (existing) continue;

        const tenancyId = `legacy-tenancy:${row.id}:${tenantId}`;
        const contractId = `legacy-contract:${row.id}:${tenantId}`;
        const moveInDate =
          (row.created_at || "").slice(0, 10) ||
          new Date().toISOString().slice(0, 10);

        const createdAt = row.created_at || new Date().toISOString();

        await db.runAsync(
          `INSERT OR IGNORE INTO tenancies (
            id, property_id, tenant_id, move_in_date, move_out_date, status,
            move_out_reason, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, NULL, 'Active', '', '', ?, ?)`,
          tenancyId,
          row.id,
          tenantId,
          moveInDate,
          createdAt,
          createdAt,
        );

        // Legacy contracts start on the move-in day, so that day is also the
        // monthly due date until the user edits the terms.
        const dueDay = Number(moveInDate.slice(8, 10)) || 1;

        await db.runAsync(
          `INSERT OR IGNORE INTO contracts (
            id, tenancy_id, contract_number, start_date, end_date,
            monthly_rent, security_deposit, advance_payment,
            payment_frequency, payment_due_day, lease_type, terms, status,
            termination_date, termination_reason, created_at, updated_at
          ) VALUES (?, ?, '', ?, NULL, ?, 0, 0, 'Monthly', ?, 'Indefinite', '', 'Active', NULL, '', ?, ?)`,
          contractId,
          tenancyId,
          moveInDate,
          row.monthly_rent ?? 0,
          dueDay,
          createdAt,
          createdAt,
        );
      }
    }

    await db.execAsync(
      "UPDATE contracts SET contract_number = 'C-' || printf('%04d', rowid) WHERE contract_number = ''",
    );
  }

  // Contracts backfilled before the schedule fields existed have no monthly due
  // day; adopt the day of their start date so payments resolve predictably.
  if (currentVersion < 23) {
    await db.execAsync(`
      UPDATE contracts
      SET payment_due_day = CAST(substr(start_date, 9, 2) AS INTEGER)
      WHERE payment_due_day IS NULL
        AND payment_frequency = 'Monthly'
        AND length(start_date) = 10
    `);
  }

  // Cash books no longer offer "auto create monthly", so drop the dead column.
  if (currentVersion < 24) {
    const cashbookColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(cashbooks)",
    );
    if (
      cashbookColumns.some((column) => column.name === "auto_create_monthly")
    ) {
      await db.execAsync(
        "ALTER TABLE cashbooks DROP COLUMN auto_create_monthly",
      );
    }
  }

  // Meter reading and total consumption became one billing type; the stored
  // type is normalized and its entry style kept in `reading_mode`.
  if (currentVersion < 25) {
    for (const table of ["billing_items", "monthly_bill_items"]) {
      await db.execAsync(`
        UPDATE ${table}
        SET reading_mode = CASE billing_type
              WHEN 'Meter reading' THEN 'Meter reading'
              WHEN 'Total consumption' THEN 'Total consumption'
              ELSE reading_mode
            END,
            billing_type = 'Meter / Total consumption'
        WHERE billing_type IN ('Meter reading', 'Total consumption')
      `);
      await db.execAsync(`
        UPDATE ${table}
        SET reading_mode = 'Meter reading'
        WHERE reading_mode IS NULL
          AND billing_type = 'Meter / Total consumption'
      `);
    }
  }

  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
};

const openDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);

  // WAL keeps reads fast and lets reads run while a write is in progress.
  await db.execAsync("PRAGMA journal_mode = WAL;");
  await db.execAsync("PRAGMA foreign_keys = ON;");

  await runMigrations(db);

  // One-time copy of data that used to live in AsyncStorage.
  await importLegacyAsyncStorageData(db);

  return db;
};

/**
 * Returns the shared database connection, opening (and migrating) it on first
 * use. The promise is cached so concurrent callers share one connection.
 */
export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = openDatabase().catch((error) => {
      // Allow a later call to retry if opening failed.
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

/** Warms up the connection early (for example, during app startup). */
export async function initDatabase(): Promise<void> {
  await getDatabase();
}

/** Builds `?, ?, ?` placeholder lists for `IN (...)` clauses. */
export const buildPlaceholders = (count: number): string =>
  Array.from({ length: count }, () => "?").join(", ");
