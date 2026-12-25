import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";
import {
  buildSeedDataset,
  SUNDAYS,
  UNIT_SERVICE_GROUP,
} from "../../scripts/lib/seed-data";

type Login =
  | "editor1@example.com"
  | "taker1@example.com"
  | "taker2@example.com"
  | "viewer1@example.com"
  | "welfare1@example.com"
  | "leader.youth@example.com";
type DbRole = "authenticated" | "anon";

let client: Client;
let branchId: string;
let editorId: string;
let takerId: string;
let otherTakerId: string;
let viewerId: string;
let welfareId: string;
let leaderId: string;
let youthUnitId: string;
let menUnitId: string;
let teenUnitId: string;
const seedDataset = buildSeedDataset();
const seedMemberId =
  seedDataset.members.find((member) => member.key === "test-person-3")?.id;
const teenSeedMemberId =
  seedDataset.members.find((member) => member.key === "test-person-4")?.id;
const seedOtherAdultMemberId =
  seedDataset.members.find((member) => member.key === "test-person-1")?.id;
if (!seedMemberId || !teenSeedMemberId || !seedOtherAdultMemberId) {
  throw new Error("Missing deterministic attendance test people.");
}

async function loginId(email: Login): Promise<string> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.logins WHERE lower(email) = $1",
    [email]
  );
  if (!result.rows[0]) throw new Error(`Missing seeded login ${email}.`);
  return result.rows[0].id;
}

async function unitId(name: string): Promise<string> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.units WHERE branch_id = $1 AND name = $2",
    [branchId, name]
  );
  if (!result.rows[0]) throw new Error(`Missing seeded unit ${name}.`);
  return result.rows[0].id;
}

async function actAs<T>(
  id: string | null,
  operation: () => Promise<T>,
  role: DbRole = "authenticated"
): Promise<T> {
  const savepoint = `identity_${randomUUID().replace(/-/g, "")}`;
  await client.query(`SAVEPOINT ${savepoint}`);
  try {
    await client.query(`SET LOCAL ROLE ${role}`);
    const claims = id
      ? { role, sub: id }
      : { role };
    await client.query(
      `SELECT
         set_config('request.jwt.claim.sub', $1, true),
         set_config('request.jwt.claim.role', $2, true),
         set_config('request.jwt.claims', $3, true)`,
      [id ?? "", role, JSON.stringify(claims)]
    );
    const result = await operation();
    await client.query("RESET ROLE");
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
    return result;
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
    throw error;
  }
}

async function expectDbCode(code: string, operation: () => Promise<unknown>) {
  try {
    await operation();
  } catch (error) {
    expect(error).toMatchObject({ code });
    return;
  }
  throw new Error(`Expected database error ${code}.`);
}

async function pastSunday(
  weeksBack = 100,
  excludedDates: string[] = []
): Promise<string> {
  const result = await client.query<{ service_date: string }>(
    `WITH local_today AS (
       SELECT (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date AS day
     ),
     candidates AS (
       SELECT (
         day - EXTRACT(ISODOW FROM day)::integer - (weeks.n * 7)
       )::date AS service_date
         FROM local_today
         CROSS JOIN generate_series($1::integer, $1::integer + 260) AS weeks(n)
     )
     SELECT candidates.service_date::text
       FROM candidates
      WHERE NOT EXISTS (
        SELECT 1
          FROM public.services AS s
         WHERE s.kind = 'sunday'
           AND s.service_date = candidates.service_date
      )
        AND NOT (candidates.service_date = ANY($2::date[]))
      ORDER BY candidates.service_date DESC
      LIMIT 1`,
    [weeksBack, excludedDates]
  );
  if (!result.rows[0]) {
    throw new Error("Could not find an unused past Sunday for the attendance test.");
  }
  return result.rows[0].service_date;
}

async function addService(date: string, kind: "sunday" | "midweek" = "sunday") {
  const result = await client.query<{ id: string }>(
    `INSERT INTO public.services (branch_id, kind, service_date, name)
     VALUES ($1, $2::public.service_kind, $3::date, $4)
     RETURNING id`,
    [branchId, kind, date, `Made-up attendance test ${randomUUID()}`]
  );
  return result.rows[0].id;
}

async function addList(
  serviceId: string,
  group: "adults" | "teens" | "children" = "adults",
  status = "open"
) {
  const result = await client.query<{ id: string }>(
    `INSERT INTO public.attendance_lists
       (service_id, service_group, taker_id, status)
     VALUES ($1, $2::public.service_group, $3, $4::public.attendance_list_status)
     RETURNING id`,
    [serviceId, group, takerId, status]
  );
  return result.rows[0].id;
}

function finishAtLagosNoon(serviceDate: string): string {
  return `${serviceDate}T11:00:00.000Z`;
}

async function submit(
  login: string,
  listId: string,
  submissionId: string,
  memberIds: string[],
  serviceDate: string,
  expectedRevision: number | null = null,
  finishedAt = finishAtLagosNoon(serviceDate)
) {
  return actAs(login, async () => {
    const result = await client.query<{ result: Record<string, unknown> }>(
      `SELECT public.attendance_submit_list(
         $1::uuid, $2::uuid, $3::uuid[], $4::timestamptz, $5::bigint
       ) AS result`,
      [
        listId,
        submissionId,
        memberIds,
        finishedAt,
        expectedRevision,
      ]
    );
    return result.rows[0].result;
  });
}

async function approve(listId: string, expectedRevision: number) {
  return actAs(editorId, () =>
    client.query(
      "SELECT public.admin_approve_attendance_list($1, $2)",
      [listId, expectedRevision]
    )
  );
}

async function createRegistration(
  serviceId: string,
  serviceDate: string,
  name: string,
  phone: string
) {
  const result = await client.query<{ id: string }>(
    `INSERT INTO public.registrations (
       branch_id, service_group, full_name, phone, gender, submission_id,
       service_id, first_visit_on
     )
     VALUES ($1, 'adults', $2, $3, 'male', $4, $5, $6)
     RETURNING id`,
    [branchId, name, phone, randomUUID(), serviceId, serviceDate]
  );
  return result.rows[0].id;
}

async function createRegistrationBeforeService(
  serviceDate: string,
  name: string,
  phone: string
) {
  const result = await client.query<{ id: string }>(
    `INSERT INTO public.registrations (
       branch_id, service_group, full_name, phone, gender, submission_id, created_at
     )
     VALUES ($1, 'adults', $2, $3, 'male', $4, $5::timestamptz)
     RETURNING id`,
    [
      branchId,
      name,
      phone,
      randomUUID(),
      `${serviceDate}T12:00:00.000Z`,
    ]
  );
  return result.rows[0].id;
}

async function linkRegistrationToMember(
  registrationId: string,
  memberId: string
) {
  await actAs(editorId, () =>
    client.query(
      "SELECT public.admin_confirm_registration_existing($1, $2)",
      [registrationId, memberId]
    )
  );
}

async function confirmRegistration(
  registrationId: string,
  name: string,
  phone: string,
  serviceDate: string
) {
  return actAs(editorId, async () => {
    const result = await client.query<{ member_id: string }>(
      `SELECT public.admin_confirm_registration_new(
         $1::uuid, $2, $3, 'self', 'male', NULL, NULL, NULL, $4::uuid, $5::date
       ) AS member_id`,
      [registrationId, name, phone, youthUnitId, serviceDate]
    );
    return result.rows[0].member_id;
  });
}

const activeSeedMembers = seedDataset.members.filter(
  (member) => member.status !== "inactive"
);
const seedMemberIds = new Set(seedDataset.members.map((member) => member.id));

async function seedAttendanceOrder(
  group: "adults" | "teens" | "children"
): Promise<string[]> {
  const result = await client.query<{ id: string }>(
    `SELECT m.id
       FROM public.members AS m
       JOIN public.units AS u ON u.id = m.unit_id
       LEFT JOIN public.attendance_marks AS am ON am.member_id = m.id
       LEFT JOIN public.attendance_lists AS al
         ON al.id = am.list_id
        AND al.service_group = $2
        AND al.status = 'approved'
       LEFT JOIN public.services AS s
         ON s.id = al.service_id AND s.service_date = ANY($3::date[])
      WHERE m.id = ANY($1::uuid[])
        AND m.status <> 'inactive'
        AND u.service_group = $2
      GROUP BY m.id, m.full_name
      ORDER BY count(*) FILTER (
                 WHERE s.service_date = ANY($4::date[]) AND am.present
               ) DESC,
               max(s.service_date) FILTER (
                 WHERE s.service_date IS NOT NULL AND am.present
               ) DESC NULLS LAST,
               lower(m.full_name),
               m.id`,
    [Array.from(seedMemberIds), group, SUNDAYS, SUNDAYS.slice(-12)]
  );
  return result.rows.map(({ id }) => id);
}

describe("Stage 6 attendance database workflows", () => {
  beforeAll(async () => {
    client = await connectSeedDb(loadSeedEnv({ requireAdmin: false }));
    const branch = await client.query<{ id: string }>(
      "SELECT id FROM public.branches WHERE name = 'Main Branch' AND active LIMIT 1"
    );
    if (!branch.rows[0]) throw new Error("Missing active Main Branch.");
    branchId = branch.rows[0].id;
    editorId = await loginId("editor1@example.com");
    takerId = await loginId("taker1@example.com");
    otherTakerId = await loginId("taker2@example.com");
    viewerId = await loginId("viewer1@example.com");
    welfareId = await loginId("welfare1@example.com");
    leaderId = await loginId("leader.youth@example.com");
    youthUnitId = await unitId("Youth");
    menUnitId = await unitId("Men");
    teenUnitId = await unitId("Teenagers");
  });

  afterAll(async () => {
    if (client) await client.end();
  });

  beforeEach(async () => {
    await client.query("BEGIN");
    await client.query(
      `UPDATE public.members
          SET first_visit_on = '2000-01-02'
        WHERE id = ANY($1::uuid[])`,
      [[seedMemberId, teenSeedMemberId]]
    );
  });

  afterEach(async () => {
    await client.query("ROLLBACK");
  });

  it("saves one attendance copy idempotently and deduplicates checked member IDs", async () => {
    const date = await pastSunday();
    const serviceId = await addService(date);
    const listId = await addList(serviceId);
    const submissionId = randomUUID();

    const first = await submit(takerId, listId, submissionId, [seedMemberId, seedMemberId], date);
    const retry = await submit(takerId, listId, submissionId, [seedMemberId], date);
    const marks = await client.query<{
      member_marks: number;
      present: boolean;
      revision: number;
    }>(
      `SELECT count(*)::int AS member_marks,
              bool_or(am.present) AS present,
              max(al.revision)::int AS revision
         FROM public.attendance_marks AS am
         JOIN public.attendance_lists AS al ON al.id = am.list_id
        WHERE al.id = $1
          AND am.member_id = $2`,
      [listId, seedMemberId]
    );

    expect(first.code).toBe("saved");
    expect(retry.code).toBe("already_saved");
    expect(marks.rows[0]).toEqual({ member_marks: 1, present: true, revision: 1 });
  }, 180000);

  it("shows all 295 active seeded people in the three ordered Sunday lists", async () => {
    await client.query(
      `UPDATE public.attendance_lists AS al
          SET status = 'submitted', approved_by = NULL, approved_at = NULL
         FROM public.services AS s
        WHERE s.id = al.service_id
          AND s.kind = 'sunday'
          AND al.status = 'approved'
          AND NOT (s.service_date = ANY($1::date[]))`,
      [SUNDAYS]
    );
    const lastSunday = await client.query<{ date: string }>(
      "SELECT (max(service_date) + 7)::text AS date FROM public.services WHERE kind = 'sunday'"
    );
    const date = lastSunday.rows[0].date;
    const serviceId = await addService(date);
    const groups = ["adults", "teens", "children"] as const;
    let totalSeededRows = 0;

    expect(activeSeedMembers).toHaveLength(295);
    for (const group of groups) {
      const listId = await addList(serviceId, group);
      const result = await actAs(editorId, () =>
        client.query<{ member_id: string }>(
          "SELECT member_id FROM public.attendance_list_people($1)",
          [listId]
        )
      );
      const seededIds = result.rows
        .map(({ member_id }) => member_id)
        .filter((memberId) => seedMemberIds.has(memberId));

      totalSeededRows += seededIds.length;
      expect(seededIds).toEqual(await seedAttendanceOrder(group));
    }

    expect(totalSeededRows).toBe(295);
  }, 180000);

  it("saves everyone not ticked as absent", async () => {
    const date = await pastSunday();
    const listId = await addList(await addService(date));

    const result = await submit(
      takerId,
      listId,
      randomUUID(),
      [seedMemberId],
      date
    );
    const marks = await client.query<{ count: number; all_match: boolean }>(
      `SELECT count(*)::int AS count,
              bool_and(
                CASE WHEN am.member_id = $3 THEN am.present ELSE NOT am.present END
              ) AS all_match
         FROM public.attendance_marks AS am
        WHERE am.list_id = $1
          AND am.member_id = ANY($2::uuid[])`,
      [listId, Array.from(seedMemberIds), seedMemberId]
    );
    const expectedCount = activeSeedMembers.filter(
      (member) =>
        UNIT_SERVICE_GROUP[member.unitName] === "adults" &&
        (member.firstVisitOn <= date || member.id === seedMemberId)
    ).length;

    expect(result.code).toBe("saved");
    expect(marks.rows[0]).toEqual({
      count: expectedCount,
      all_match: true,
    });
  }, 180000);

  it("skips a ticked person whose first visit moved later and saves the rest", async () => {
    const date = await pastSunday();
    const listId = await addList(await addService(date));
    await client.query(
      `UPDATE public.members
          SET first_visit_on = CASE
            WHEN id = $1 THEN ($3::date + 7)
            ELSE '2000-01-02'::date
          END
        WHERE id = ANY($2::uuid[])`,
      [seedMemberId, [seedMemberId, seedOtherAdultMemberId], date]
    );

    const result = await submit(
      takerId,
      listId,
      randomUUID(),
      [seedMemberId],
      date
    );
    const marks = await client.query<{ selected_marks: number; other_marks: number }>(
      `SELECT count(*) FILTER (WHERE member_id = $2)::int AS selected_marks,
              count(*) FILTER (WHERE member_id = $3)::int AS other_marks
         FROM public.attendance_marks
        WHERE list_id = $1`,
      [listId, seedMemberId, seedOtherAdultMemberId]
    );

    expect(result.code).toBe("saved");
    expect(result.skipped_people).toEqual([
      {
        id: seedMemberId,
        name: seedDataset.members.find((member) => member.id === seedMemberId)?.fullName,
        reason: "first_visit_later",
      },
    ]);
    expect(marks.rows[0]).toEqual({ selected_marks: 0, other_marks: 1 });
  }, 180000);

  it("keeps a previously marked person present when their first visit moves later", async () => {
    const date = await pastSunday();
    const listId = await addList(await addService(date));
    const first = await submit(takerId, listId, randomUUID(), [seedMemberId], date);
    await client.query(
      "UPDATE public.members SET first_visit_on = ($2::date + 7) WHERE id = $1",
      [seedMemberId, date]
    );

    const refreshed = await submit(
      editorId,
      listId,
      randomUUID(),
      [seedMemberId],
      date,
      Number(first.revision)
    );
    const mark = await client.query<{ present: boolean }>(
      "SELECT present FROM public.attendance_marks WHERE list_id = $1 AND member_id = $2",
      [listId, seedMemberId]
    );

    expect(refreshed.code).toBe("saved");
    expect(refreshed.skipped_people).toEqual([]);
    expect(mark.rows[0].present).toBe(true);
  }, 180000);

  it("preserves the captured unit when a member moves within the adults group", async () => {
    const date = await pastSunday();
    const listId = await addList(await addService(date));
    await submit(takerId, listId, randomUUID(), [seedMemberId], date);
    const original = await client.query<{ unit_id: string }>(
      "SELECT unit_id FROM public.attendance_marks WHERE list_id = $1 AND member_id = $2",
      [listId, seedMemberId]
    );

    await client.query("UPDATE public.members SET unit_id = $1 WHERE id = $2", [
      menUnitId,
      seedMemberId,
    ]);
    await submit(editorId, listId, randomUUID(), [], date, 1);

    const mark = await client.query<{ unit_id: string; present: boolean }>(
      "SELECT unit_id, present FROM public.attendance_marks WHERE list_id = $1 AND member_id = $2",
      [listId, seedMemberId]
    );
    expect(original.rows[0].unit_id).toBe(youthUnitId);
    expect(mark.rows[0]).toEqual({ unit_id: youthUnitId, present: false });
  }, 180000);

  it("keeps an existing mark's unit after a move and skips a moved person without a mark", async () => {
    const firstDate = await pastSunday();
    const firstList = await addList(
      await addService(firstDate),
      "teens"
    );
    await submit(takerId, firstList, randomUUID(), [teenSeedMemberId], firstDate);
    await client.query("UPDATE public.members SET unit_id = $1 WHERE id = $2", [
      youthUnitId,
      teenSeedMemberId,
    ]);

    const resubmission = await submit(
      editorId,
      firstList,
      randomUUID(),
      [teenSeedMemberId],
      firstDate,
      1
    );
    const preserved = await client.query<{ unit_id: string; present: boolean }>(
      `SELECT unit_id, present
         FROM public.attendance_marks
        WHERE list_id = $1 AND member_id = $2`,
      [firstList, teenSeedMemberId]
    );

    const secondDate = await pastSunday(101, [firstDate]);
    const secondList = await addList(
      await addService(secondDate),
      "teens"
    );
    const movedWithoutMark = await submit(
      takerId,
      secondList,
      randomUUID(),
      [teenSeedMemberId],
      secondDate
    );
    const missingMark = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.attendance_marks
        WHERE list_id = $1 AND member_id = $2`,
      [secondList, teenSeedMemberId]
    );

    expect(resubmission.code).toBe("saved");
    expect(resubmission.skipped_people).toEqual([]);
    expect(preserved.rows[0]).toEqual({ unit_id: teenUnitId, present: true });
    expect(movedWithoutMark.skipped_people).toMatchObject([
      { id: teenSeedMemberId, reason: "moved_group" },
    ]);
    expect(missingMark.rows[0].count).toBe(0);
  }, 180000);

  it("applies Lagos deadline boundaries and editor late-save rules", async () => {
    const results = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         $1::timestamptz, $2::date, $3::timestamptz, $4::boolean, $5::boolean, $6::timestamptz
       ) AS decision`,
      [
        "2026-12-19T22:59:59.999Z",
        "2026-12-20",
        "2026-12-20T12:00:00Z",
        false,
        false,
        null,
      ]
    );
    const boundary = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-19T23:00:00Z', '2026-12-20', '2026-12-19T23:00:00Z',
         false, false, NULL
       ) AS decision`
    );
    const lateAllowed = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-20T23:00:00Z', '2026-12-20', '2026-12-20T22:59:59Z',
         false, false, NULL
       ) AS decision`
    );
    const lateRejected = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-20T23:00:00Z', '2026-12-20', '2026-12-20T22:59:59Z',
         false, true, NULL
       ) AS decision`
    );
    const editorAllowed = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-20T23:00:00Z', '2026-12-20', '2026-12-20T22:59:59Z',
         true, true, NULL
       ) AS decision`
    );
    const editorChangeWins = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-20T23:00:00Z', '2026-12-20', '2026-12-20T22:59:59Z',
         false, false, '2026-12-20T22:59:00Z'
       ) AS decision`
    );
    const beforeStart = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-19T14:59:59Z', '2026-12-20', '2026-12-20T10:00:00Z',
         false, false, NULL
       ) AS decision`
    );
    const sundayElevenFiftyNine = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-20T23:01:00Z', '2026-12-20', '2026-12-20T22:59:00Z',
         false, false, NULL
       ) AS decision`
    );
    const takerAtElevenFiftyNine = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-20T22:59:00Z', '2026-12-20', '2026-12-20T22:59:00Z',
         false, false, NULL
       ) AS decision`
    );
    const mondayTwelveOhOne = await client.query<{ decision: string }>(
      `SELECT private.attendance_submission_decision(
         '2026-12-20T23:02:00Z', '2026-12-20', '2026-12-20T23:01:00Z',
         false, false, NULL
       ) AS decision`
    );

    expect(results.rows[0].decision).toBe("not_started");
    expect(boundary.rows[0].decision).toBe("allowed");
    expect(lateAllowed.rows[0].decision).toBe("allowed_late");
    expect(lateRejected.rows[0].decision).toBe("deadline_passed");
    expect(editorAllowed.rows[0].decision).toBe("allowed");
    expect(editorChangeWins.rows[0].decision).toBe("deadline_passed");
    expect(beforeStart.rows[0].decision).toBe("not_started");
    expect(sundayElevenFiftyNine.rows[0].decision).toBe("allowed_late");
    expect(takerAtElevenFiftyNine.rows[0].decision).toBe("allowed");
    expect(mondayTwelveOhOne.rows[0].decision).toBe("deadline_passed");
  }, 180000);

  it("rejects stale editor revisions and taker copies older than editor saves", async () => {
    const date = await pastSunday();
    const listId = await addList(await addService(date));
    const first = await submit(takerId, listId, randomUUID(), [seedMemberId], date);
    const firstRevision = Number(first.revision);
    const editorSubmissionId = randomUUID();
    const editorCopy = await submit(
      editorId,
      listId,
      editorSubmissionId,
      [],
      date,
      firstRevision
    );
    const repeatedEditorCopy = await submit(
      editorId,
      listId,
      editorSubmissionId,
      [seedMemberId],
      date,
      firstRevision
    );
    const staleEditor = await submit(
      editorId,
      listId,
      randomUUID(),
      [seedMemberId],
      date,
      firstRevision
    );
    const staleTaker = await submit(takerId, listId, randomUUID(), [], date);

    expect(first.code).toBe("saved");
    expect(editorCopy.code).toBe("saved");
    expect(repeatedEditorCopy.code).toBe("already_saved");
    expect(staleEditor.code).toBe("changed_since_loaded");
    expect(staleTaker.code).toBe("newer_copy_exists");
  }, 180000);

  it("accepts taker copies A, then B, but refuses A again", async () => {
    const copies = await client.query<{ first_a: boolean; copy_b: boolean; second_a: boolean }>(
      `SELECT private.attendance_copy_is_older(
                '2026-12-20T12:00:00Z', NULL
              ) AS first_a,
              private.attendance_copy_is_older(
                '2026-12-20T12:30:00Z', '2026-12-20T12:00:00Z'
              ) AS copy_b,
              private.attendance_copy_is_older(
                '2026-12-20T12:00:00Z', '2026-12-20T12:30:00Z'
              ) AS second_a`
    );

    expect(copies.rows[0]).toEqual({
      first_a: false,
      copy_b: false,
      second_a: true,
    });
  }, 180000);

  it("approves totals, reports pending registrations, and reopens without deleting marks", async () => {
    const date = await pastSunday();
    const serviceId = await addService(date);
    const listId = await addList(serviceId);
    await createRegistration(
      serviceId,
      date,
      `Pending approval ${randomUUID()}`,
      "+2340000099105"
    );
    await submit(takerId, listId, randomUUID(), [seedMemberId], date);

    const dashboard = await actAs(editorId, () =>
      client.query<{ pending_registrations: number }>(
        `SELECT pending_registrations::int
           FROM public.attendance_dashboard_lists()
          WHERE list_id = $1`,
        [listId]
      )
    );
    const pendingBeforeApproval = await actAs(viewerId, () =>
      client.query(
        `SELECT count(*)::int AS count
           FROM public.attendance_approved_sunday_totals()
          WHERE service_date = $1
            AND service_group = 'adults'
            AND unit_id IS NULL`,
        [date]
      )
    );
    await expectDbCode("FF409", () => approve(listId, 0));
    const approvedPending = await actAs(editorId, async () => {
      const result = await client.query<{ pending: number }>(
        "SELECT public.admin_approve_attendance_list($1, $2)::int AS pending",
        [listId, 1]
      );
      return result.rows[0].pending;
    });
    const status = await client.query<{ status: string; marks: number }>(
      `SELECT al.status::text AS status,
              count(am.id) FILTER (WHERE am.member_id = $2)::int AS marks
         FROM public.attendance_lists AS al
         LEFT JOIN public.attendance_marks AS am ON am.list_id = al.id
        WHERE al.id = $1
        GROUP BY al.id`,
      [listId, seedMemberId]
    );
    const totals = await actAs(viewerId, () =>
      client.query<{ present_count: number }>(
        `SELECT present_count::int
           FROM public.attendance_approved_sunday_totals()
          WHERE service_date = $1
            AND service_group = 'adults'
            AND unit_id = $2`,
        [date, youthUnitId]
      )
    );
    const groupTotals = await actAs(viewerId, () =>
      client.query<{ present_count: number }>(
        `SELECT present_count::int
           FROM public.attendance_approved_sunday_totals()
          WHERE service_date = $1
            AND service_group = 'adults'
            AND unit_id IS NULL`,
        [date]
      )
    );
    await actAs(editorId, () =>
      client.query("SELECT public.admin_reopen_attendance_list($1)", [listId])
    );
    const reopenedTotals = await actAs(viewerId, () =>
      client.query(
        `SELECT count(*)::int AS count
           FROM public.attendance_approved_sunday_totals()
          WHERE service_date = $1
            AND service_group = 'adults'
            AND unit_id IS NULL`,
        [date]
      )
    );
    const reopened = await client.query<{ status: string; mark_count: number }>(
      `SELECT al.status::text AS status,
              count(am.id) FILTER (WHERE am.member_id = $2)::int AS mark_count
         FROM public.attendance_lists AS al
         LEFT JOIN public.attendance_marks AS am ON am.list_id = al.id
        WHERE al.id = $1
        GROUP BY al.id`,
      [listId, seedMemberId]
    );

    expect(dashboard.rows[0].pending_registrations).toBe(1);
    expect(pendingBeforeApproval.rows[0].count).toBe(0);
    expect(approvedPending).toBe(1);
    expect(status.rows[0]).toEqual({ status: "approved", marks: 1 });
    expect(totals.rows[0].present_count).toBe(1);
    expect(groupTotals.rows[0].present_count).toBe(1);
    expect(reopened.rows[0]).toEqual({ status: "submitted", mark_count: 1 });
    expect(reopenedTotals.rows[0].count).toBe(0);
  }, 180000);

  it("counts a registration created before its Sunday service was prepared", async () => {
    const date = await pastSunday();
    await createRegistrationBeforeService(
      date,
      `Pre-service pending ${randomUUID()}`,
      "+2340000099198"
    );
    const serviceId = await actAs(editorId, async () => {
      const result = await client.query<{ id: string }>(
        "SELECT public.admin_prepare_sunday($1::date) AS id",
        [date]
      );
      return result.rows[0].id;
    });
    const list = await client.query<{ id: string }>(
      `SELECT id
         FROM public.attendance_lists
        WHERE service_id = $1 AND service_group = 'adults'`,
      [serviceId]
    );
    const summary = await actAs(editorId, () =>
      client.query<{ pending_registrations: number }>(
        `SELECT pending_registrations::int
           FROM public.attendance_list_summary($1)`,
        [list.rows[0].id]
      )
    );

    expect(summary.rows[0].pending_registrations).toBe(1);
  }, 180000);

  it("keeps a registration attendee present whether confirmation happens before or after submission", async () => {
    const date = await pastSunday();
    const beforeService = await addService(date);
    const beforeList = await addList(beforeService);
    const beforeRegistration = await createRegistration(
      beforeService,
      date,
      `Before Submit ${randomUUID()}`,
      "+2340000099101"
    );
    const beforeName = `Confirmed Before ${randomUUID()}`;
    const beforeMember = await confirmRegistration(
      beforeRegistration,
      beforeName,
      "+2340000099102",
      date
    );
    const confirmedPerson = await actAs(editorId, () =>
      client.query<{ present: boolean }>(
        `SELECT present
           FROM public.attendance_list_people($1)
          WHERE member_id = $2`,
        [beforeList, beforeMember]
      )
    );
    const registrationChanges = await client.query<{
      revision: number;
      last_editor_change_at: string | null;
    }>(
      `SELECT revision::int, last_editor_change_at::text
         FROM public.attendance_lists WHERE id = $1`,
      [beforeList]
    );
    const lateAfterConfirmation = await submit(
      takerId,
      beforeList,
      randomUUID(),
      [],
      date
    );

    const resolvedAfterDate = await pastSunday(100, [date]);
    const afterService = await addService(resolvedAfterDate);
    const afterList = await addList(afterService);
    const afterRegistration = await createRegistration(
      afterService,
      resolvedAfterDate,
      `Before Submit ${randomUUID()}`,
      "+2340000099103"
    );
    await submit(takerId, afterList, randomUUID(), [], resolvedAfterDate);
    const afterName = `Confirmed After ${randomUUID()}`;
    const afterMember = await confirmRegistration(
      afterRegistration,
      afterName,
      "+2340000099104",
      resolvedAfterDate
    );

    const marks = await client.query<{ present: boolean }>(
      `SELECT present FROM public.attendance_marks
        WHERE list_id = $1 AND member_id = $2`,
      [beforeList, beforeMember]
    );
    const afterMarks = await client.query<{ present: boolean }>(
      `SELECT present FROM public.attendance_marks
        WHERE list_id = $1 AND member_id = $2`,
      [afterList, afterMember]
    );
    expect(marks.rows[0]?.present).toBe(true);
    expect(afterMarks.rows[0]?.present).toBe(true);
    expect(confirmedPerson.rows[0]?.present).toBe(true);
    expect(registrationChanges.rows[0].revision).toBe(1);
    expect(registrationChanges.rows[0].last_editor_change_at).toBeNull();
    expect(lateAfterConfirmation).toMatchObject({
      code: "saved",
      uploaded_late: true,
    });
  }, 180000);

  it("marks an existing-member registration link present before the first submission", async () => {
    const date = await pastSunday();
    const serviceId = await addService(date);
    const listId = await addList(serviceId);
    const registrationId = await createRegistration(
      serviceId,
      date,
      `Linked member ${randomUUID()}`,
      "+2340000099197"
    );
    await linkRegistrationToMember(registrationId, seedMemberId);

    const beforeSubmission = await actAs(editorId, () =>
      client.query<{ present: boolean }>(
        `SELECT present
           FROM public.attendance_list_people($1)
          WHERE member_id = $2`,
        [listId, seedMemberId]
      )
    );
    const saved = await submit(takerId, listId, randomUUID(), [], date);
    const mark = await client.query<{ present: boolean }>(
      `SELECT present FROM public.attendance_marks
        WHERE list_id = $1 AND member_id = $2`,
      [listId, seedMemberId]
    );

    expect(beforeSubmission.rows[0]?.present).toBe(true);
    expect(saved.code).toBe("saved");
    expect(mark.rows[0]?.present).toBe(true);
  }, 180000);

  it("marks an adults-form registration linked to a teen present on the teens list only", async () => {
    const date = await pastSunday();
    const serviceId = await addService(date);
    const adultsList = await addList(serviceId, "adults");
    const teensList = await addList(serviceId, "teens");
    const registrationId = await createRegistration(
      serviceId,
      date,
      `Linked teen ${randomUUID()}`,
      "+2340000099198"
    );
    await linkRegistrationToMember(registrationId, teenSeedMemberId);

    await submit(takerId, adultsList, randomUUID(), [], date);
    await submit(takerId, teensList, randomUUID(), [], date);
    const marks = await client.query<{ list_id: string; present: boolean }>(
      `SELECT list_id, present
         FROM public.attendance_marks
        WHERE member_id = $1
          AND list_id = ANY($2::uuid[])`,
      [teenSeedMemberId, [adultsList, teensList]]
    );

    expect(marks.rows).toEqual([{ list_id: teensList, present: true }]);
  }, 180000);

  it("promotes a first timer only after three consecutive approvals, including out-of-order approval", async () => {
    await client.query(
      "UPDATE public.settings SET first_timer_streak = 3 WHERE branch_id = $1",
      [branchId]
    );
    const lastSeedSunday = await client.query<{ service_date: string }>(
      "SELECT max(service_date)::text AS service_date FROM public.services WHERE kind = 'sunday'"
    );
    const firstDate = await client.query<{ service_date: string }>(
      `SELECT ($1::date + 7)::text AS service_date`,
      [lastSeedSunday.rows[0].service_date]
    );
    const sundayDates = await client.query<{ service_date: string }>(
      `SELECT ($1::date + (n * 7))::text AS service_date
         FROM generate_series(1, 3) AS series(n)`,
      [lastSeedSunday.rows[0].service_date]
    );
    const firstVisit = firstDate.rows[0].service_date;
    const person = await client.query<{ id: string }>(
      `INSERT INTO public.members (
         branch_id, full_name, phone, gender, unit_id, status, first_visit_on
       )
       VALUES ($1, $2, '+2340000099199', 'male', $3, 'first_timer', $4)
       RETURNING id`,
      [branchId, `Streak Test ${randomUUID()}`, youthUnitId, firstVisit]
    );
    const listIds: string[] = [];
    for (const dateRow of sundayDates.rows) {
      const serviceId = await addService(dateRow.service_date);
      const listId = await addList(serviceId, "adults", "submitted");
      listIds.push(listId);
      await client.query(
        `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
         VALUES ($1, $2, true, $3)`,
        [listId, person.rows[0].id, youthUnitId]
      );
    }

    await approve(listIds[2], 0);
    let result = await client.query<{ status: string; became_member_on: string | null }>(
      "SELECT status::text, became_member_on::text FROM public.members WHERE id = $1",
      [person.rows[0].id]
    );
    expect(result.rows[0]).toEqual({ status: "first_timer", became_member_on: null });

    await approve(listIds[1], 0);
    result = await client.query(
      "SELECT status::text, became_member_on::text FROM public.members WHERE id = $1",
      [person.rows[0].id]
    );
    expect(result.rows[0]).toEqual({ status: "first_timer", became_member_on: null });

    await approve(listIds[0], 0);
    result = await client.query(
      "SELECT status::text, became_member_on::text FROM public.members WHERE id = $1",
      [person.rows[0].id]
    );
    expect(result.rows[0]).toEqual({
      status: "member",
      became_member_on: sundayDates.rows[2].service_date,
    });
  }, 180000);

  it("does not promote present-present-absent-present attendance", async () => {
    await client.query(
      "UPDATE public.settings SET first_timer_streak = 3 WHERE branch_id = $1",
      [branchId]
    );
    const lastSunday = await client.query<{ date: string }>(
      "SELECT (max(service_date) + 7)::text AS date FROM public.services WHERE kind = 'sunday'"
    );
    const dates = await client.query<{ date: string }>(
      `SELECT ($1::date + (n * 7))::text AS date
         FROM generate_series(1, 4) AS series(n)`,
      [lastSunday.rows[0].date]
    );
    const person = await client.query<{ id: string }>(
      `INSERT INTO public.members (
         branch_id, full_name, phone, gender, unit_id, status, first_visit_on
       )
       VALUES ($1, $2, '+2340000099196', 'male', $3, 'first_timer', $4::date)
       RETURNING id`,
      [branchId, `Interrupted streak ${randomUUID()}`, youthUnitId, dates.rows[0].date]
    );

    for (const [index, row] of dates.rows.entries()) {
      const listId = await addList(
        await addService(row.date),
        "adults",
        "submitted"
      );
      await client.query(
        `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
         VALUES ($1, $2, $3, $4)`,
        [listId, person.rows[0].id, index !== 2, youthUnitId]
      );
      await approve(listId, 0);
    }

    const status = await client.query<{ status: string }>(
      "SELECT status::text FROM public.members WHERE id = $1",
      [person.rows[0].id]
    );
    expect(status.rows[0].status).toBe("first_timer");
  }, 180000);

  it("saves non-Sunday headcounts with the caller as entered_by and replaces prior values", async () => {
    const currentDay = await client.query<{ service_date: string }>(
      `SELECT ((clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date - 1)::text AS service_date`
    );
    const serviceId = await addService(currentDay.rows[0].service_date, "midweek");

    await actAs(takerId, () =>
      client.query(
        "SELECT public.attendance_save_headcounts($1, 12, 4, 3)",
        [serviceId]
      )
    );
    await actAs(takerId, () =>
      client.query(
        "SELECT public.attendance_save_headcounts($1, 13, 5, 2)",
        [serviceId]
      )
    );
    const values = await client.query<{
      service_group: string;
      count: number;
      entered_by: string;
    }>(
      `SELECT service_group::text, count, entered_by
         FROM public.headcounts
        WHERE service_id = $1
        ORDER BY service_group`,
      [serviceId]
    );

    expect(values.rows).toEqual([
      { service_group: "adults", count: 13, entered_by: takerId },
      { service_group: "children", count: 2, entered_by: takerId },
      { service_group: "teens", count: 5, entered_by: takerId },
    ]);
    await expectDbCode("23514", () =>
      actAs(takerId, () =>
        client.query(
          "SELECT public.attendance_save_headcounts($1, -1, 0, 0)",
          [serviceId]
        )
      )
    );
    const tomorrow = await client.query<{ date: string }>(
      `SELECT ((clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date + 1)::text AS date`
    );
    const futureServiceId = await addService(tomorrow.rows[0].date, "midweek");
    await expectDbCode("23514", () =>
      actAs(takerId, () =>
        client.query(
          "SELECT public.attendance_save_headcounts($1, 1, 1, 1)",
          [futureServiceId]
        )
      )
    );
  }, 180000);

  it("enforces active-login, role, assignment, and approved-list read boundaries", async () => {
    const date = await pastSunday();
    const serviceId = await addService(date);
    const listId = await addList(serviceId);
    const disabledId = randomUUID();
    await client.query(
      `INSERT INTO auth.users
         (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
       VALUES ($1, 'authenticated', 'authenticated', $2, '{}'::jsonb, '{}'::jsonb, now(), now())`,
      [disabledId, `stage6-disabled-${disabledId}@example.com`]
    );
    await client.query(
      `INSERT INTO public.logins (id, branch_id, full_name, email, active)
       VALUES ($1, $2, 'Stage 6 Disabled Editor', $3, false)`,
      [disabledId, branchId, `stage6-disabled-${disabledId}@example.com`]
    );
    await client.query(
      "INSERT INTO public.login_roles (login_id, role) VALUES ($1, 'editor')",
      [disabledId]
    );

    await expectDbCode("42501", () =>
      actAs(viewerId, () =>
        client.query("SELECT public.attendance_confirm_list($1)", [listId])
      )
    );
    await expectDbCode("42501", () =>
      actAs(otherTakerId, () =>
        client.query("SELECT public.attendance_confirm_list($1)", [listId])
      )
    );
    await expectDbCode("42501", () =>
      actAs(welfareId, () =>
        client.query(
          "SELECT public.attendance_save_headcounts($1, 1, 1, 1)",
          [serviceId]
        )
      )
    );
    await expectDbCode("42501", () =>
      actAs(leaderId, () =>
        client.query(
          "SELECT public.attendance_save_headcounts($1, 1, 1, 1)",
          [serviceId]
        )
      )
    );
    await expectDbCode("42501", () =>
      actAs(disabledId, () =>
        client.query("SELECT public.admin_approve_attendance_list($1, 0)", [listId])
      )
    );
    await expectDbCode("42501", () =>
      actAs(disabledId, () =>
        client.query(
          `SELECT public.attendance_submit_list(
             $1, $2, ARRAY[]::uuid[], $3::timestamptz, NULL
           )`,
          [listId, randomUUID(), finishAtLagosNoon(date)]
        )
      )
    );
    await expectDbCode("42501", () =>
      actAs(otherTakerId, () =>
        client.query(
          `SELECT public.attendance_submit_list(
             $1, $2, ARRAY[]::uuid[], $3::timestamptz, NULL
           )`,
          [listId, randomUUID(), finishAtLagosNoon(date)]
        )
      )
    );
    await expectDbCode("42501", () =>
      actAs(null, () =>
        client.query("SELECT public.attendance_approved_list_people($1)", [listId])
      , "anon")
    );
    await expectDbCode("42501", () =>
      actAs(viewerId, () =>
        client.query(
          `SELECT public.attendance_submit_list(
             $1, $2, ARRAY[]::uuid[], $3::timestamptz, NULL
           )`,
          [listId, randomUUID(), finishAtLagosNoon(date)]
        )
      )
    );

    const submitted = await submit(
      takerId,
      listId,
      randomUUID(),
      [seedMemberId],
      date
    );
    await expectDbCode("42501", () =>
      actAs(takerId, () =>
        client.query(
          "SELECT public.admin_approve_attendance_list($1, $2)",
          [listId, submitted.revision]
        )
      )
    );
    await approve(listId, Number(submitted.revision));
    const approvedRows = await actAs(viewerId, () =>
      client.query(
        "SELECT count(*)::int AS count FROM public.attendance_approved_list_people($1)",
        [listId]
      )
    );
    expect(approvedRows.rows[0].count).toBeGreaterThan(0);
    await expectDbCode("42501", () =>
      actAs(takerId, () =>
        client.query("SELECT public.admin_reopen_attendance_list($1)", [listId])
      )
    );
  }, 180000);

  it("prepares idempotent Sunday lists and denies direct authenticated headcount writes", async () => {
    const dateResult = await client.query<{ service_date: string }>(
      `SELECT (date '2038-01-03' + (
         (7 - EXTRACT(ISODOW FROM date '2038-01-03')::integer) % 7
       ))::text AS service_date`
    );
    const date = dateResult.rows[0].service_date;
    const serviceId = await actAs(editorId, async () => {
      const prepared = await client.query<{ id: string }>(
        "SELECT public.admin_prepare_sunday($1::date) AS id",
        [date]
      );
      return prepared.rows[0].id;
    });
    const secondServiceId = await actAs(editorId, async () => {
      const prepared = await client.query<{ id: string }>(
        "SELECT public.admin_prepare_sunday($1::date) AS id",
        [date]
      );
      return prepared.rows[0].id;
    });
    const listCount = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.attendance_lists WHERE service_id = $1",
      [serviceId]
    );

    expect(secondServiceId).toBe(serviceId);
    expect(listCount.rows[0].count).toBe(3);
    await expectDbCode("42501", () =>
      actAs(viewerId, () =>
        client.query(
          `INSERT INTO public.headcounts (service_id, service_group, count)
           VALUES ($1, 'adults', 1)`,
          [serviceId]
        )
      )
    );
  }, 180000);
});
