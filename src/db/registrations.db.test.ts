import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  buildSeedDataset,
  deterministicUuid,
} from "../../scripts/lib/seed-data";
import { lagosToday } from "../lib/dates";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

type DbRole = "authenticated" | "anon" | "service_role";
type LoginRole =
  | "super_admin"
  | "editor"
  | "attendance_taker"
  | "welfare"
  | "viewer";

let client: Client;
let env: ReturnType<typeof loadSeedEnv>;
let branchId: string;
let units: Map<string, { id: string; service_group: string; required_gender: string | null }>;
let departments: Map<string, string>;
let editorId: string;

const fake = {
  name: `Stage5 Test ${randomUUID()}`,
  phone: "+2340000099012",
};

async function createLogin(
  role: LoginRole,
  active = true,
  label = "stage5"
): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO auth.users
       (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
     VALUES ($1, 'authenticated', 'authenticated', $2, '{}'::jsonb, '{}'::jsonb, now(), now())`,
    [id, `${label}-${id}@example.com`]
  );
  await client.query(
    `INSERT INTO public.logins (id, branch_id, full_name, email, active)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, branchId, `Made Up ${label}`, `${label}-${id}@example.com`, active]
  );
  await client.query(
    "INSERT INTO public.login_roles (login_id, role) VALUES ($1, $2::public.app_role)",
    [id, role]
  );
  return id;
}

async function actAs<T>(
  dbRole: DbRole,
  identityId: string | null,
  operation: () => Promise<T>
): Promise<T> {
  await client.query("SAVEPOINT identity_scope");
  try {
    await client.query(`SET LOCAL ROLE ${dbRole}`);
    const claims = identityId
      ? { role: dbRole, sub: identityId }
      : { role: dbRole };
    await client.query(
      `SELECT
         set_config('request.jwt.claim.sub', $1, true),
         set_config('request.jwt.claim.role', $2, true),
         set_config('request.jwt.claims', $3, true)`,
      [identityId ?? "", dbRole, JSON.stringify(claims)]
    );
    const result = await operation();
    await client.query("RESET ROLE");
    await client.query("RELEASE SAVEPOINT identity_scope");
    return result;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT identity_scope");
    await client.query("RELEASE SAVEPOINT identity_scope");
    throw error;
  }
}

async function submit(
  submissionId: string,
  fullName: string,
  phone: string,
  serviceGroup: "adults" | "teens" | "children" = "adults",
  gender: "male" | "female" = "female",
  birthday: string | null = null
) {
  return actAs("service_role", null, () =>
    client.query(
      `SELECT public.submit_registration(
         $1::uuid, $2::public.service_group, $3, $4,
         $5::public.gender_type, $6::date, NULL, NULL
       )`,
      [submissionId, serviceGroup, fullName, phone, gender, birthday]
    )
  );
}

async function makeMember(
  fullName: string,
  phone: string,
  unitName = "Youth",
  gender: "male" | "female" = "female",
  status: "first_timer" | "member" | "inactive" = "member"
): Promise<string> {
  const unit = units.get(unitName);
  if (!unit) throw new Error(`Missing test unit ${unitName}.`);
  const result = await client.query<{ id: string }>(
    `INSERT INTO public.members
       (branch_id, full_name, phone, gender, unit_id, status, inactive_reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      branchId,
      fullName,
      phone,
      gender,
      unit.id,
      status,
      status === "inactive" ? "moved_away" : null,
    ]
  );
  return result.rows[0].id;
}

async function expectCode(code: string, operation: () => Promise<unknown>) {
  await expect(operation()).rejects.toMatchObject({ code });
}

async function assertNoRegistrationExecute(identityId: string | null, role: DbRole) {
  await expectCode("42501", () =>
    actAs(role, identityId, () =>
      client.query(
        `SELECT public.submit_registration(
           $1::uuid, 'adults', 'Stage5 No Access', '+2340000099013',
           'female', NULL, NULL, NULL
         )`,
        [randomUUID()]
      )
    )
  );
}

describe("Stage 5 registration and member database functions", () => {
  beforeAll(async () => {
    env = loadSeedEnv({ requireAdmin: false });
    client = await connectSeedDb(env);
  });

  afterAll(async () => {
    if (client) await client.end();
  });

  beforeEach(async () => {
    await client.query("BEGIN");
    const branch = await client.query<{ id: string }>(
      "SELECT id FROM public.branches WHERE name = 'Main Branch' LIMIT 1"
    );
    branchId = branch.rows[0].id;
    const unitRows = await client.query<{
      id: string;
      name: string;
      service_group: string;
      required_gender: string | null;
    }>(
      "SELECT id, name, service_group, required_gender FROM public.units WHERE branch_id = $1",
      [branchId]
    );
    units = new Map(
      unitRows.rows.map(({ id, name, service_group, required_gender }) => [
        name,
        { id, service_group, required_gender },
      ])
    );
    const departmentRows = await client.query<{ id: string; name: string }>(
      "SELECT id, name FROM public.departments WHERE branch_id = $1",
      [branchId]
    );
    departments = new Map(departmentRows.rows.map(({ id, name }) => [name, id]));
    editorId = await createLogin("editor", true, "editor");
  });

  afterEach(async () => {
    await client.query("ROLLBACK");
  });

  it("deduplicates retries before applying the rate cap", async () => {
    const submissionId = randomUUID();
    const fullName = `${fake.name} Retry`;
    const phone = fake.phone;
    await submit(submissionId, fullName, phone);
    await submit(submissionId, `${fullName} changed`, "+2340000099014");
    await submit(randomUUID(), fullName, phone);

    await client.query(
      `INSERT INTO public.registrations
         (branch_id, service_group, full_name, phone, gender, submission_id)
       SELECT $1, 'adults',
              'Stage5 Rate Fixture ' || g::text,
              '+23400000' || lpad(g::text, 6, '0'),
              'female',
              gen_random_uuid()::text
         FROM generate_series(1, 100) AS g`,
      [branchId]
    );
    await submit(submissionId, fullName, phone);
    await submit(randomUUID(), fullName, phone);
    await expectCode("P0001", () =>
      submit(randomUUID(), `${fake.name} New Arrival`, "+2340000099015")
    );

    const count = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.registrations WHERE submission_id = $1",
      [submissionId]
    );
    expect(count.rows[0].count).toBe(1);

  }, 180000);

  it("allows same-name pending registrations with different phones", async () => {
    const fullName = `${fake.name} Different Phone`;
    await submit(randomUUID(), fullName, "+2340000099040");
    await submit(randomUUID(), fullName, "+2340000099041");

    const count = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.registrations
        WHERE status = 'pending'
          AND full_name = $1`,
      [fullName]
    );
    expect(count.rows[0].count).toBe(2);
  }, 180000);

  it("does not deduplicate same-name registrations from different service groups", async () => {
    const fullName = `${fake.name} Different Group`;
    const phone = "+2340000099044";
    await submit(randomUUID(), fullName, phone, "adults");
    await submit(randomUUID(), fullName, phone, "teens");

    const count = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.registrations
        WHERE status = 'pending'
          AND full_name = $1`,
      [fullName]
    );
    expect(count.rows[0].count).toBe(2);
  }, 180000);

  it("keeps same-name, same-phone registrations with conflicting birthdays", async () => {
    const fullName = `${fake.name} Different Birthday`;
    const phone = "+2340000099042";
    await submit(randomUUID(), fullName, phone, "adults", "female", "1990-01-02");
    await submit(randomUUID(), fullName, phone, "adults", "female", "1990-01-03");

    const count = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.registrations
        WHERE status = 'pending'
          AND full_name = $1`,
      [fullName]
    );
    expect(count.rows[0].count).toBe(2);
  }, 180000);

  it("deduplicates the same person when only one submission has a birthday", async () => {
    const fullName = `${fake.name} Missing Birthday`;
    const phone = "+2340000099043";
    await submit(randomUUID(), fullName, phone);
    await submit(randomUUID(), fullName, phone, "adults", "female", "1990-01-02");

    const count = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.registrations
        WHERE status = 'pending'
          AND full_name = $1`,
      [fullName]
    );
    expect(count.rows[0].count).toBe(1);
  }, 180000);

  it("refuses future birthdays and future first-visit dates", async () => {
    const [year, month, day] = lagosToday().split("-").map(Number);
    const tomorrow = new Date(Date.UTC(year, month - 1, day + 1))
      .toISOString()
      .slice(0, 10);
    await expectCode("22008", () =>
      submit(
        randomUUID(),
        `${fake.name} Future Birthday`,
        "+2340000099045",
        "adults",
        "female",
        tomorrow
      )
    );

    for (const [label, birthday, firstVisitOn] of [
      ["Future Visit", null, tomorrow],
      ["Future Confirm Birthday", tomorrow, null],
    ] as const) {
      const submissionId = randomUUID();
      const fullName = `${fake.name} ${label}`;
      const phone = label === "Future Visit"
        ? "+2340000099046"
        : "+2340000099047";
      await submit(submissionId, fullName, phone);
      const registration = await client.query<{ id: string }>(
        "SELECT id FROM public.registrations WHERE submission_id = $1",
        [submissionId]
      );
      await expectCode("22008", () =>
        actAs("authenticated", editorId, () =>
          client.query(
            `SELECT public.admin_confirm_registration_new(
               $1, $2, $3, 'self', 'female',
               $4::date, NULL, NULL, $5, $6::date
             )`,
            [
              registration.rows[0].id,
              fullName,
              phone,
              birthday,
              units.get("Youth")!.id,
              firstVisitOn,
            ]
          )
        )
      );
    }
  }, 180000);

  it("serializes concurrent copies without holding the main test lock", async () => {
    const concurrentIds = [randomUUID(), randomUUID()];
    const concurrentName = `${fake.name} Concurrent`;
    const connections = await Promise.all([
      connectSeedDb(env),
      connectSeedDb(env),
    ]);
    try {
      await Promise.all(
        connections.map(async (connection, index) => {
          await connection.query("BEGIN");
          await connection.query("SET LOCAL lock_timeout = '5s'");
          await connection.query("SET LOCAL ROLE service_role");
          await connection.query(
            `SELECT
               set_config('request.jwt.claim.role', 'service_role', true),
               set_config('request.jwt.claims', '{"role":"service_role"}', true)`
          );
          await connection.query(
            `SELECT public.submit_registration(
               $1::uuid, 'adults', $2, $3, 'female', NULL, NULL, NULL
             )`,
            [concurrentIds[index], concurrentName, "+2340000099016"]
          );
          await connection.query("COMMIT");
        })
      );
      const concurrentCount = await client.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM public.registrations WHERE submission_id = ANY($1::text[])",
        [concurrentIds]
      );
      expect(concurrentCount.rows[0].count).toBe(1);
    } finally {
      const rollbackResults = await Promise.allSettled(
        connections.map(async (connection) => {
          await connection.query("ROLLBACK");
        })
      );
      const cleanup = await connectSeedDb(env);
      try {
        await cleanup.query(
          "DELETE FROM public.registrations WHERE submission_id = ANY($1::text[])",
          [concurrentIds]
        );
      } finally {
        await cleanup.end();
        await Promise.allSettled(connections.map((connection) => connection.end()));
      }
      const failedRollback = rollbackResults.find(
        (result): result is PromiseRejectedResult => result.status === "rejected"
      );
      if (failedRollback) throw failedRollback.reason;
    }
  }, 180000);

  it("allows two different people who share one phone and only a surname", async () => {
    const sharedPhone = "+2340000099020";
    await submit(randomUUID(), "Ada Okoro", sharedPhone);
    await submit(randomUUID(), "Bola Okoro", sharedPhone);

    const count = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.registrations
        WHERE status = 'pending'
          AND phone = $1`,
      [sharedPhone]
    );
    expect(count.rows[0].count).toBe(2);
  }, 180000);

  it("stores an initial match hint and recomputes all candidates for editors", async () => {
    const memberId = await makeMember(
      `${fake.name} Nneka Ada Okoro`,
      "+2340000099021"
    );
    const submissionId = randomUUID();
    const registrationName = `Okoro ${fake.name} Nneka Ada`;
    await submit(submissionId, registrationName, "+2340000099022");

    const registration = await client.query<{
      id: string;
      possible_match_member_id: string | null;
    }>(
      "SELECT id, possible_match_member_id FROM public.registrations WHERE submission_id = $1",
      [submissionId]
    );
    expect(registration.rows[0].possible_match_member_id).toBe(memberId);

    const secondMatchId = await makeMember(
      registrationName,
      "+2340000099023"
    );
    const queue = await actAs("authenticated", editorId, () =>
      client.query<{ likely_matches: Array<{ id: string }> }>(
        "SELECT likely_matches FROM public.admin_registration_queue() WHERE id = $1",
        [registration.rows[0].id]
      )
    );
    expect(queue.rows[0].likely_matches.map(({ id }) => id)).toEqual(
      expect.arrayContaining([memberId, secondMatchId])
    );

    await makeMember("Amaka Okoro", "+2340000099024");
    const siblingSubmission = randomUUID();
    await submit(siblingSubmission, "Chika Okoro", "+2340000099024");
    const siblingRegistration = await client.query<{
      possible_match_member_id: string | null;
      id: string;
    }>(
      "SELECT id, possible_match_member_id FROM public.registrations WHERE submission_id = $1",
      [siblingSubmission]
    );
    expect(siblingRegistration.rows[0].possible_match_member_id).toBeNull();
    const siblingQueue = await actAs("authenticated", editorId, () =>
      client.query<{ likely_matches: unknown[] }>(
        "SELECT likely_matches FROM public.admin_registration_queue() WHERE id = $1",
        [siblingRegistration.rows[0].id]
      )
    );
    expect(siblingQueue.rows[0].likely_matches).toEqual([]);
  }, 180000);

  it("confirms one new person with no departments and records the editor", async () => {
    const submissionId = randomUUID();
    const fullName = `${fake.name} Confirmed`;
    await submit(submissionId, fullName, "+2340000099025");
    const registration = await client.query<{ id: string }>(
      "SELECT id FROM public.registrations WHERE submission_id = $1",
      [submissionId]
    );

    const result = await actAs("authenticated", editorId, () =>
      client.query<{ member_id: string }>(
        `SELECT public.admin_confirm_registration_new(
           $1, $2, '+2340000099025', 'self', 'female',
           NULL, NULL, NULL, $3, NULL
         ) AS member_id`,
        [registration.rows[0].id, fullName, units.get("Youth")!.id]
      )
    );
    const memberId = result.rows[0].member_id;
    const after = await client.query<{
      member_count: number;
      department_count: number;
      status: string;
      possible_match_member_id: string | null;
      reviewed_by: string;
    }>(
      `SELECT
         (SELECT count(*)::int FROM public.members WHERE id = $1) AS member_count,
         (SELECT count(*)::int FROM public.member_departments WHERE member_id = $1) AS department_count,
         r.status::text,
         r.possible_match_member_id,
         r.reviewed_by
       FROM public.registrations AS r
       WHERE r.id = $2`,
      [memberId, registration.rows[0].id]
    );
    expect(after.rows[0]).toMatchObject({
      member_count: 1,
      department_count: 0,
      status: "confirmed",
      possible_match_member_id: null,
      reviewed_by: editorId,
    });
    await expectCode("P0002", () =>
      actAs("authenticated", editorId, () =>
        client.query(
          `SELECT public.admin_confirm_registration_new(
             $1, $2, '+2340000099025', 'self', 'female',
             NULL, NULL, NULL, $3, NULL
           )`,
          [registration.rows[0].id, fullName, units.get("Youth")!.id]
        )
      )
    );

    const audit = await client.query<{ changed_by: string | null; new_values: object }>(
      "SELECT changed_by, new_values FROM public.audit_log WHERE table_name = 'members' AND record_id = $1 ORDER BY changed_at DESC LIMIT 1",
      [memberId]
    );
    expect(audit.rows[0].changed_by).toBe(editorId);
    expect(JSON.stringify(audit.rows[0].new_values)).toContain(fullName);
  }, 180000);

  it("links any selected existing member without changing it and rejects without creating one", async () => {
    const inactiveMemberId = await makeMember(
      `${fake.name} Existing`,
      "+2340000099026",
      "Youth",
      "female",
      "inactive"
    );
    const submissionId = randomUUID();
    const newName = `${fake.name} Existing Link`;
    await submit(submissionId, newName, "+2340000099027");
    const registration = await client.query<{ id: string }>(
      "SELECT id FROM public.registrations WHERE submission_id = $1",
      [submissionId]
    );
    await actAs("authenticated", editorId, () =>
      client.query(
        "SELECT public.admin_confirm_registration_existing($1, $2)",
        [registration.rows[0].id, inactiveMemberId]
      )
    );

    const linked = await client.query<{
      status: string;
      possible_match_member_id: string | null;
      created_member_id: string | null;
      member_status: string;
      member_name: string;
    }>(
      `SELECT r.status::text, r.possible_match_member_id, r.created_member_id,
              m.status::text AS member_status, m.full_name AS member_name
         FROM public.registrations AS r
         JOIN public.members AS m ON m.id = r.possible_match_member_id
        WHERE r.id = $1`,
      [registration.rows[0].id]
    );
    expect(linked.rows[0]).toMatchObject({
      status: "confirmed",
      possible_match_member_id: inactiveMemberId,
      created_member_id: null,
      member_status: "inactive",
      member_name: `${fake.name} Existing`,
    });
    const createdCount = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.members WHERE full_name = $1",
      [newName]
    );
    expect(createdCount.rows[0].count).toBe(0);

    const rejectedSubmission = randomUUID();
    const rejectedName = `${fake.name} Rejected`;
    await submit(rejectedSubmission, rejectedName, "+2340000099028");
    const rejected = await client.query<{ id: string }>(
      "SELECT id FROM public.registrations WHERE submission_id = $1",
      [rejectedSubmission]
    );
    await actAs("authenticated", editorId, () =>
      client.query("SELECT public.admin_reject_registration($1)", [
        rejected.rows[0].id,
      ])
    );
    const rejectedMemberCount = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.members WHERE full_name = $1",
      [rejectedName]
    );
    expect(rejectedMemberCount.rows[0].count).toBe(0);
  }, 180000);

  it("refuses a unit with the wrong gender or age group", async () => {
    const wrongGenderSubmission = randomUUID();
    const wrongGenderName = `${fake.name} Wrong Gender`;
    await submit(wrongGenderSubmission, wrongGenderName, "+2340000099029");
    const wrongGenderRegistration = await client.query<{ id: string }>(
      "SELECT id FROM public.registrations WHERE submission_id = $1",
      [wrongGenderSubmission]
    );
    await expectCode("23514", () =>
      actAs("authenticated", editorId, () =>
        client.query(
          `SELECT public.admin_confirm_registration_new(
             $1, $2, '+2340000099029', 'self', 'female',
             NULL, NULL, NULL, $3, NULL
           )`,
          [wrongGenderRegistration.rows[0].id, wrongGenderName, units.get("Men")!.id]
        )
      )
    );

    const wrongGroupSubmission = randomUUID();
    const wrongGroupName = `${fake.name} Wrong Group`;
    await submit(wrongGroupSubmission, wrongGroupName, "+2340000099030", "teens");
    const wrongGroupRegistration = await client.query<{ id: string }>(
      "SELECT id FROM public.registrations WHERE submission_id = $1",
      [wrongGroupSubmission]
    );
    await expectCode("23514", () =>
      actAs("authenticated", editorId, () =>
        client.query(
          `SELECT public.admin_confirm_registration_new(
             $1, $2, '+2340000099030', 'parent', 'female',
             NULL, NULL, NULL, $3, NULL
           )`,
          [wrongGroupRegistration.rows[0].id, wrongGroupName, units.get("Youth")!.id]
        )
      )
    );
  }, 180000);

  it("denies queue actions and submit access to non-editors, inactive logins, and visitors", async () => {
    const takerId = await createLogin("attendance_taker", true, "taker");
    const welfareId = await createLogin("welfare", true, "welfare");
    const viewerId = await createLogin("viewer", true, "viewer");
    const leaderId = await createLogin("viewer", true, "leader");
    const disabledEditorId = await createLogin("editor", false, "disabled-editor");
    await client.query(
      "INSERT INTO public.unit_leaders (login_id, unit_id) VALUES ($1, $2)",
      [leaderId, units.get("Youth")!.id]
    );
    const registrationId = randomUUID();
    await submit(registrationId, `${fake.name} Denied Actions`, "+2340000099031");
    const registration = await client.query<{ id: string }>(
      "SELECT id FROM public.registrations WHERE submission_id = $1",
      [registrationId]
    );
    const existingMemberId = await makeMember(
      `${fake.name} Denied Target`,
      "+2340000099032"
    );

    const identities: Array<[string | null, DbRole]> = [
      [takerId, "authenticated"],
      [welfareId, "authenticated"],
      [viewerId, "authenticated"],
      [leaderId, "authenticated"],
      [disabledEditorId, "authenticated"],
      [null, "anon"],
    ];
    for (const [identityId, role] of identities) {
      await expectCode("42501", () =>
        actAs(role, identityId, () =>
          client.query("SELECT * FROM public.admin_registration_queue()")
        )
      );
      await expectCode("42501", () =>
        actAs(role, identityId, () =>
          client.query(
            "SELECT public.admin_confirm_registration_existing($1, $2)",
            [registration.rows[0].id, existingMemberId]
          )
        )
      );
      await expectCode("42501", () =>
        actAs(role, identityId, () =>
          client.query("SELECT public.admin_reject_registration($1)", [
            registration.rows[0].id,
          ])
        )
      );
      await expectCode("42501", () =>
        actAs(role, identityId, () =>
          client.query(
            `SELECT public.admin_confirm_registration_new(
               $1, 'Made Up', '+2340000099033', 'self', 'female',
               NULL, NULL, NULL, $2, NULL
             )`,
            [registration.rows[0].id, units.get("Youth")!.id]
          )
        )
      );
      await assertNoRegistrationExecute(identityId, role);
    }
  }, 180000);

  it("searches all pages by title, unit, and department against seeded IDs", async () => {
    const seed = buildSeedDataset();
    const seedIds = new Set(seed.members.map((member) => member.id));
    const today = lagosToday();
    const title = seed.titles.find(
      (item) => item.id === deterministicUuid("title:dept-head:Choir")
    );
    if (!title) throw new Error("Missing deterministic seeded Choir title.");
    const expectedTitleIds = [
      ...new Set(
        seed.titles
          .filter(
            (item) =>
              item.name === title.name &&
              item.startsOn <= today &&
              (item.endsOn === null || item.endsOn >= today)
          )
          .map((item) => item.memberId)
          .filter((memberId) => seedIds.has(memberId))
      ),
    ].sort();

    const unitName = "Youth";
    const expectedUnitIds = seed.members
      .filter((member) => member.unitName === unitName)
      .map((member) => member.id)
      .sort();
    expect(expectedUnitIds.length).toBeGreaterThan(50);

    const departmentName = seed.memberDepartments[0].departmentName;
    const departmentId = departments.get(departmentName);
    if (!departmentId) throw new Error("Missing seeded department.");
    const expectedDepartmentIds = [
      ...new Set(
        seed.memberDepartments
          .filter((item) => item.departmentName === departmentName)
          .map((item) => item.memberId)
          .filter((memberId) => seedIds.has(memberId))
      ),
    ].sort();

    const roleLoginId = await createLogin("editor", true, "search-editor");
    const searchPage = (args: {
      p_query: string | null;
      p_unit_id: string | null;
      p_department_id: string | null;
      p_title: string | null;
      p_status: string | null;
      p_page: number;
    }) =>
      client.query<{ id: string; full_name: string }>(
        `SELECT m.id, m.full_name
           FROM public.search_members($1, $2::uuid, $3::uuid, $4, $5::public.member_status, $6) AS m`,
        [
          args.p_query,
          args.p_unit_id,
          args.p_department_id,
          args.p_title,
          args.p_status,
          args.p_page,
        ]
      );
    const searchAllPages = async (
      filter: Omit<Parameters<typeof searchPage>[0], "p_page">
    ) => {
      const rows: Array<{ id: string; full_name: string }> = [];
      for (let page = 1; ; page += 1) {
        const result = await searchPage({ ...filter, p_page: page });
        rows.push(...result.rows.slice(0, 50));
        if (result.rows.length <= 50) break;
      }
      return rows.filter((member) => seedIds.has(member.id));
    };

    const filteredRows = await actAs("authenticated", roleLoginId, async () => {
      const byTitle = await searchAllPages({
        p_query: null,
        p_unit_id: null,
        p_department_id: null,
        p_title: title.name,
        p_status: null,
      });
      const byUnit = await searchAllPages({
        p_query: null,
        p_unit_id: units.get(unitName)!.id,
        p_department_id: null,
        p_title: null,
        p_status: null,
      });
      const byDepartment = await searchAllPages({
        p_query: null,
        p_unit_id: null,
        p_department_id: departmentId,
        p_title: null,
        p_status: null,
      });
      const blankTitle = await searchAllPages({
        p_query: null,
        p_unit_id: null,
        p_department_id: null,
        p_title: "   ",
        p_status: null,
      });
      return { byTitle, byUnit, byDepartment, blankTitle };
    });

    const ids = (rows: Array<{ id: string }>) =>
      rows.map(({ id }) => id).sort();
    expect(ids(filteredRows.byTitle)).toEqual(expectedTitleIds);
    expect(ids(filteredRows.byUnit)).toEqual(expectedUnitIds);
    expect(ids(filteredRows.byDepartment)).toEqual(expectedDepartmentIds);
    expect(ids(filteredRows.blankTitle)).toEqual([...seedIds].sort());

    const localPhoneMember = await makeMember(
      `${fake.name} Phone Search`,
      "+2348031234567"
    );
    const numericPhoneQuery = await actAs("authenticated", roleLoginId, () =>
      searchPage({
        p_query: "4567",
        p_unit_id: null,
        p_department_id: null,
        p_title: null,
        p_status: null,
        p_page: 1,
      })
    );
    expect(numericPhoneQuery.rows.map(({ id }) => id)).toContain(localPhoneMember);
    const mixedNamePhoneMember = await makeMember(
      `${fake.name} Number 8731`,
      "+2340000099051"
    );
    await makeMember(`${fake.name} Phone Suffix`, "+2340000098731");
    const mixedNameSearch = await actAs("authenticated", roleLoginId, () =>
      searchPage({
        p_query: `${fake.name} Number 8731`,
        p_unit_id: null,
        p_department_id: null,
        p_title: null,
        p_status: null,
        p_page: 1,
      })
    );
    expect(mixedNameSearch.rows.map(({ id }) => id)).toEqual([
      mixedNamePhoneMember,
    ]);

    const literalPercentName = `${fake.name}, Percent % and _quote'`;
    const literalControlName = `${fake.name}, Percent value and xquote'`;
    await makeMember(literalPercentName, "+2340000099034");
    await makeMember(literalControlName, "+2340000099035");
    const percentSearch = await actAs("authenticated", roleLoginId, () =>
      searchPage({
        p_query: "%",
        p_unit_id: null,
        p_department_id: null,
        p_title: null,
        p_status: null,
        p_page: 1,
      })
    );
    expect(percentSearch.rows.map(({ full_name }) => full_name)).toEqual([
      literalPercentName,
    ]);
    const commaAndQuoteSearch = await actAs(
      "authenticated",
      roleLoginId,
      () =>
        searchPage({
          p_query: ", Percent % and _quote'",
          p_unit_id: null,
          p_department_id: null,
          p_title: null,
          p_status: null,
          p_page: 1,
        })
    );
    expect(commaAndQuoteSearch.rows.map(({ full_name }) => full_name)).toEqual([
      literalPercentName,
    ]);

    const switchedOffId = await createLogin("editor", false, "search-disabled");
    const disabledSearch = await actAs("authenticated", switchedOffId, () =>
      searchPage({
        p_query: null,
        p_unit_id: null,
        p_department_id: null,
        p_title: null,
        p_status: null,
        p_page: 1,
      })
    );
    expect(disabledSearch.rows).toHaveLength(0);
  }, 180000);
});
