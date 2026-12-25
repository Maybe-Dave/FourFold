import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

type UserKind =
  | "super_admin"
  | "editor"
  | "attendance_taker"
  | "welfare"
  | "viewer"
  | "unit_leader"
  | "switched_off"
  | "no_login"
  | "visitor";

type Identity = { id: string | null; kind: UserKind };

type Fixture = {
  branchId: string;
  youthUnitId: string;
  womenUnitId: string;
  menUnitId: string;
  viewerId: string;
  editorId: string;
  superAdminId: string;
  takerOneId: string;
  takerTwoId: string;
  welfareId: string;
  leaderId: string;
  disabledId: string;
  noLoginId: string;
  historyLoginId: string;
  youthMemberId: string;
  womenMemberId: string;
  approvedListId: string;
  unapprovedListId: string;
  unapprovedMarkId: string;
  registrationId: string;
  youthFollowUpId: string;
  womenFollowUpId: string;
  youthSuggestionId: string;
  womenSuggestionId: string;
  noteId: string;
  headcountId: string;
  sundayId: string;
  midweekId: string;
  newMidweekId: string;
  activityId: string;
  rosterId: string;
  eventId: string;
  audienceId: string;
};

const totals = new Map<UserKind, { passed: number; failed: number }>();
const failures: string[] = [];
let client: Client;
let fixture: Fixture;

function row<T>(result: { rows: T[] }): T {
  const found = result.rows[0];
  if (!found) throw new Error("Expected a database fixture row.");
  return found;
}

async function createAuthUser(emailPrefix: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO auth.users
       (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
     VALUES ($1, 'authenticated', 'authenticated', $2, '{}'::jsonb, '{}'::jsonb, now(), now())`,
    [id, `${emailPrefix}-${id}@example.com`]
  );
  return id;
}

async function loadFixture(): Promise<Fixture> {
  const branchId = row(
    await client.query<{ id: string }>(
      "SELECT id FROM public.branches WHERE name = 'Main Branch' LIMIT 1"
    )
  ).id;

  const units = await client.query<{ id: string; name: string }>(
    "SELECT id, name FROM public.units WHERE branch_id = $1",
    [branchId]
  );
  const unitId = (name: string) => {
    const found = units.rows.find((unit) => unit.name === name);
    if (!found) throw new Error(`Missing test unit ${name}.`);
    return found.id;
  };

  const loginRows = await client.query<{
    id: string;
    email: string;
    roles: string[];
  }>(
    `SELECT l.id, lower(l.email) AS email,
            ARRAY(SELECT lr.role::text FROM public.login_roles AS lr WHERE lr.login_id = l.id) AS roles
       FROM public.logins AS l
      WHERE lower(l.email) = ANY($1::text[])`,
    [[
      "editor1@example.com",
      "taker1@example.com",
      "taker2@example.com",
      "welfare1@example.com",
      "viewer1@example.com",
      "leader.youth@example.com",
    ]]
  );
  const loginId = (email: string) => {
    const found = loginRows.rows.find((login) => login.email === email);
    if (!found) throw new Error(`Missing seeded test login ${email}.`);
    return found.id;
  };

  const editorId = loginId("editor1@example.com");
  const takerOneId = loginId("taker1@example.com");
  const takerTwoId = loginId("taker2@example.com");
  const welfareId = loginId("welfare1@example.com");
  const viewerId = loginId("viewer1@example.com");
  const leaderId = loginId("leader.youth@example.com");

  const youthMemberId = row(
    await client.query<{ id: string }>(
      "SELECT id FROM public.members WHERE full_name = 'Checkin One' LIMIT 1"
    )
  ).id;
  const womenMemberId = row(
    await client.query<{ id: string }>(
      "SELECT id FROM public.members WHERE full_name = 'Slipping One' LIMIT 1"
    )
  ).id;

  const approvedListId = row(
    await client.query<{ id: string }>(
      `SELECT al.id
         FROM public.attendance_lists AS al
         JOIN public.services AS s ON s.id = al.service_id
        WHERE s.service_date = '2026-12-20'
          AND al.service_group = 'adults'
          AND al.status = 'approved'
        LIMIT 1`
    )
  ).id;

  const sunday = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, name)
       VALUES ($1, 'sunday', '2032-01-04', 'Permission test Sunday')
       RETURNING id`,
      [branchId]
    )
  );
  const midweek = row(
    await client.query<{ id: string }>(
      `SELECT id FROM public.services WHERE kind = 'midweek' ORDER BY service_date LIMIT 1`
    )
  );
  const newMidweek = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.services (branch_id, kind, service_date, name)
       VALUES ($1, 'midweek', '2032-01-06', 'Permission test Midweek')
       RETURNING id`,
      [branchId]
    )
  );

  const unapprovedListId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.attendance_lists (service_id, service_group, taker_id, status)
       VALUES ($1, 'adults', $2, 'submitted')
       RETURNING id`,
      [sunday.id, takerTwoId]
    )
  ).id;
  const unapprovedMarkId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
       VALUES ($1, $2, true, $3)
       RETURNING id`,
      [unapprovedListId, youthMemberId, unitId("Youth")]
    )
  ).id;

  // The seed recomputes suggestions for the 2026-12-20 adults list, so these
  // two members may already have a current suggestion on it. Upsert onto the
  // existing row (unique on list_id, member_id) instead of inserting a new one.
  const suggestionIds = await client.query<{ id: string; member_id: string }>(
    `INSERT INTO public.absence_suggestions
       (list_id, member_id, category, missed_in_a_row, attended_before, sundays_before, is_current)
     VALUES
       ($1, $2, 'urgent', 3, 5, 8, true),
       ($1, $3, 'check_in', 2, 6, 8, true)
     ON CONFLICT (list_id, member_id) DO UPDATE
       SET category = EXCLUDED.category,
           missed_in_a_row = EXCLUDED.missed_in_a_row,
           attended_before = EXCLUDED.attended_before,
           sundays_before = EXCLUDED.sundays_before,
           is_current = true
     RETURNING id, member_id`,
    [approvedListId, youthMemberId, womenMemberId]
  );
  const suggestionId = (memberId: string) => {
    const found = suggestionIds.rows.find((item) => item.member_id === memberId);
    if (!found) throw new Error("Missing absence-suggestion fixture.");
    return found.id;
  };
  const youthSuggestionId = suggestionId(youthMemberId);
  const womenSuggestionId = suggestionId(womenMemberId);

  const youthFollowUpId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.follow_ups (member_id, suggestion_id, taken_by, taken_at)
       VALUES ($1, $2, $3, now())
       RETURNING id`,
      [youthMemberId, youthSuggestionId, welfareId]
    )
  ).id;
  const womenFollowUpId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.follow_ups (member_id, suggestion_id, taken_by, taken_at)
       VALUES ($1, $2, $3, now())
       RETURNING id`,
      [womenMemberId, womenSuggestionId, welfareId]
    )
  ).id;
  const noteId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.follow_up_notes (follow_up_id, author_id, body)
       VALUES ($1, $2, 'Made-up permission test note')
       RETURNING id`,
      [youthFollowUpId, welfareId]
    )
  ).id;

  const registrationId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.registrations
         (branch_id, service_group, full_name, phone, gender, submission_id)
       VALUES ($1, 'adults', 'Permission Test Registration', '+2340000099001', 'female', $2)
       RETURNING id`,
      [branchId, randomUUID()]
    )
  ).id;

  const activityId = row(
    await client.query<{ id: string }>(
      "SELECT id FROM public.activities WHERE branch_id = $1 ORDER BY sort_order LIMIT 1",
      [branchId]
    )
  ).id;
  const rosterId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.roster_entries (service_id, activity_id, login_id, note)
       VALUES ($1, $2, $3, 'Made-up permission test duty')
       RETURNING id`,
      [sunday.id, activityId, viewerId]
    )
  ).id;
  const eventId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.events (branch_id, title, starts_at)
       VALUES ($1, 'Permission test event', '2032-01-04 10:00:00+00')
       RETURNING id`,
      [branchId]
    )
  ).id;
  const audienceId = row(
    await client.query<{ id: string }>(
      `INSERT INTO public.event_audiences (event_id, unit_id)
       VALUES ($1, $2)
       RETURNING id`,
      [eventId, unitId("Youth")]
    )
  ).id;
  await client.query(
    `INSERT INTO public.notifications
       (recipient_login_id, kind, title, body, send_at, dedupe_key)
     VALUES
       ($1, 'event', 'Permission test', 'Made-up test notification', now(), $2),
       ($3, 'event', 'Other test', 'Made-up test notification', now(), $4)`,
    [viewerId, randomUUID(), welfareId, randomUUID()]
  );
  await client.query(
    `INSERT INTO public.push_subscriptions (login_id, endpoint, p256dh, auth)
     VALUES
       ($1, $2, 'test-p256dh', 'test-auth'),
       ($3, $4, 'test-p256dh', 'test-auth')`,
    [
      viewerId,
      `https://example.com/push/${randomUUID()}`,
      welfareId,
      `https://example.com/push/${randomUUID()}`,
    ]
  );
  await client.query(
    `INSERT INTO public.audit_log (table_name, record_id, action, new_values)
     VALUES ('permission_test', $1, 'INSERT', '{"fixture": true}'::jsonb)`,
    [randomUUID()]
  );
  const headcountId = row(
    await client.query<{ id: string }>(
      `SELECT h.id
         FROM public.headcounts AS h
         JOIN public.services AS s ON s.id = h.service_id
        WHERE s.kind = 'midweek'
        ORDER BY s.service_date
        LIMIT 1`
    )
  ).id;

  const disabledId = await createAuthUser("disabled-login");
  await client.query(
    `INSERT INTO public.logins (id, branch_id, full_name, email, active)
     VALUES ($1, $2, 'Disabled Test Login', $3, false)`,
    [disabledId, branchId, `disabled-${disabledId}@example.com`]
  );
  await client.query(
    `INSERT INTO public.login_roles (login_id, role)
     VALUES ($1, 'super_admin')`,
    [disabledId]
  );
  const noLoginId = await createAuthUser("no-login");

  const historyLoginId = await createAuthUser("history-login");
  await client.query(
    `INSERT INTO public.logins (id, branch_id, full_name, email, active)
     VALUES ($1, $2, 'History Test Login', $3, true)`,
    [historyLoginId, branchId, `history-${historyLoginId}@example.com`]
  );
  await client.query(
    `INSERT INTO public.login_roles (login_id, role)
     VALUES ($1, 'viewer')`,
    [historyLoginId]
  );

  const bootstrapAdminId = await createAuthUser("permission-super-admin");
  await client.query(
    `INSERT INTO public.logins (id, branch_id, full_name, email, active)
     VALUES ($1, $2, 'Permission Super Admin', $3, true)`,
    [bootstrapAdminId, branchId, `permission-admin-${bootstrapAdminId}@example.com`]
  );
  await client.query(
    `INSERT INTO public.login_roles (login_id, role)
     VALUES ($1, 'super_admin')`,
    [bootstrapAdminId]
  );
  await client.query(
    `UPDATE public.logins AS l
        SET active = false
      WHERE l.active
        AND l.id <> $1
        AND EXISTS (
          SELECT 1
            FROM public.login_roles AS lr
           WHERE lr.login_id = l.id
             AND lr.role = 'super_admin'
        )`,
    [bootstrapAdminId]
  );

  return {
    branchId,
    youthUnitId: unitId("Youth"),
    womenUnitId: unitId("Women"),
    menUnitId: unitId("Men"),
    viewerId,
    editorId,
    superAdminId: bootstrapAdminId,
    takerOneId,
    takerTwoId,
    welfareId,
    leaderId,
    disabledId,
    noLoginId,
    historyLoginId,
    youthMemberId,
    womenMemberId,
    approvedListId,
    unapprovedListId,
    unapprovedMarkId,
    registrationId,
    youthFollowUpId,
    womenFollowUpId,
    youthSuggestionId,
    womenSuggestionId,
    noteId,
    headcountId,
    sundayId: sunday.id,
    midweekId: midweek.id,
    newMidweekId: newMidweek.id,
    activityId,
    rosterId,
    eventId,
    audienceId,
  };
}

async function asUser(identity: Identity, operation: () => Promise<void>) {
  const dbRole = identity.kind === "visitor" ? "anon" : "authenticated";
  await client.query(`SET LOCAL ROLE ${dbRole}`);
  const claims =
    identity.kind === "visitor"
      ? { role: "anon" }
      : { role: "authenticated", sub: identity.id };
  await client.query(
    `SELECT
       set_config('request.jwt.claim.sub', $1, true),
       set_config('request.jwt.claims', $2, true)`,
    [identity.id ?? "", JSON.stringify(claims)]
  );
  await operation();
}

async function check(
  kind: UserKind,
  label: string,
  operation: () => Promise<void>
) {
  const current = totals.get(kind) ?? { passed: 0, failed: 0 };
  const savepoint = `permission_check_${current.passed + current.failed + 1}_${kind}`;
  await client.query(`SAVEPOINT ${savepoint}`);
  try {
    await operation();
    current.passed++;
  } catch (error) {
    current.failed++;
    failures.push(
      `${kind}: ${label}: ${error instanceof Error ? error.message : String(error)}`
    );
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
    totals.set(kind, current);
  }
}

async function expectCount(sql: string, params: unknown[] = [], minimum = 1) {
  const result = await client.query<{ count: string }>(sql, params);
  expect(Number(row(result).count)).toBeGreaterThanOrEqual(minimum);
}

async function expectZero(sql: string, params: unknown[] = []) {
  const result = await client.query<{ count: string }>(sql, params);
  expect(Number(row(result).count)).toBe(0);
}

async function expectPermissionDenied(operation: () => Promise<unknown>) {
  try {
    const result = await operation();
    if (
      result &&
      typeof result === "object" &&
      "rowCount" in result &&
      typeof result.rowCount === "number"
    ) {
      expect(result.rowCount).toBe(0);
      return;
    }
    throw new Error("The operation was unexpectedly allowed.");
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error.code === "42501" || error.code === "23514")
    ) {
      return;
    }
    throw error;
  }
}

async function expectDatabaseErrorCode(
  expectedCode: string,
  operation: () => Promise<unknown>
) {
  try {
    await operation();
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === expectedCode
    ) {
      return;
    }
    throw error;
  }
  throw new Error(`Expected database error ${expectedCode}.`);
}

async function countFor(identity: Identity, sql: string, params: unknown[] = []) {
  await asUser(identity, () => expectCount(sql, params));
}

async function zeroFor(identity: Identity, sql: string, params: unknown[] = []) {
  await asUser(identity, () => expectZero(sql, params));
}

describe("Stage 4 database permissions", () => {
  beforeAll(async () => {
    client = await connectSeedDb(loadSeedEnv({ requireAdmin: false }));
  });

  afterAll(async () => {
    if (client) await client.end();
  });

  beforeEach(async () => {
    totals.clear();
    failures.length = 0;
    await client.query("BEGIN");
    fixture = await loadFixture();
  });

  afterEach(async () => {
    await client.query("ROLLBACK");
  });

  it("enforces read, write, identity, and super-admin protections", async () => {
    const admin: Identity = { id: fixture.superAdminId, kind: "super_admin" };
    const editor: Identity = { id: fixture.editorId, kind: "editor" };
    const taker: Identity = { id: fixture.takerOneId, kind: "attendance_taker" };
    const welfare: Identity = { id: fixture.welfareId, kind: "welfare" };
    const viewer: Identity = { id: fixture.viewerId, kind: "viewer" };
    const leader: Identity = { id: fixture.leaderId, kind: "unit_leader" };
    const switchedOff: Identity = { id: fixture.disabledId, kind: "switched_off" };
    const noLogin: Identity = { id: fixture.noLoginId, kind: "no_login" };
    const visitor: Identity = { id: null, kind: "visitor" };

    const commonReads: Array<[string, string, unknown[]?]> = [
      ["branches", "SELECT count(*)::text AS count FROM public.branches"],
      ["settings", "SELECT count(*)::text AS count FROM public.settings"],
      ["units", "SELECT count(*)::text AS count FROM public.units"],
      ["departments", "SELECT count(*)::text AS count FROM public.departments"],
      ["members", "SELECT count(*)::text AS count FROM public.members"],
      ["member_departments", "SELECT count(*)::text AS count FROM public.member_departments"],
      ["titles", "SELECT count(*)::text AS count FROM public.titles"],
      ["special_dates", "SELECT count(*)::text AS count FROM public.special_dates"],
      ["services", "SELECT count(*)::text AS count FROM public.services"],
      ["attendance_lists", "SELECT count(*)::text AS count FROM public.attendance_lists"],
      ["headcounts", "SELECT count(*)::text AS count FROM public.headcounts"],
      ["activities", "SELECT count(*)::text AS count FROM public.activities"],
      ["roster_entries", "SELECT count(*)::text AS count FROM public.roster_entries"],
      ["events", "SELECT count(*)::text AS count FROM public.events"],
      ["event_audiences", "SELECT count(*)::text AS count FROM public.event_audiences"],
      ["logins", "SELECT count(id)::text AS count FROM public.logins"],
      ["approved attendance marks", "SELECT count(*)::text AS count FROM public.attendance_marks WHERE list_id = $1", [fixture.approvedListId]],
      ["own login roles", "SELECT count(*)::text AS count FROM public.login_roles WHERE login_id = $1", [fixture.viewerId]],
      ["own notifications", "SELECT count(*)::text AS count FROM public.notifications WHERE recipient_login_id = $1", [fixture.viewerId]],
      ["own push subscriptions", "SELECT count(*)::text AS count FROM public.push_subscriptions WHERE login_id = $1", [fixture.viewerId]],
    ];

    for (const [table, sql, params = []] of commonReads) {
      await check("viewer", `active viewer reads ${table}`, () =>
        countFor(viewer, sql, params)
      );
    }
    await check("unit_leader", "unit leader reads their own unit link", () =>
      countFor(leader, "SELECT count(*)::text AS count FROM public.unit_leaders WHERE login_id = $1", [fixture.leaderId])
    );

    await check("viewer", "member phone and address are readable", async () => {
      await asUser(viewer, () =>
        expectCount(
          "SELECT count(*)::text AS count FROM public.members WHERE phone IS NOT NULL AND address IS NOT NULL"
        )
      );
    });
    await check("viewer", "login emails are not selectable as columns", async () => {
      await asUser(viewer, () =>
        expectPermissionDenied(() =>
          client.query("SELECT email FROM public.logins LIMIT 1")
        )
      );
    });

    await check("super_admin", "checked function exposes login emails", async () => {
      await asUser(admin, async () => {
        const result = await client.query<{ email: string }>(
          "SELECT email FROM public.admin_list_logins() WHERE login_id = $1",
          [fixture.viewerId]
        );
        expect(row(result).email).toBe("viewer1@example.com");
      });
    });
    await check("super_admin", "super admin reads audit history", () =>
      countFor(admin, "SELECT count(*)::text AS count FROM public.audit_log")
    );
    await check("editor", "editor reads registration queue", () =>
      countFor(editor, "SELECT count(*)::text AS count FROM public.registrations WHERE id = $1", [fixture.registrationId])
    );
    await check("editor", "editor reads all login roles", async () => {
      await asUser(editor, () =>
        expectCount(
          "SELECT count(*)::text AS count FROM public.login_roles WHERE login_id <> $1",
          [fixture.editorId]
        )
      );
    });
    await check("editor", "editor cannot read private notes", () =>
      zeroFor(editor, "SELECT count(*)::text AS count FROM public.follow_up_notes WHERE id = $1", [fixture.noteId])
    );
    await check("welfare", "welfare reads all follow-ups", () =>
      countFor(welfare, "SELECT count(*)::text AS count FROM public.follow_ups")
    );
    await check("welfare", "welfare reads all absence suggestions", () =>
      countFor(welfare, "SELECT count(*)::text AS count FROM public.absence_suggestions")
    );
    await check("welfare", "welfare reads private notes", () =>
      countFor(welfare, "SELECT count(*)::text AS count FROM public.follow_up_notes WHERE id = $1", [fixture.noteId])
    );
    await check("unit_leader", "Youth leader sees Youth follow-up", () =>
      countFor(leader, "SELECT count(*)::text AS count FROM public.follow_ups WHERE id = $1", [fixture.youthFollowUpId])
    );
    await check("unit_leader", "Youth leader sees no other-unit follow-up", () =>
      zeroFor(leader, "SELECT count(*)::text AS count FROM public.follow_ups WHERE id = $1", [fixture.womenFollowUpId])
    );
    await check("unit_leader", "Youth leader sees Youth suggestion", () =>
      countFor(leader, "SELECT count(*)::text AS count FROM public.absence_suggestions WHERE id = $1", [fixture.youthSuggestionId])
    );
    await check("unit_leader", "Youth leader sees no other-unit suggestion", () =>
      zeroFor(leader, "SELECT count(*)::text AS count FROM public.absence_suggestions WHERE id = $1", [fixture.womenSuggestionId])
    );
    await check("unit_leader", "welfare unit list contains only assigned units", async () => {
      await asUser(leader, async () => {
        const result = await client.query<{ unit_id: string }>(
          "SELECT unit_id FROM public.welfare_units()"
        );
        expect(result.rows.map(({ unit_id }) => unit_id)).toEqual([
          fixture.youthUnitId,
        ]);
      });
    });
    await check("unit_leader", "unit leader cannot fetch another unit's welfare list", async () => {
      await asUser(leader, () =>
        expectDatabaseErrorCode("42501", () =>
          client.query(
            "SELECT * FROM public.welfare_list_absentees($1, $2)",
            [fixture.approvedListId, fixture.womenUnitId]
          )
        )
      );
    });
    await check("unit_leader", "unit leader cannot read private notes", () =>
      zeroFor(leader, "SELECT count(*)::text AS count FROM public.follow_up_notes WHERE id = $1", [fixture.noteId])
    );
    await check("unit_leader", "unit leader cannot call private-note reader", async () => {
      await asUser(leader, () =>
        expectDatabaseErrorCode("42501", () =>
          client.query(
            "SELECT * FROM public.welfare_member_notes($1)",
            [fixture.youthMemberId]
          )
        )
      );
    });
    await check("unit_leader", "unit leader welfare history contains no note metadata", async () => {
      await asUser(leader, async () => {
        const result = await client.query(
          "SELECT * FROM public.welfare_member_follow_ups($1)",
          [fixture.youthMemberId]
        );
        const columns = result.fields.map(({ name }) => name.toLowerCase());
        expect(columns.some((name) => name.includes("note"))).toBe(false);
        expect(columns).not.toContain("body");
        expect(columns).not.toContain("author_id");
        expect(columns).not.toContain("created_at");
      });
    });
    await check("unit_leader", "unit leader reads only their own unit link", () =>
      countFor(leader, "SELECT count(*)::text AS count FROM public.unit_leaders WHERE login_id = $1", [fixture.leaderId])
    );

    await check("attendance_taker", "taker sees approved marks", () =>
      countFor(taker, "SELECT count(*)::text AS count FROM public.attendance_marks WHERE list_id = $1", [fixture.approvedListId])
    );
    await check("attendance_taker", "assigned taker sees their unapproved marks", async () => {
      await asUser(
        { id: fixture.takerTwoId, kind: "attendance_taker" },
        () =>
          expectCount(
            "SELECT count(*)::text AS count FROM public.attendance_marks WHERE id = $1",
            [fixture.unapprovedMarkId]
          )
      );
    });
    await check("attendance_taker", "taker cannot see another taker's unapproved marks", () =>
      zeroFor(taker, "SELECT count(*)::text AS count FROM public.attendance_marks WHERE id = $1", [fixture.unapprovedMarkId])
    );

    await check("switched_off", "switched-off login sees no members", () =>
      zeroFor(switchedOff, "SELECT count(*)::text AS count FROM public.members")
    );
    await check("switched_off", "switched-off super admin cannot list logins", async () => {
      await asUser(switchedOff, () =>
        expectPermissionDenied(() =>
          client.query("SELECT * FROM public.admin_list_logins()")
        )
      );
    });
    await check("switched_off", "switched-off super admin cannot save a login", async () => {
      await asUser(switchedOff, () =>
        expectPermissionDenied(() =>
          client.query(
            `SELECT public.admin_save_login(
               $1, $2, 'Disabled Test Login', $3, NULL,
               ARRAY['viewer']::public.app_role[], ARRAY[]::uuid[]
             )`,
            [
              fixture.disabledId,
              fixture.branchId,
              `disabled-${fixture.disabledId}@example.com`,
            ]
          )
        )
      );
    });
    await check("switched_off", "switched-off super admin cannot change login status", async () => {
      await asUser(switchedOff, () =>
        expectPermissionDenied(() =>
          client.query(
            "SELECT public.admin_set_login_active($1, true)",
            [fixture.disabledId]
          )
        )
      );
    });
    await check("switched_off", "switched-off super admin cannot update a member", async () => {
      await asUser(switchedOff, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.members SET address = 'Denied update' WHERE id = $1",
            [fixture.youthMemberId]
          )
        )
      );
    });
    await check("switched_off", "switched-off login sees no login rows", () =>
      zeroFor(switchedOff, "SELECT count(*)::text AS count FROM public.logins")
    );
    await check("switched_off", "switched-off login sees no roles", () =>
      zeroFor(switchedOff, "SELECT count(*)::text AS count FROM public.login_roles")
    );
    await check("switched_off", "switched-off login sees no own push subscriptions", () =>
      zeroFor(switchedOff, "SELECT count(*)::text AS count FROM public.push_subscriptions")
    );
    await check("no_login", "signed-in person without a login sees no members", () =>
      zeroFor(noLogin, "SELECT count(*)::text AS count FROM public.members")
    );
    await check("no_login", "signed-in person without a login sees no login rows", () =>
      zeroFor(noLogin, "SELECT count(*)::text AS count FROM public.logins")
    );
    await check("no_login", "signed-in person without a login sees no roles", () =>
      zeroFor(noLogin, "SELECT count(*)::text AS count FROM public.login_roles")
    );
    await check("visitor", "visitor has no table access", async () => {
      await asUser(visitor, () =>
        expectPermissionDenied(() =>
          client.query("SELECT id FROM public.members LIMIT 1")
        )
      );
    });
    await check("visitor", "visitor has no branch table access", async () => {
      await asUser(visitor, () =>
        expectPermissionDenied(() =>
          client.query("SELECT id FROM public.branches LIMIT 1")
        )
      );
    });

    await check("viewer", "viewer cannot change a member", async () => {
      await asUser(viewer, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.members SET address = 'Denied update' WHERE id = $1",
            [fixture.youthMemberId]
          )
        )
      );
    });
    await check("viewer", "viewer cannot give themselves a role", async () => {
      await asUser(viewer, () =>
        expectPermissionDenied(() =>
          client.query(
            "INSERT INTO public.login_roles (login_id, role) VALUES ($1, 'super_admin')",
            [fixture.viewerId]
          )
        )
      );
    });
    await check("editor", "editor cannot change roles directly", async () => {
      await asUser(editor, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.login_roles SET role = 'super_admin' WHERE login_id = $1",
            [fixture.historyLoginId]
          )
        )
      );
    });
    await check("attendance_taker", "taker cannot change members", async () => {
      await asUser(taker, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.members SET address = 'Denied update' WHERE id = $1",
            [fixture.youthMemberId]
          )
        )
      );
    });
    await check("welfare", "welfare cannot change members", async () => {
      await asUser(welfare, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.members SET address = 'Denied update' WHERE id = $1",
            [fixture.youthMemberId]
          )
        )
      );
    });
    await check("unit_leader", "viewer unit leader cannot change members", async () => {
      await asUser(leader, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.members SET address = 'Denied update' WHERE id = $1",
            [fixture.youthMemberId]
          )
        )
      );
    });
    await check("no_login", "no-login person cannot call login management function", async () => {
      await asUser(noLogin, () =>
        expectPermissionDenied(() =>
          client.query(
            "SELECT public.admin_set_login_active($1, false)",
            [fixture.historyLoginId]
          )
        )
      );
    });
    await check("visitor", "visitor cannot call login management function", async () => {
      await asUser(visitor, () =>
        expectPermissionDenied(() =>
          client.query(
            "SELECT public.admin_set_login_active($1, false)",
            [fixture.historyLoginId]
          )
        )
      );
    });
    await check("editor", "editor cannot call login management function", async () => {
      await asUser(editor, () =>
        expectPermissionDenied(() =>
          client.query(
            "SELECT public.admin_set_login_active($1, false)",
            [fixture.historyLoginId]
          )
        )
      );
    });

    await check("editor", "editor can update a member", async () => {
      await asUser(editor, async () => {
        const result = await client.query(
          "UPDATE public.members SET address = 'Editor permitted update' WHERE id = $1",
          [fixture.youthMemberId]
        );
        expect(result.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can add a member department link", async () => {
      await asUser(editor, async () => {
        const result = await client.query(
          "INSERT INTO public.member_departments (member_id, department_id) SELECT $1, id FROM public.departments LIMIT 1",
          [fixture.youthMemberId]
        );
        expect(result.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can remove a member department link", async () => {
      await asUser(editor, async () => {
        const inserted = await client.query<{ id: string }>(
          "INSERT INTO public.member_departments (member_id, department_id) SELECT $1, id FROM public.departments LIMIT 1 RETURNING id",
          [fixture.youthMemberId]
        );
        const result = await client.query(
          "DELETE FROM public.member_departments WHERE id = $1",
          [row(inserted).id]
        );
        expect(result.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can add and change a special date", async () => {
      await asUser(editor, async () => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.special_dates (member_id, kind, label, date)
           VALUES ($1, 'other', 'Permission test', '2032-01-04')
           RETURNING id`,
          [fixture.youthMemberId]
        );
        const updated = await client.query(
          "UPDATE public.special_dates SET label = 'Updated permission test' WHERE id = $1",
          [row(inserted).id]
        );
        expect(updated.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can add and change a title", async () => {
      await asUser(editor, async () => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.titles (member_id, name, starts_on)
           VALUES ($1, 'Permission test title', '2032-01-04')
           RETURNING id`,
          [fixture.youthMemberId]
        );
        const updated = await client.query(
          "UPDATE public.titles SET name = 'Updated permission test title' WHERE id = $1",
          [row(inserted).id]
        );
        expect(updated.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can add and change an activity", async () => {
      await asUser(editor, async () => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.activities (branch_id, name)
           VALUES ($1, $2)
           RETURNING id`,
          [fixture.branchId, `Permission test ${randomUUID()}`]
        );
        const updated = await client.query(
          "UPDATE public.activities SET sort_order = 99 WHERE id = $1",
          [row(inserted).id]
        );
        expect(updated.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can add and change a service", async () => {
      await asUser(editor, async () => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.services (branch_id, kind, service_date, name)
           VALUES ($1, 'other', '2032-01-05', $2)
           RETURNING id`,
          [fixture.branchId, `Permission test ${randomUUID()}`]
        );
        const updated = await client.query(
          "UPDATE public.services SET name = 'Updated permission service' WHERE id = $1",
          [row(inserted).id]
        );
        expect(updated.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can change a roster entry", async () => {
      await asUser(editor, async () => {
        const result = await client.query(
          "UPDATE public.roster_entries SET note = 'Updated duty' WHERE id = $1",
          [fixture.rosterId]
        );
        expect(result.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can add and change an event", async () => {
      await asUser(editor, async () => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.events (branch_id, title, starts_at)
           VALUES ($1, 'Editor test event', '2032-01-05 10:00:00+00')
           RETURNING id`,
          [fixture.branchId]
        );
        const updated = await client.query(
          "UPDATE public.events SET title = 'Updated editor event' WHERE id = $1",
          [row(inserted).id]
        );
        expect(updated.rowCount).toBe(1);
      });
    });
    await check("editor", "editor can add and remove event audiences", async () => {
      await asUser(editor, async () => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO public.event_audiences (event_id, unit_id)
           VALUES ($1, $2)
           RETURNING id`,
          [fixture.eventId, fixture.menUnitId]
        );
        const deleted = await client.query(
          "DELETE FROM public.event_audiences WHERE id = $1",
          [row(inserted).id]
        );
        expect(deleted.rowCount).toBe(1);
      });
    });
    await check("editor", "editor cannot delete a member", async () => {
      await asUser(editor, () =>
        expectPermissionDenied(() =>
          client.query("DELETE FROM public.members WHERE id = $1", [
            fixture.youthMemberId,
          ])
        )
      );
    });

    await check("attendance_taker", "taker cannot directly update headcounts", async () => {
      await asUser(taker, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.headcounts SET count = count + 1 WHERE id = $1",
            [fixture.headcountId]
          )
        )
      );
    });
    await check("attendance_taker", "taker cannot directly insert headcounts", async () => {
      await asUser(taker, () =>
        expectPermissionDenied(() =>
          client.query(
            `INSERT INTO public.headcounts (service_id, service_group, count)
             VALUES ($1, 'children', 4)`,
            [fixture.newMidweekId]
          )
        )
      );
    });
    await check("editor", "editor cannot directly update headcounts", async () => {
      await asUser(editor, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.headcounts SET count = count + 1 WHERE id = $1",
            [fixture.headcountId]
          )
        )
      );
    });
    await check("editor", "editor cannot directly insert headcounts", async () => {
      await asUser(editor, () =>
        expectPermissionDenied(() =>
          client.query(
            `INSERT INTO public.headcounts (service_id, service_group, count)
             VALUES ($1, 'children', 4)`,
            [fixture.newMidweekId]
          )
        )
      );
    });
    await check("super_admin", "super admin cannot directly update headcounts", async () => {
      await asUser(admin, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.headcounts SET count = count + 1 WHERE id = $1",
            [fixture.headcountId]
          )
        )
      );
    });
    await check("super_admin", "super admin cannot directly insert headcounts", async () => {
      await asUser(admin, () =>
        expectPermissionDenied(() =>
          client.query(
            `INSERT INTO public.headcounts (service_id, service_group, count)
             VALUES ($1, 'children', 4)`,
            [fixture.newMidweekId]
          )
        )
      );
    });
    await check("viewer", "viewer cannot add a headcount", async () => {
      await asUser(viewer, () =>
        expectPermissionDenied(() =>
          client.query(
            `INSERT INTO public.headcounts (service_id, service_group, count)
             VALUES ($1, 'adults', 1)`,
            [fixture.newMidweekId]
          )
        )
      );
    });
    await check("super_admin", "super admin can update settings", async () => {
      await asUser(admin, async () => {
        const result = await client.query(
          "UPDATE public.settings SET rest_days = rest_days + 1 WHERE branch_id = $1",
          [fixture.branchId]
        );
        expect(result.rowCount).toBe(1);
      });
    });
    await check("viewer", "viewer cannot update settings", async () => {
      await asUser(viewer, () =>
        expectPermissionDenied(() =>
          client.query(
            "UPDATE public.settings SET rest_days = rest_days + 1 WHERE branch_id = $1",
            [fixture.branchId]
          )
        )
      );
    });

    await check("viewer", "viewer can add their own push subscription", async () => {
      await asUser(viewer, async () => {
        const result = await client.query(
          `INSERT INTO public.push_subscriptions (login_id, endpoint, p256dh, auth)
           VALUES ($1, $2, 'new-p256dh', 'new-auth')`,
          [fixture.viewerId, `https://example.com/push/${randomUUID()}`]
        );
        expect(result.rowCount).toBe(1);
      });
    });
    await check("viewer", "viewer cannot add someone else's push subscription", async () => {
      await asUser(viewer, () =>
        expectPermissionDenied(() =>
          client.query(
            `INSERT INTO public.push_subscriptions (login_id, endpoint, p256dh, auth)
             VALUES ($1, $2, 'new-p256dh', 'new-auth')`,
            [fixture.welfareId, `https://example.com/push/${randomUUID()}`]
          )
        )
      );
    });
    await check("viewer", "viewer can delete their own push subscription", async () => {
      await asUser(viewer, async () => {
        const result = await client.query(
          "DELETE FROM public.push_subscriptions WHERE login_id = $1",
          [fixture.viewerId]
        );
        expect(result.rowCount).toBe(1);
      });
    });

    await check("super_admin", "last active super admin cannot be switched off directly", async () => {
      await expectDatabaseErrorCode("23514", () =>
        client.query(
          "UPDATE public.logins SET active = false WHERE id = $1",
          [fixture.superAdminId]
        )
      );
    });
    await check("super_admin", "last active super admin cannot lose the role directly", async () => {
      await expectDatabaseErrorCode("23514", () =>
        client.query(
          "DELETE FROM public.login_roles WHERE login_id = $1 AND role = 'super_admin'",
          [fixture.superAdminId]
        )
      );
    });

    await check("super_admin", "checked role update records the authenticated actor", async () => {
      await asUser(admin, async () => {
        const saved = await client.query(
          `SELECT public.admin_save_login(
             $1, $2, 'History Test Login', $3, NULL,
             ARRAY['editor']::public.app_role[], ARRAY[]::uuid[]
           )`,
          [
            fixture.historyLoginId,
            fixture.branchId,
            `history-${fixture.historyLoginId}@example.com`,
          ]
        );
        expect(saved.rowCount).toBe(1);
      });
    });
    await check("super_admin", "editor loses member access immediately when switched off", async () => {
      await asUser(admin, async () => {
        await client.query(
          "SELECT public.admin_set_login_active($1, false)",
          [fixture.editorId]
        );
      });
      await zeroFor(
        { id: fixture.editorId, kind: "editor" },
        "SELECT count(*)::text AS count FROM public.members"
      );
    });
    await check("super_admin", "role change history identifies the caller", async () => {
      await asUser(admin, async () => {
        await client.query(
          `SELECT public.admin_save_login(
             $1, $2, 'History Test Login', $3, NULL,
             ARRAY['editor']::public.app_role[], ARRAY[]::uuid[]
           )`,
          [
            fixture.historyLoginId,
            fixture.branchId,
            `history-${fixture.historyLoginId}@example.com`,
          ]
        );
        const audit = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count
             FROM public.audit_log
            WHERE table_name = 'login_roles'
              AND changed_by = $1`,
          [fixture.superAdminId]
        );
        expect(Number(row(audit).count)).toBeGreaterThan(0);
      });
    });

    console.log("Permission checks by user kind:");
    for (const kind of [
      "super_admin",
      "editor",
      "attendance_taker",
      "welfare",
      "viewer",
      "unit_leader",
      "switched_off",
      "no_login",
      "visitor",
    ] as const) {
      const result = totals.get(kind) ?? { passed: 0, failed: 0 };
      console.log(`${kind}: ${result.passed} passed, ${result.failed} failed`);
    }
    if (failures.length > 0) {
      throw new Error(failures.join("\n"));
    }
  }, 180000);
});
