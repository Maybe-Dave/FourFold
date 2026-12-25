import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const DEV_PROJECT_REF = "mmbvpefzofofcarjsuwe";
const CA_CERT_PATH = path.resolve(process.cwd(), "certs/supabase-ca.crt");

const EXPECTED_TABLES = [
  "branches",
  "settings",
  "units",
  "departments",
  "members",
  "member_departments",
  "titles",
  "special_dates",
  "registrations",
  "logins",
  "login_roles",
  "unit_leaders",
  "audit_log",
  "services",
  "attendance_lists",
  "attendance_marks",
  "headcounts",
  "absence_suggestions",
  "follow_ups",
  "follow_up_notes",
  "activities",
  "roster_entries",
  "events",
  "event_audiences",
  "notifications",
  "push_subscriptions",
] as const;

type TablePrivileges = {
  can_select: boolean;
  can_insert: boolean;
  can_update: boolean;
  can_delete: boolean;
};

const NO_TABLE_PRIVILEGES: TablePrivileges = {
  can_select: false,
  can_insert: false,
  can_update: false,
  can_delete: false,
};

const AUTHENTICATED_TABLE_PRIVILEGES = {
  branches: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  settings: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  units: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  departments: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  members: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  member_departments: { can_select: true, can_insert: true, can_update: false, can_delete: true },
  titles: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  special_dates: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  registrations: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  logins: { can_select: false, can_insert: false, can_update: false, can_delete: false },
  login_roles: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  unit_leaders: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  audit_log: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  services: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  attendance_lists: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  attendance_marks: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  headcounts: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  absence_suggestions: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  follow_ups: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  follow_up_notes: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  activities: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  roster_entries: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  events: { can_select: true, can_insert: true, can_update: true, can_delete: false },
  event_audiences: { can_select: true, can_insert: true, can_update: false, can_delete: true },
  notifications: { can_select: true, can_insert: false, can_update: false, can_delete: false },
  push_subscriptions: { can_select: true, can_insert: true, can_update: true, can_delete: true },
} satisfies Record<(typeof EXPECTED_TABLES)[number], TablePrivileges>;

type DbConfig = {
  host: string;
  user: string;
  password: string;
};

function readDotEnvLocal(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    return {};
  }

  const values: Record<string, string> = {};
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    if (
      key !== "SUPABASE_DB_HOST" &&
      key !== "SUPABASE_DB_USER" &&
      key !== "SUPABASE_DB_PASSWORD"
    ) {
      continue;
    }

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

function loadDbConfig(): DbConfig {
  const fileEnv = readDotEnvLocal();
  const host = (process.env.SUPABASE_DB_HOST ?? fileEnv.SUPABASE_DB_HOST ?? "").trim();
  const user = (process.env.SUPABASE_DB_USER ?? fileEnv.SUPABASE_DB_USER ?? "").trim();
  const password = (
    process.env.SUPABASE_DB_PASSWORD ??
    fileEnv.SUPABASE_DB_PASSWORD ??
    ""
  ).trim();

  if (!host) {
    throw new Error("Missing SUPABASE_DB_HOST in .env.local or environment.");
  }
  if (!user) {
    throw new Error("Missing SUPABASE_DB_USER in .env.local or environment.");
  }
  if (!password) {
    throw new Error("Missing SUPABASE_DB_PASSWORD in .env.local or environment.");
  }
  if (!user.includes(DEV_PROJECT_REF)) {
    throw new Error(
      `Refusing to run DB tests: SUPABASE_DB_USER must target development project ref ${DEV_PROJECT_REF}.`
    );
  }

  return { host, user, password };
}

function loadCaCert(): string {
  if (!fs.existsSync(CA_CERT_PATH)) {
    throw new Error(
      "Missing Supabase TLS CA certificate at certs/supabase-ca.crt. Save it there before running npm run test:db."
    );
  }
  return fs.readFileSync(CA_CERT_PATH, "utf8");
}

async function expectSavepointError(
  client: Client,
  name: string,
  fn: () => Promise<unknown>,
  expectedPattern: RegExp
) {
  await client.query(`SAVEPOINT ${name}`);
  try {
    await expect(fn()).rejects.toThrow(expectedPattern);
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    await client.query(`RELEASE SAVEPOINT ${name}`);
  }
}

async function getSeedContext(client: Client) {
  const branchRes = await client.query<{ id: string }>(
    "SELECT id FROM public.branches WHERE name = 'Main Branch' LIMIT 1"
  );
  const branchId = branchRes.rows[0]?.id;
  if (!branchId) {
    throw new Error("Main Branch seed row not found.");
  }

  const unitsRes = await client.query<{
    id: string;
    name: string;
    service_group: string;
    required_gender: string | null;
  }>("SELECT id, name, service_group, required_gender FROM public.units WHERE branch_id = $1", [
    branchId,
  ]);

  const unitsByName = new Map(unitsRes.rows.map((u) => [u.name, u]));
  const getUnitId = (name: string) => {
    const unit = unitsByName.get(name);
    if (!unit) {
      throw new Error(`Unit ${name} not found in seed data.`);
    }
    return unit.id;
  };

  return {
    branchId,
    childrenUnitId: getUnitId("Children"),
    teenUnitId: getUnitId("Teenagers"),
    youthUnitId: getUnitId("Youth"),
    menUnitId: getUnitId("Men"),
    womenUnitId: getUnitId("Women"),
  };
}

async function createTempLogin(client: Client, branchId: string, label: string): Promise<string> {
  const idRes = await client.query<{ id: string }>("SELECT gen_random_uuid() AS id");
  const userId = idRes.rows[0].id;
  const email = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${userId.slice(0, 8)}@example.com`;

  await client.query(
    `INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
     VALUES ($1, 'authenticated', 'authenticated', $2, '{}'::jsonb, '{}'::jsonb, now(), now())`,
    [userId, email]
  );

  await client.query(
    `INSERT INTO public.logins (id, branch_id, full_name, email, active)
     VALUES ($1, $2, $3, $4, true)`,
    [userId, branchId, `Test ${label}`, email]
  );

  return userId;
}

describe("FourFold Stage 2 database schema", () => {
  let client: Client;

  beforeAll(async () => {
    const config = loadDbConfig();
    const ca = loadCaCert();

    client = new Client({
      host: config.host,
      port: 5432,
      database: "postgres",
      user: config.user,
      password: config.password,
      ssl: {
        ca,
        rejectUnauthorized: true,
      },
    });

    await client.connect();
  });

  afterAll(async () => {
    if (client) {
      await client.end();
    }
  });

  beforeEach(async () => {
    await client.query("BEGIN");
  });

  afterEach(async () => {
    await client.query("ROLLBACK");
  });

  it("a) has exactly 26 public tables and all 26 have row level security enabled", async () => {
    const res = await client.query<{ tablename: string; rowsecurity: boolean }>(
      `SELECT c.relname AS tablename, c.relrowsecurity AS rowsecurity
         FROM pg_class AS c
         JOIN pg_namespace AS n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p')
        ORDER BY c.relname`
    );

    const foundNames = res.rows.map((r) => r.tablename).sort();
    expect(foundNames).toHaveLength(26);
    expect(foundNames).toEqual([...EXPECTED_TABLES].sort());

    const withoutRls = res.rows.filter((r) => !r.rowsecurity).map((r) => r.tablename);
    expect(withoutRls).toEqual([]);
  });

  it("b) seeds 1 branch, 1 settings row, 5 units, 5 departments, and 4 activities", async () => {
    const branches = await client.query<{ name: string }>("SELECT name FROM public.branches");
    expect(branches.rows.map((r) => r.name)).toEqual(["Main Branch"]);

    const settings = await client.query<{ timezone: string; regular_window: number }>(
      "SELECT timezone, regular_window FROM public.settings"
    );
    expect(settings.rows).toHaveLength(1);
    expect(settings.rows[0].timezone).toBe("Africa/Lagos");
    expect(settings.rows[0].regular_window).toBe(8);

    const units = await client.query<{
      name: string;
      service_group: string;
      required_gender: string | null;
    }>("SELECT name, service_group, required_gender FROM public.units ORDER BY name");
    expect(units.rows).toHaveLength(5);
    expect(units.rows).toEqual([
      { name: "Children", service_group: "children", required_gender: null },
      { name: "Men", service_group: "adults", required_gender: "male" },
      { name: "Teenagers", service_group: "teens", required_gender: null },
      { name: "Women", service_group: "adults", required_gender: "female" },
      { name: "Youth", service_group: "adults", required_gender: null },
    ]);

    const departments = await client.query<{ name: string }>(
      "SELECT name FROM public.departments ORDER BY name"
    );
    expect(departments.rows.map((r) => r.name)).toEqual([
      "Choir",
      "Prayer",
      "Security",
      "Ushering",
      "Welfare",
    ]);

    const activities = await client.query<{ name: string; sort_order: number }>(
      "SELECT name, sort_order FROM public.activities ORDER BY sort_order"
    );
    expect(activities.rows).toEqual([
      { name: "Opening prayer", sort_order: 1 },
      { name: "Bible reading", sort_order: 2 },
      { name: "Praise and worship", sort_order: 3 },
      { name: "Announcements", sort_order: 4 },
    ]);
  });

  it("c) refuses all 8 invalid entries for the expected reasons", async () => {
    const ctx = await getSeedContext(client);

    // Prepare a valid Sunday service, adults list, and teenager member for later assertions.
    // Use 2030 dates so tests never collide with Stage 3 dummy data.
    const sundayRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'sunday', '2030-12-22', '08:00', 'Sunday Service')
       RETURNING id`,
      [ctx.branchId]
    );
    const sundayId = sundayRes.rows[0].id;

    const midweekRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'midweek', '2030-12-25', '18:00', 'Midweek Service')
       RETURNING id`,
      [ctx.branchId]
    );
    const midweekId = midweekRes.rows[0].id;

    const adultsListRes = await client.query<{ id: string }>(
      `INSERT INTO public.attendance_lists (service_id, service_group)
       VALUES ($1, 'adults')
       RETURNING id`,
      [sundayId]
    );
    const adultsListId = adultsListRes.rows[0].id;

    const adultRes = await client.query<{ id: string }>(
      `INSERT INTO public.members (branch_id, full_name, phone, gender, unit_id)
       VALUES ($1, 'Sample Adult', '+2348012345678', 'male', $2)
       RETURNING id`,
      [ctx.branchId, ctx.menUnitId]
    );
    const adultId = adultRes.rows[0].id;

    const teenRes = await client.query<{ id: string }>(
      `INSERT INTO public.members (branch_id, full_name, phone, gender, unit_id)
       VALUES ($1, 'Sample Teen', '+2348012345679', 'female', $2)
       RETURNING id`,
      [ctx.branchId, ctx.teenUnitId]
    );
    const teenId = teenRes.rows[0].id;

    await client.query(
      `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
       VALUES ($1, $2, true, $3)`,
      [adultsListId, adultId, ctx.menUnitId]
    );

    // 1. A man in the Women unit
    await expectSavepointError(
      client,
      "sp_bad_gender_unit",
      () =>
        client.query(
          `INSERT INTO public.members (branch_id, full_name, phone, gender, unit_id)
           VALUES ($1, 'Wrong Unit Member', '+2348012345680', 'male', $2)`,
          [ctx.branchId, ctx.womenUnitId]
        ),
      /not allowed in unit Women \(requires female\)/
    );

    // 2. A member with no phone
    await expectSavepointError(
      client,
      "sp_missing_phone",
      () =>
        client.query(
          `INSERT INTO public.members (branch_id, full_name, phone, gender, unit_id)
           VALUES ($1, 'No Phone Member', NULL, 'female', $2)`,
          [ctx.branchId, ctx.womenUnitId]
        ),
      /null value in column "phone"/
    );

    // 3. Two lists for the same service and group
    await expectSavepointError(
      client,
      "sp_dup_list",
      () =>
        client.query(
          `INSERT INTO public.attendance_lists (service_id, service_group)
           VALUES ($1, 'adults')`,
          [sundayId]
        ),
      /attendance_lists_unique_service_group/
    );

    // 4. The same person marked twice on one list
    await expectSavepointError(
      client,
      "sp_dup_mark",
      () =>
        client.query(
          `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
           VALUES ($1, $2, false, $3)`,
          [adultsListId, adultId, ctx.menUnitId]
        ),
      /attendance_marks_unique_list_member/
    );

    // 5. A teenager marked on the adults list
    await expectSavepointError(
      client,
      "sp_teen_on_adults",
      () =>
        client.query(
          `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
           VALUES ($1, $2, true, $3)`,
          [adultsListId, teenId, ctx.teenUnitId]
        ),
      /Unit group teens does not match attendance list group adults/
    );

    // 6. A title that ends before it starts
    await expectSavepointError(
      client,
      "sp_bad_title_dates",
      () =>
        client.query(
          `INSERT INTO public.titles (member_id, name, level, unit_id, starts_on, ends_on)
           VALUES ($1, 'Coordinator', 'leader', $2, '2026-06-01', '2026-05-01')`,
          [adultId, ctx.menUnitId]
        ),
      /titles_ends_on_after_starts_on/
    );

    // 7. A Sunday service dated on a Wednesday (2030-12-25 is a Wednesday)
    await expectSavepointError(
      client,
      "sp_sunday_on_wednesday",
      () =>
        client.query(
          `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
           VALUES ($1, 'sunday', '2030-12-25', '08:00', 'Invalid Sunday')`,
          [ctx.branchId]
        ),
      /services_sunday_must_be_sunday/
    );

    // 8. A negative headcount
    await expectSavepointError(
      client,
      "sp_negative_headcount",
      () =>
        client.query(
          `INSERT INTO public.headcounts (service_id, service_group, count)
           VALUES ($1, 'adults', -1)`,
          [midweekId]
        ),
      /headcounts_count_check/
    );
  });

  it("d) accepts valid versions of all 8 scenarios", async () => {
    const ctx = await getSeedContext(client);

    // 1. Woman in Women unit
    const womanRes = await client.query<{ id: string }>(
      `INSERT INTO public.members (branch_id, full_name, phone, gender, unit_id)
       VALUES ($1, 'Sample Woman', '+2348011111111', 'female', $2)
       RETURNING id`,
      [ctx.branchId, ctx.womenUnitId]
    );
    const womanId = womanRes.rows[0].id;

    // 2. Member with valid international phone (shared phone allowed)
    const teenRes = await client.query<{ id: string }>(
      `INSERT INTO public.members (branch_id, full_name, phone, phone_owner, gender, unit_id)
       VALUES ($1, 'Sample Teen Valid', '+2348011111111', 'parent', 'female', $2)
       RETURNING id`,
      [ctx.branchId, ctx.teenUnitId]
    );
    const teenId = teenRes.rows[0].id;

    // 7. Sunday service on a real Sunday (2030-12-22)
    const sundayRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'sunday', '2030-12-22', '08:00', 'Valid Sunday')
       RETURNING id`,
      [ctx.branchId]
    );
    const sundayId = sundayRes.rows[0].id;

    // 3. Separate lists for adults and teens on the same Sunday
    const adultsListRes = await client.query<{ id: string }>(
      `INSERT INTO public.attendance_lists (service_id, service_group)
       VALUES ($1, 'adults')
       RETURNING id`,
      [sundayId]
    );
    const teensListRes = await client.query<{ id: string }>(
      `INSERT INTO public.attendance_lists (service_id, service_group)
       VALUES ($1, 'teens')
       RETURNING id`,
      [sundayId]
    );

    // 4 & 5. Woman marked once on adults list; teenager marked once on teens list
    await client.query(
      `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
       VALUES ($1, $2, true, $3), ($4, $5, true, $6)`,
      [adultsListRes.rows[0].id, womanId, ctx.womenUnitId, teensListRes.rows[0].id, teenId, ctx.teenUnitId]
    );

    // 6. Title with valid start and end dates
    const titleRes = await client.query<{ id: string }>(
      `INSERT INTO public.titles (member_id, name, level, unit_id, starts_on, ends_on)
       VALUES ($1, 'Secretary', 'assistant', $2, '2026-01-01', '2026-12-31')
       RETURNING id`,
      [womanId, ctx.womenUnitId]
    );
    expect(titleRes.rows[0].id).toBeTruthy();

    // 8. Non-negative headcount on a midweek service
    const midweekRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'midweek', '2030-12-25', '18:00', 'Valid Midweek')
       RETURNING id`,
      [ctx.branchId]
    );
    const headcountRes = await client.query<{ count: number }>(
      `INSERT INTO public.headcounts (service_id, service_group, count)
       VALUES ($1, 'adults', 0)
       RETURNING count`,
      [midweekRes.rows[0].id]
    );
    expect(headcountRes.rows[0].count).toBe(0);
  });

  it("allows updating an old attendance mark after a teenager moves to Youth", async () => {
    const ctx = await getSeedContext(client);

    const sundayRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'sunday', '2030-12-22', '08:00', 'Transition Sunday')
       RETURNING id`,
      [ctx.branchId]
    );
    const teensListRes = await client.query<{ id: string }>(
      `INSERT INTO public.attendance_lists (service_id, service_group)
       VALUES ($1, 'teens')
       RETURNING id`,
      [sundayRes.rows[0].id]
    );
    const teenRes = await client.query<{ id: string }>(
      `INSERT INTO public.members (branch_id, full_name, phone, gender, unit_id)
       VALUES ($1, 'Moving Teen', '+2348022222222', 'male', $2)
       RETURNING id`,
      [ctx.branchId, ctx.teenUnitId]
    );
    const markRes = await client.query<{ id: string }>(
      `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
       VALUES ($1, $2, true, $3)
       RETURNING id`,
      [teensListRes.rows[0].id, teenRes.rows[0].id, ctx.teenUnitId]
    );

    // Move the teenager to Youth (adults group)
    await client.query("UPDATE public.members SET unit_id = $1 WHERE id = $2", [
      ctx.youthUnitId,
      teenRes.rows[0].id,
    ]);

    // Editor must still be able to correct the historical teens mark.
    const updatedRes = await client.query<{ present: boolean; unit_id: string }>(
      `UPDATE public.attendance_marks
          SET present = false
        WHERE id = $1
       RETURNING present, unit_id`,
      [markRes.rows[0].id]
    );
    expect(updatedRes.rows[0].present).toBe(false);
    expect(updatedRes.rows[0].unit_id).toBe(ctx.teenUnitId);
  });

  it("refuses changing a service kind after attendance lists or headcounts exist", async () => {
    const ctx = await getSeedContext(client);

    const sundayRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'sunday', '2030-12-22', '08:00', 'Locked Sunday')
       RETURNING id`,
      [ctx.branchId]
    );
    await client.query(
      `INSERT INTO public.attendance_lists (service_id, service_group)
       VALUES ($1, 'adults')`,
      [sundayRes.rows[0].id]
    );

    await expectSavepointError(
      client,
      "sp_change_sunday_kind",
      () =>
        client.query("UPDATE public.services SET kind = 'other' WHERE id = $1", [
          sundayRes.rows[0].id,
        ]),
      /Cannot change kind of service .* because attendance lists already exist/
    );

    const midweekRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'midweek', '2030-12-25', '18:00', 'Locked Midweek')
       RETURNING id`,
      [ctx.branchId]
    );
    await client.query(
      `INSERT INTO public.headcounts (service_id, service_group, count)
       VALUES ($1, 'adults', 12)`,
      [midweekRes.rows[0].id]
    );

    await expectSavepointError(
      client,
      "sp_change_midweek_kind",
      () =>
        client.query("UPDATE public.services SET kind = 'friday' WHERE id = $1", [
          midweekRes.rows[0].id,
        ]),
      /Cannot change kind of service .* because headcounts already exist/
    );
  });

  it("refuses changing a service date after attendance lists or headcounts exist", async () => {
    const ctx = await getSeedContext(client);
    const serviceRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, name)
       VALUES ($1, 'sunday', '2030-12-22', 'Locked service date')
       RETURNING id`,
      [ctx.branchId]
    );
    const serviceId = serviceRes.rows[0].id;
    await client.query(
      `INSERT INTO public.attendance_lists (service_id, service_group)
       VALUES ($1, 'adults')`,
      [serviceId]
    );

    await expectSavepointError(
      client,
      "sp_service_date_locked",
      () =>
        client.query(
          "UPDATE public.services SET service_date = '2030-12-29' WHERE id = $1",
          [serviceId]
        ),
      /Cannot change a service date after attendance is recorded/
    );
  });

  it("enforces pending registration uniqueness (including branch and empty birthdays) and roster duty uniqueness without note", async () => {
    const ctx = await getSeedContext(client);

    await client.query(
      `INSERT INTO public.registrations
         (branch_id, service_group, full_name, phone, gender, birthday, submission_id)
       VALUES ($1, 'adults', 'Ada   Okafor', '+2348033333333', 'female', NULL, 'sub-1')`,
      [ctx.branchId]
    );

    await expectSavepointError(
      client,
      "sp_dup_pending_reg",
      () =>
        client.query(
          `INSERT INTO public.registrations
             (branch_id, service_group, full_name, phone, gender, birthday, submission_id)
           VALUES ($1, 'adults', 'ada okafor', '+2348033333333', 'female', NULL, 'sub-2')`,
          [ctx.branchId]
        ),
      /registrations_unique_pending_person_idx/
    );

    const otherBranchRes = await client.query<{ id: string }>(
      "INSERT INTO public.branches (name, active) VALUES ('Second Branch', true) RETURNING id"
    );
    await client.query(
      `INSERT INTO public.registrations
         (branch_id, service_group, full_name, phone, gender, birthday, submission_id)
       VALUES ($1, 'adults', 'ada okafor', '+2348033333333', 'female', NULL, 'sub-3')`,
      [otherBranchRes.rows[0].id]
    );

    const loginId = await createTempLogin(client, ctx.branchId, "Roster Tester");
    const serviceRes = await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, start_time, name)
       VALUES ($1, 'sunday', '2030-12-22', '08:00', 'Roster Sunday')
       RETURNING id`,
      [ctx.branchId]
    );
    const activityRes = await client.query<{ id: string }>(
      "SELECT id FROM public.activities WHERE branch_id = $1 ORDER BY sort_order LIMIT 1",
      [ctx.branchId]
    );

    await client.query(
      `INSERT INTO public.roster_entries (service_id, activity_id, login_id, note)
       VALUES ($1, $2, $3, 'First note')`,
      [serviceRes.rows[0].id, activityRes.rows[0].id, loginId]
    );

    await expectSavepointError(
      client,
      "sp_dup_roster_diff_note",
      () =>
        client.query(
          `INSERT INTO public.roster_entries (service_id, activity_id, login_id, note)
           VALUES ($1, $2, $3, 'Different note')`,
          [serviceRes.rows[0].id, activityRes.rows[0].id, loginId]
        ),
      /roster_entries_unique_duty/
    );
  });

  it("e) records exactly 1 audit_log row with only old and new address on member address update (and skips no-op updates)", async () => {
    const ctx = await getSeedContext(client);

    const memberRes = await client.query<{ id: string }>(
      `INSERT INTO public.members (branch_id, full_name, phone, gender, address, unit_id)
       VALUES ($1, 'Audit Test Member', '+2348044444444', 'male', '12 Old Street, Lagos', $2)
       RETURNING id`,
      [ctx.branchId, ctx.youthUnitId]
    );
    const memberId = memberRes.rows[0].id;

    await client.query("UPDATE public.members SET address = $1 WHERE id = $2", [
      "34 New Avenue, Lagos",
      memberId,
    ]);

    // No-op update must not create an audit row.
    await client.query("UPDATE public.members SET address = $1 WHERE id = $2", [
      "34 New Avenue, Lagos",
      memberId,
    ]);

    const logs = await client.query<{
      action: string;
      old_values: Record<string, unknown>;
      new_values: Record<string, unknown>;
    }>(
      `SELECT action, old_values, new_values
         FROM public.audit_log
        WHERE table_name = 'members'
          AND record_id = $1
          AND action = 'UPDATE'`,
      [memberId]
    );

    expect(logs.rows).toHaveLength(1);
    expect(logs.rows[0].old_values).toEqual({ address: "12 Old Street, Lagos" });
    expect(logs.rows[0].new_values).toEqual({ address: "34 New Avenue, Lagos" });
  });

  it("f) never stores follow_up_notes text in audit_log across insert, update, and delete", async () => {
    const ctx = await getSeedContext(client);
    const loginId = await createTempLogin(client, ctx.branchId, "Welfare Tester");

    const memberRes = await client.query<{ id: string }>(
      `INSERT INTO public.members (branch_id, full_name, phone, gender, unit_id)
       VALUES ($1, 'Private Note Member', '+2348055555555', 'female', $2)
       RETURNING id`,
      [ctx.branchId, ctx.youthUnitId]
    );
    const followUpRes = await client.query<{ id: string }>(
      `INSERT INTO public.follow_ups (member_id, taken_by, taken_at)
       VALUES ($1, $2, now())
       RETURNING id`,
      [memberRes.rows[0].id, loginId]
    );

    const secretInsertText = "CONFIDENTIAL_NOTE_TEXT_INSERT_991";
    const secretUpdateText = "CONFIDENTIAL_NOTE_TEXT_UPDATE_992";

    const noteRes = await client.query<{ id: string }>(
      `INSERT INTO public.follow_up_notes (follow_up_id, author_id, body)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [followUpRes.rows[0].id, loginId, secretInsertText]
    );

    await client.query("UPDATE public.follow_up_notes SET body = $1 WHERE id = $2", [
      secretUpdateText,
      noteRes.rows[0].id,
    ]);

    await client.query("DELETE FROM public.follow_up_notes WHERE id = $1", [
      noteRes.rows[0].id,
    ]);

    const logs = await client.query<{
      action: string;
      old_values: Record<string, unknown> | null;
      new_values: Record<string, unknown> | null;
    }>(
      `SELECT action, old_values, new_values
         FROM public.audit_log
        WHERE table_name = 'follow_up_notes'
          AND record_id = $1
        ORDER BY changed_at`,
      [noteRes.rows[0].id]
    );

    expect(logs.rows).toHaveLength(3);
    const serialized = JSON.stringify(logs.rows);
    expect(serialized).not.toContain(secretInsertText);
    expect(serialized).not.toContain(secretUpdateText);
  });

  it("g) checks exact anon and authenticated table grants and preserves restricted service_role access", async () => {
    for (const table of EXPECTED_TABLES) {
      const anonPrivileges = await client.query<TablePrivileges>(
        `SELECT
           has_table_privilege('anon', $1, 'SELECT') AS can_select,
           has_table_privilege('anon', $1, 'INSERT') AS can_insert,
           has_table_privilege('anon', $1, 'UPDATE') AS can_update,
           has_table_privilege('anon', $1, 'DELETE') AS can_delete`,
        [`public.${table}`]
      );
      expect(anonPrivileges.rows[0], `anon on ${table}`).toEqual(
        NO_TABLE_PRIVILEGES
      );

      const authenticatedPrivileges = await client.query<TablePrivileges>(
        `SELECT
           has_table_privilege('authenticated', $1, 'SELECT') AS can_select,
           has_table_privilege('authenticated', $1, 'INSERT') AS can_insert,
           has_table_privilege('authenticated', $1, 'UPDATE') AS can_update,
           has_table_privilege('authenticated', $1, 'DELETE') AS can_delete`,
        [`public.${table}`]
      );
      expect(
        authenticatedPrivileges.rows[0],
        `authenticated on ${table}`
      ).toEqual(AUTHENTICATED_TABLE_PRIVILEGES[table]);
    }

    // Verify with real role switches as well.
    await expectSavepointError(
      client,
      "sp_anon_select",
      async () => {
        await client.query("SET LOCAL ROLE anon");
        await client.query("SELECT 1 FROM public.members LIMIT 1");
      },
      /permission denied for table members/
    );

    const noLoginId = (
      await client.query<{ id: string }>(
        "SELECT gen_random_uuid()::text AS id"
      )
    ).rows[0].id;
    await client.query(
      `INSERT INTO auth.users
         (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
       VALUES ($1, 'authenticated', 'authenticated', $2, '{}'::jsonb, '{}'::jsonb, now(), now())`,
      [noLoginId, `no-login-${noLoginId}@example.com`]
    );
    await client.query("SET LOCAL ROLE authenticated");
    await client.query(
      `SELECT
         set_config('request.jwt.claim.sub', $1, true),
         set_config('request.jwt.claims', $2, true)`,
      [noLoginId, JSON.stringify({ sub: noLoginId, role: "authenticated" })]
    );
    const noLoginMembers = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.members"
    );
    expect(noLoginMembers.rows[0].count).toBe(0);
    await client.query("RESET ROLE");

    const servicePrivs = await client.query<{
      registrations_select: boolean;
      registrations_insert: boolean;
      notifications_select: boolean;
      notifications_insert: boolean;
      members_delete: boolean;
      audit_update: boolean;
      audit_delete: boolean;
    }>(
      `SELECT
         has_table_privilege('service_role', 'public.registrations', 'SELECT') AS registrations_select,
         has_table_privilege('service_role', 'public.registrations', 'INSERT') AS registrations_insert,
         has_table_privilege('service_role', 'public.notifications', 'SELECT') AS notifications_select,
         has_table_privilege('service_role', 'public.notifications', 'INSERT') AS notifications_insert,
         has_table_privilege('service_role', 'public.members', 'DELETE') AS members_delete,
         has_table_privilege('service_role', 'public.audit_log', 'UPDATE') AS audit_update,
         has_table_privilege('service_role', 'public.audit_log', 'DELETE') AS audit_delete`
    );
    expect(servicePrivs.rows[0]).toEqual({
      registrations_select: true,
      registrations_insert: true,
      notifications_select: true,
      notifications_insert: true,
      members_delete: false,
      audit_update: false,
      audit_delete: false,
    });

    const loginColumnPrivs = await client.query<{
      id_select: boolean;
      full_name_select: boolean;
      member_id_select: boolean;
      active_select: boolean;
      email_select: boolean;
      branch_id_select: boolean;
      created_at_select: boolean;
      updated_at_select: boolean;
    }>(
      `SELECT
         has_column_privilege('authenticated', 'public.logins', 'id', 'SELECT') AS id_select,
         has_column_privilege('authenticated', 'public.logins', 'full_name', 'SELECT') AS full_name_select,
         has_column_privilege('authenticated', 'public.logins', 'member_id', 'SELECT') AS member_id_select,
         has_column_privilege('authenticated', 'public.logins', 'active', 'SELECT') AS active_select,
         has_column_privilege('authenticated', 'public.logins', 'email', 'SELECT') AS email_select,
         has_column_privilege('authenticated', 'public.logins', 'branch_id', 'SELECT') AS branch_id_select,
         has_column_privilege('authenticated', 'public.logins', 'created_at', 'SELECT') AS created_at_select,
         has_column_privilege('authenticated', 'public.logins', 'updated_at', 'SELECT') AS updated_at_select`
    );
    expect(loginColumnPrivs.rows[0]).toEqual({
      id_select: true,
      full_name_select: true,
      member_id_select: true,
      active_select: true,
      email_select: false,
      branch_id_select: false,
      created_at_select: false,
      updated_at_select: false,
    });

    const context = await getSeedContext(client);
    const recipient = await client.query<{ id: string }>(
      "SELECT id FROM public.logins WHERE lower(email) = 'viewer1@example.com' LIMIT 1"
    );
    const submissionId = `service-role-${randomUUID()}`;
    const phone = "+2340000099002";
    const dedupeKey = `service-role-${randomUUID()}`;

    await client.query("SET LOCAL ROLE service_role");
    await client.query(
      `INSERT INTO public.registrations
         (branch_id, service_group, full_name, phone, gender, submission_id)
       VALUES ($1, 'adults', 'Service Role Test Registration', $2, 'female', $3)`,
      [context.branchId, phone, submissionId]
    );
    await client.query(
      `INSERT INTO public.notifications
         (recipient_login_id, kind, title, body, send_at, dedupe_key)
       VALUES ($1, 'event', 'Service Role Test', 'Made-up notification', now(), $2)`,
      [recipient.rows[0].id, dedupeKey]
    );
    const serviceReads = await client.query<{ registrations: number; notifications: number }>(
      `SELECT
         (SELECT count(*)::int FROM public.registrations WHERE submission_id = $1) AS registrations,
         (SELECT count(*)::int FROM public.notifications WHERE dedupe_key = $2) AS notifications`,
      [submissionId, dedupeKey]
    );
    expect(serviceReads.rows[0]).toEqual({ registrations: 1, notifications: 1 });

    const member = await client.query<{ id: string }>(
      "SELECT id FROM public.members LIMIT 1"
    );
    await expectSavepointError(
      client,
      "sp_service_role_delete_members",
      () => client.query("DELETE FROM public.members WHERE id = $1", [member.rows[0].id]),
      /permission denied for table members/
    );
    await expectSavepointError(
      client,
      "sp_service_role_update_audit",
      () => client.query("UPDATE public.audit_log SET action = action WHERE false"),
      /permission denied for table audit_log/
    );
    await expectSavepointError(
      client,
      "sp_service_role_delete_audit",
      () => client.query("DELETE FROM public.audit_log WHERE false"),
      /permission denied for table audit_log/
    );
    await client.query("RESET ROLE");
  });
});
