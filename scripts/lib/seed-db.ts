import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { Client } from "pg";
import {
  assertDevDatabaseUser,
  assertDevSeedTarget,
} from "./safety";
import {
  SEED_LOGIN_EMAILS,
  type DepartmentName,
  type SeedDataset,
  type UnitName,
} from "./seed-data";

const CA_CERT_PATH = path.resolve(process.cwd(), "certs/supabase-ca.crt");

const ENV_KEYS = [
  "SUPABASE_DB_HOST",
  "SUPABASE_DB_USER",
  "SUPABASE_DB_PASSWORD",
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

export function readDotEnvLocal(): Partial<Record<EnvKey, string>> {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    return {};
  }

  const values: Partial<Record<EnvKey, string>> = {};
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim() as EnvKey;
    if (!ENV_KEYS.includes(key)) continue;

    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}

export function getEnvValue(
  fileEnv: Partial<Record<EnvKey, string>>,
  key: EnvKey
): string {
  return (process.env[key] ?? fileEnv[key] ?? "").trim();
}

export function loadSeedEnv(options: { requireAdmin: boolean }) {
  const fileEnv = readDotEnvLocal();
  const dbHost = getEnvValue(fileEnv, "SUPABASE_DB_HOST");
  const dbUser = getEnvValue(fileEnv, "SUPABASE_DB_USER");
  const dbPassword = getEnvValue(fileEnv, "SUPABASE_DB_PASSWORD");
  const supabaseUrl = getEnvValue(fileEnv, "NEXT_PUBLIC_SUPABASE_URL");
  const secretKey = getEnvValue(fileEnv, "SUPABASE_SECRET_KEY");

  if (!dbHost) {
    throw new Error("Missing SUPABASE_DB_HOST in .env.local or environment.");
  }
  if (!dbPassword) {
    throw new Error(
      "Missing SUPABASE_DB_PASSWORD in .env.local or environment."
    );
  }

  if (options.requireAdmin) {
    assertDevSeedTarget({ dbUser, supabaseUrl });
    if (!secretKey) {
      throw new Error(
        "Missing SUPABASE_SECRET_KEY in .env.local or environment."
      );
    }
  } else {
    assertDevDatabaseUser(dbUser);
  }

  return { dbHost, dbUser, dbPassword, supabaseUrl, secretKey };
}

export async function connectSeedDb(config: {
  dbHost: string;
  dbUser: string;
  dbPassword: string;
}): Promise<Client> {
  if (!fs.existsSync(CA_CERT_PATH)) {
    throw new Error(
      "Missing Supabase TLS CA certificate at certs/supabase-ca.crt."
    );
  }
  const ca = fs.readFileSync(CA_CERT_PATH, "utf8");

  const client = new Client({
    host: config.dbHost,
    port: 5432,
    database: "postgres",
    user: config.dbUser,
    password: config.dbPassword,
    ssl: {
      ca,
      rejectUnauthorized: true,
    },
  });

  await client.connect();
  return client;
}

/**
 * Ensures the 15 seed auth.users accounts exist using the Supabase Admin API.
 * Uses SUPABASE_SECRET_KEY only on the server because creating confirmed auth users
 * without sending confirmation emails cannot be done with a user/anon key.
 */
export async function ensureSeedAuthUsers(
  client: Client,
  supabaseUrl: string,
  secretKey: string
): Promise<Map<string, string>> {
  // Double-check target safety before calling the Admin API.
  assertDevSeedTarget({ dbUser: client.user, supabaseUrl });

  const existingRes = await client.query<{ id: string; email: string }>(
    `SELECT id, lower(email) AS email
       FROM auth.users
      WHERE lower(email) = ANY($1::text[])`,
    [SEED_LOGIN_EMAILS.map((e) => e.toLowerCase())]
  );

  const idsByEmail = new Map<string, string>();
  for (const row of existingRes.rows) {
    idsByEmail.set(row.email, row.id);
  }

  const missingEmails = SEED_LOGIN_EMAILS.filter(
    (email) => !idsByEmail.has(email.toLowerCase())
  );

  if (missingEmails.length === 0) {
    return idsByEmail;
  }

  const admin = createSupabaseClient(supabaseUrl, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  for (const email of missingEmails) {
    const randomPassword = randomBytes(32).toString("base64url");
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: randomPassword,
      email_confirm: true,
    });

    if (error || !data.user?.id) {
      throw new Error(
        `Failed to create seed auth user ${email}: ${error?.message ?? "No user ID returned"}`
      );
    }

    idsByEmail.set(email.toLowerCase(), data.user.id);
  }

  return idsByEmail;
}

async function batchInsert(
  client: Client,
  tableSql: string,
  columns: string[],
  rows: unknown[][],
  conflictSql: string,
  chunkSize = 500
): Promise<void> {
  if (rows.length === 0) return;

  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const params: unknown[] = [];
    const valueTuples: string[] = [];

    for (const row of chunk) {
      const placeholders: string[] = [];
      for (const value of row) {
        params.push(value);
        placeholders.push(`$${params.length}`);
      }
      valueTuples.push(`(${placeholders.join(", ")})`);
    }

    await client.query(
      `INSERT INTO ${tableSql} (${columns.join(", ")})
       VALUES ${valueTuples.join(", ")}
       ${conflictSql}`,
      params
    );
  }
}

export async function applySeedInCurrentTransaction(
  client: Client,
  dataset: SeedDataset,
  authIdsByEmail: Map<string, string>
): Promise<void> {
  // Snapshot existing audit_log IDs so we remove only rows created by this seeding transaction.
  await client.query(
    `CREATE TEMP TABLE tmp_pre_seed_audit_ids ON COMMIT DROP AS
     SELECT id FROM public.audit_log`
  );

  const branchRes = await client.query<{ id: string }>(
    "SELECT id FROM public.branches WHERE name = 'Main Branch' LIMIT 1"
  );
  const branchId = branchRes.rows[0]?.id;
  if (!branchId) {
    throw new Error(
      "Main Branch row is missing. Apply Stage 2 migrations before seeding."
    );
  }

  const unitsRes = await client.query<{ id: string; name: UnitName }>(
    "SELECT id, name FROM public.units WHERE branch_id = $1",
    [branchId]
  );
  const unitIdByName = new Map<UnitName, string>(
    unitsRes.rows.map((u) => [u.name, u.id])
  );
  const getUnitId = (name: UnitName) => {
    const id = unitIdByName.get(name);
    if (!id) throw new Error(`Unit ${name} not found`);
    return id;
  };

  const deptRes = await client.query<{ id: string; name: DepartmentName }>(
    "SELECT id, name FROM public.departments WHERE branch_id = $1",
    [branchId]
  );
  const deptIdByName = new Map<DepartmentName, string>(
    deptRes.rows.map((d) => [d.name, d.id])
  );
  const getDeptId = (name: DepartmentName) => {
    const id = deptIdByName.get(name);
    if (!id) throw new Error(`Department ${name} not found`);
    return id;
  };

  // 1. Members (300)
  await batchInsert(
    client,
    "public.members",
    [
      "id",
      "branch_id",
      "full_name",
      "phone",
      "phone_owner",
      "gender",
      "birthday",
      "address",
      "email",
      "unit_id",
      "status",
      "inactive_reason",
      "first_visit_on",
      "became_member_on",
    ],
    dataset.members.map((m) => [
      m.id,
      branchId,
      m.fullName,
      m.phone,
      m.phoneOwner,
      m.gender,
      m.birthday,
      m.address,
      m.email,
      getUnitId(m.unitName),
      m.status,
      m.inactiveReason,
      m.firstVisitOn,
      m.becameMemberOn,
    ]),
    "ON CONFLICT (id) DO NOTHING"
  );

  // 2. Test logins (15), roles, and unit_leaders (5)
  const loginRows = dataset.loginSpecs.map((spec) => {
    const authId = authIdsByEmail.get(spec.email.toLowerCase());
    if (!authId) {
      throw new Error(`Auth user ID missing for ${spec.email}`);
    }
    return { ...spec, id: authId };
  });

  await batchInsert(
    client,
    "public.logins",
    ["id", "branch_id", "full_name", "email", "member_id", "active"],
    loginRows.map((l) => [l.id, branchId, l.fullName, l.email, l.memberId, true]),
    "ON CONFLICT (id) DO NOTHING"
  );

  await batchInsert(
    client,
    "public.login_roles",
    ["login_id", "role"],
    loginRows.map((l) => [l.id, l.role]),
    "ON CONFLICT (login_id, role) DO NOTHING"
  );

  await batchInsert(
    client,
    "public.unit_leaders",
    ["login_id", "unit_id"],
    loginRows
      .filter((l) => l.leaderUnitName !== null)
      .map((l) => [l.id, getUnitId(l.leaderUnitName!)]),
    "ON CONFLICT (login_id, unit_id) DO NOTHING"
  );

  // 3. Member departments
  await batchInsert(
    client,
    "public.member_departments",
    ["id", "member_id", "department_id"],
    dataset.memberDepartments.map((md) => [
      md.id,
      md.memberId,
      getDeptId(md.departmentName),
    ]),
    "ON CONFLICT (member_id, department_id) DO NOTHING"
  );

  // 4. Titles (12)
  await batchInsert(
    client,
    "public.titles",
    [
      "id",
      "member_id",
      "name",
      "level",
      "department_id",
      "unit_id",
      "starts_on",
      "ends_on",
    ],
    dataset.titles.map((t) => [
      t.id,
      t.memberId,
      t.name,
      t.level,
      t.departmentName ? getDeptId(t.departmentName) : null,
      t.unitName ? getUnitId(t.unitName) : null,
      t.startsOn,
      t.endsOn,
    ]),
    "ON CONFLICT (id) DO NOTHING"
  );

  // 5. Special dates (40 wedding anniversaries)
  await batchInsert(
    client,
    "public.special_dates",
    ["id", "member_id", "kind", "label", "date"],
    dataset.specialDates.map((sd) => [
      sd.id,
      sd.memberId,
      sd.kind,
      sd.label,
      sd.date,
    ]),
    "ON CONFLICT (id) DO NOTHING"
  );

  // 6. Services (16 Sundays + 4 midweek + 4 Friday = 24)
  await batchInsert(
    client,
    "public.services",
    ["id", "branch_id", "kind", "service_date", "start_time", "name"],
    dataset.services.map((s) => [
      s.id,
      branchId,
      s.kind,
      s.serviceDate,
      s.startTime,
      s.name,
    ]),
    "ON CONFLICT (id) DO NOTHING"
  );

  // 7. Attendance lists (48 approved)
  await batchInsert(
    client,
    "public.attendance_lists",
    [
      "id",
      "service_id",
      "service_group",
      "taker_id",
      "status",
      "assigned_at",
      "confirmed_at",
      "submitted_at",
      "received_at",
      "uploaded_late",
      "last_submission_id",
      "approved_by",
      "approved_at",
    ],
    dataset.attendanceLists.map((al) => [
      al.id,
      al.serviceId,
      al.serviceGroup,
      authIdsByEmail.get(al.takerEmail) ?? null,
      "approved",
      al.assignedAt,
      al.confirmedAt,
      al.submittedAt,
      al.receivedAt,
      false,
      al.lastSubmissionId,
      authIdsByEmail.get(al.approverEmail) ?? null,
      al.approvedAt,
    ]),
    "ON CONFLICT (service_id, service_group) DO NOTHING"
  );

  // 8. Attendance marks (4620)
  await batchInsert(
    client,
    "public.attendance_marks",
    ["id", "list_id", "member_id", "present", "unit_id"],
    dataset.attendanceMarks.map((am) => [
      am.id,
      am.listId,
      am.memberId,
      am.present,
      getUnitId(am.unitName),
    ]),
    "ON CONFLICT (list_id, member_id) DO NOTHING",
    500
  );

  // 9. Headcounts (24)
  await batchInsert(
    client,
    "public.headcounts",
    ["id", "service_id", "service_group", "count", "entered_by"],
    dataset.headcounts.map((hc) => [
      hc.id,
      hc.serviceId,
      hc.serviceGroup,
      hc.count,
      authIdsByEmail.get(hc.enteredByEmail) ?? null,
    ]),
    "ON CONFLICT (service_id, service_group) DO NOTHING"
  );

  // Remove only the audit_log rows created during this seeding transaction.
  await client.query(
    `DELETE FROM public.audit_log
      WHERE id NOT IN (SELECT id FROM tmp_pre_seed_audit_ids)`
  );
}

export async function wipeActivityAndSeedLogins(client: Client): Promise<void> {
  // Preserve branches, settings, units, departments, activities, and non-seed logins.
  await client.query("DELETE FROM public.push_subscriptions");
  await client.query("DELETE FROM public.notifications");
  await client.query("DELETE FROM public.event_audiences");
  await client.query("DELETE FROM public.events");
  await client.query("DELETE FROM public.roster_entries");
  await client.query("DELETE FROM public.follow_up_notes");
  await client.query("DELETE FROM public.follow_ups");
  await client.query("DELETE FROM public.absence_suggestions");
  await client.query("DELETE FROM public.headcounts");
  await client.query("DELETE FROM public.attendance_marks");
  await client.query("DELETE FROM public.attendance_lists");
  await client.query("DELETE FROM public.registrations");
  await client.query("DELETE FROM public.special_dates");
  await client.query("DELETE FROM public.titles");
  await client.query("DELETE FROM public.member_departments");

  const seedEmailsLower = SEED_LOGIN_EMAILS.map((e) => e.toLowerCase());

  await client.query(
    `DELETE FROM public.unit_leaders
      WHERE login_id IN (
        SELECT id FROM public.logins WHERE lower(email) = ANY($1::text[])
      )`,
    [seedEmailsLower]
  );

  await client.query(
    `DELETE FROM public.login_roles
      WHERE login_id IN (
        SELECT id FROM public.logins WHERE lower(email) = ANY($1::text[])
      )`,
    [seedEmailsLower]
  );

  // Detach any non-seed login from members before clearing members so non-seed logins stay intact.
  await client.query(
    `UPDATE public.logins
        SET member_id = NULL
      WHERE lower(email) <> ALL($1::text[])
        AND member_id IS NOT NULL`,
    [seedEmailsLower]
  );

  await client.query(
    `DELETE FROM public.logins
      WHERE lower(email) = ANY($1::text[])`,
    [seedEmailsLower]
  );

  await client.query("DELETE FROM public.services");
  await client.query("DELETE FROM public.members");
  await client.query("DELETE FROM public.audit_log");
}
