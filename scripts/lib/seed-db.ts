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
  "TEST_LOGIN_PASSWORD",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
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
  const testLoginPassword = getEnvValue(fileEnv, "TEST_LOGIN_PASSWORD");
  const publishableKey = getEnvValue(
    fileEnv,
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
  );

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

  return {
    dbHost,
    dbUser,
    dbPassword,
    supabaseUrl,
    secretKey,
    testLoginPassword,
    publishableKey,
  };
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

  await withSeedSuperAdmin(client, async () => {
    for (const login of loginRows) {
      const unitIds = login.leaderUnitName
        ? [getUnitId(login.leaderUnitName)]
        : [];
      await client.query(
        `SELECT public.admin_save_login(
           $1, $2, $3, $4, $5, $6::public.app_role[], $7::uuid[]
         )`,
        [
          login.id,
          branchId,
          login.fullName,
          login.email,
          login.memberId,
          [login.role],
          unitIds,
        ]
      );
    }
  });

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

  for (const list of dataset.attendanceLists.filter(
    (attendanceList) => attendanceList.serviceDate === "2026-12-20"
  )) {
    await client.query(
      `SELECT private.recompute_absence_suggestions(
         $1::uuid,
         pg_catalog.clock_timestamp()
       )`,
      [list.id]
    );
  }
}

export async function restoreSeededMembers(
  client: Client,
  dataset: SeedDataset
): Promise<void> {
  const branchRes = await client.query<{ id: string }>(
    "SELECT id FROM public.branches WHERE name = 'Main Branch' LIMIT 1"
  );
  const branchId = branchRes.rows[0]?.id;
  if (!branchId) {
    throw new Error("Main Branch row is missing; seeded members cannot be restored.");
  }

  const unitsRes = await client.query<{ id: string; name: UnitName }>(
    "SELECT id, name FROM public.units WHERE branch_id = $1",
    [branchId]
  );
  const unitIdByName = new Map(unitsRes.rows.map((unit) => [unit.name, unit.id]));
  const rows = dataset.members.map((member) => {
    const unitId = unitIdByName.get(member.unitName);
    if (!unitId) {
      throw new Error(`Unit ${member.unitName} not found; seeded members cannot be restored.`);
    }
    return [
      member.id,
      branchId,
      member.fullName,
      member.phone,
      member.phoneOwner,
      member.gender,
      member.birthday,
      member.address,
      member.email,
      unitId,
      member.status,
      member.inactiveReason,
      member.firstVisitOn,
      member.becameMemberOn,
    ];
  });
  const casts = [
    "uuid",
    "uuid",
    "text",
    "text",
    "public.phone_owner_type",
    "public.gender_type",
    "date",
    "text",
    "text",
    "uuid",
    "public.member_status",
    "public.inactive_reason_type",
    "date",
    "date",
  ];
  let parameterIndex = 0;
  const values = rows.map((row) => {
    const placeholders = row.map((_, index) => {
      parameterIndex++;
      return `$${parameterIndex}::${casts[index]}`;
    });
    return `(${placeholders.join(", ")})`;
  });
  const flatValues = rows.flat();

  await client.query(
    `UPDATE public.members AS member
        SET branch_id = seed.branch_id,
            full_name = seed.full_name,
            phone = seed.phone,
            phone_owner = seed.phone_owner,
            gender = seed.gender,
            birthday = seed.birthday,
            address = seed.address,
            email = seed.email,
            unit_id = seed.unit_id,
            status = seed.status,
            inactive_reason = seed.inactive_reason,
            first_visit_on = seed.first_visit_on,
            became_member_on = seed.became_member_on
       FROM (VALUES ${values.join(", ")}) AS seed (
         id, branch_id, full_name, phone, phone_owner, gender, birthday,
         address, email, unit_id, status, inactive_reason, first_visit_on,
         became_member_on
       )
      WHERE member.id = seed.id`,
    flatValues
  );
}

export async function wipeActivityAndSeedLogins(client: Client): Promise<void> {
  // Preserve people, login rows, and append-only audit history.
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

  await client.query("DELETE FROM public.services");
}

async function withSeedSuperAdmin(
  client: Client,
  operation: () => Promise<void>
): Promise<void> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT l.id
       FROM public.logins AS l
       JOIN public.login_roles AS lr ON lr.login_id = l.id
      WHERE l.active
        AND lr.role = 'super_admin'
      ORDER BY l.id
      LIMIT 1`
  );
  const superAdminId = rows[0]?.id;
  if (!superAdminId) {
    throw new Error(
      "No active super admin is available to run the checked seed login updates."
    );
  }

  await client.query("SET LOCAL ROLE authenticated");
  await client.query(
    `SELECT
       set_config('request.jwt.claim.sub', $1, true),
       set_config('request.jwt.claims', $2, true)`,
    [superAdminId, JSON.stringify({ sub: superAdminId, role: "authenticated" })]
  );
  try {
    await operation();
  } finally {
    await client.query("RESET ROLE");
  }
}
