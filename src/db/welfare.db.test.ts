import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSeedDataset } from "../../scripts/lib/seed-data";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

const seed = buildSeedDataset();
const targetList = seed.attendanceLists.find(
  (list) => list.serviceDate === "2026-12-20" && list.serviceGroup === "adults"
);
const seededMemberIds = seed.members.map((member) => member.id);
if (!targetList) {
  throw new Error("Missing the seeded adults list for welfare tests.");
}

let setupClient: Client;
let firstClient: Client;
let secondClient: Client;
let welfareId: string;
let editorId: string;
let superAdminId: string;
let branchId: string;
let menUnitId: string;

async function loginId(email: string): Promise<string> {
  const result = await setupClient.query<{ id: string }>(
    "SELECT id FROM public.logins WHERE lower(email) = $1 AND active",
    [email]
  );
  if (!result.rows[0]) throw new Error(`Missing active seeded login ${email}.`);
  return result.rows[0].id;
}

async function actAs(
  client: Client,
  loginId: string,
  operation: () => Promise<void>
): Promise<void> {
  const savepoint = `welfare_identity_${randomUUID().replaceAll("-", "")}`;
  await client.query(`SAVEPOINT ${savepoint}`);
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query(
      `SELECT
         set_config('request.jwt.claim.sub', $1, true),
         set_config('request.jwt.claim.role', 'authenticated', true),
         set_config('request.jwt.claims', $2, true)`,
      [loginId, JSON.stringify({ role: "authenticated", sub: loginId })]
    );
    await operation();
    await client.query("RESET ROLE");
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await client.query(`RELEASE SAVEPOINT ${savepoint}`);
    throw error;
  }
}

async function makeAdultMember(
  client: Client,
  name: string,
  status: "member" | "first_timer" = "member"
): Promise<string> {
  const id = randomUUID();
  const phoneSuffix = Number.parseInt(
    randomUUID().replaceAll("-", "").slice(0, 7),
    16
  )
    .toString()
    .padStart(7, "0");
  await client.query(
    `INSERT INTO public.members
       (id, branch_id, full_name, phone, gender, unit_id, status, first_visit_on)
     VALUES ($1, $2, $3, $4, 'male', $5, $6, '2000-01-02')`,
    [id, branchId, name, `+234000${phoneSuffix}`, menUnitId, status]
  );
  return id;
}

async function closeTransaction(client: Client): Promise<void> {
  await client.query("ROLLBACK");
}

describe("Stage 7 welfare database workflows", () => {
  beforeAll(async () => {
    const env = loadSeedEnv({ requireAdmin: false });
    setupClient = await connectSeedDb(env);
    firstClient = await connectSeedDb(env);
    secondClient = await connectSeedDb(env);
    const branch = await setupClient.query<{ id: string }>(
      "SELECT id FROM public.branches WHERE name = 'Main Branch' AND active LIMIT 1"
    );
    if (!branch.rows[0]) throw new Error("Missing active Main Branch.");
    branchId = branch.rows[0].id;
    const men = await setupClient.query<{ id: string }>(
      "SELECT id FROM public.units WHERE branch_id = $1 AND name = 'Men'",
      [branchId]
    );
    if (!men.rows[0]) throw new Error("Missing the seeded Men unit.");
    menUnitId = men.rows[0].id;
    welfareId = await loginId("welfare1@example.com");
    editorId = await loginId("editor1@example.com");
    superAdminId = await loginId("superadmin1@example.com");
  });

  afterAll(async () => {
    if (secondClient) await secondClient.end();
    if (firstClient) await firstClient.end();
    if (setupClient) await setupClient.end();
  });

  it("recomputes current suggestions without auth and retains only referenced stale rows", async () => {
    await setupClient.query("BEGIN");
    try {
      await setupClient.query(
        "UPDATE public.settings SET check_in_missed = 1, max_suggestions = 500 WHERE branch_id = $1",
        [branchId]
      );
      const newMemberId = await makeAdultMember(
        setupClient,
        `Welfare lifecycle ${randomUUID()}`,
        "first_timer"
      );
      const presentMemberId = await makeAdultMember(
        setupClient,
        `Welfare present ${randomUUID()}`
      );

      await setupClient.query(
        `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
         VALUES ($1, $2, false, $3), ($1, $4, true, $3)`,
        [targetList.id, newMemberId, menUnitId, presentMemberId]
      );
      await setupClient.query(
        `INSERT INTO public.absence_suggestions
           (list_id, member_id, category, missed_in_a_row, attended_before, sundays_before, rank, is_current)
         VALUES ($1, $2, 'urgent', 3, 5, 8, 1, true)`,
        [targetList.id, presentMemberId]
      );

      await setupClient.query(
        `SELECT private.recompute_absence_suggestions(
           $1::uuid, '2026-12-21T12:00:00Z'::timestamptz
         )`,
        [targetList.id]
      );
      const created = await setupClient.query<{
        category: string;
        is_current: boolean;
      }>(
        `SELECT category::text, is_current
           FROM public.absence_suggestions
          WHERE list_id = $1 AND member_id = $2`,
        [targetList.id, newMemberId]
      );
      expect(created.rows).toEqual([{ category: "new", is_current: true }]);

      const suggestion = await setupClient.query<{ id: string }>(
        `SELECT id FROM public.absence_suggestions
          WHERE list_id = $1 AND member_id = $2`,
        [targetList.id, newMemberId]
      );
      await setupClient.query(
        `INSERT INTO public.follow_ups
           (member_id, suggestion_id, source_list_id, taken_by, taken_at)
         VALUES ($1, $2, $3, $4, now())`,
        [newMemberId, suggestion.rows[0].id, targetList.id, welfareId]
      );
      await setupClient.query(
        `UPDATE public.attendance_marks
            SET present = true
          WHERE list_id = $1 AND member_id = $2`,
        [targetList.id, newMemberId]
      );
      await setupClient.query(
        `SELECT private.recompute_absence_suggestions(
           $1::uuid, '2026-12-21T12:00:00Z'::timestamptz
         )`,
        [targetList.id]
      );

      const retired = await setupClient.query<{
        is_current: boolean;
        rank: number | null;
      }>(
        `SELECT is_current, rank FROM public.absence_suggestions
          WHERE list_id = $1 AND member_id = $2`,
        [targetList.id, newMemberId]
      );
      expect(retired.rows).toEqual([{ is_current: false, rank: null }]);
      const removed = await setupClient.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.absence_suggestions
          WHERE list_id = $1 AND member_id = $2`,
        [targetList.id, presentMemberId]
      );
      expect(removed.rows[0].count).toBe("0");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("corrects results without changing contacted_at and applies the no-answer rest exception", async () => {
    await setupClient.query("BEGIN");
    try {
      await setupClient.query(
        "UPDATE public.settings SET max_suggestions = 500 WHERE branch_id = $1",
        [branchId]
      );
      const memberId = await makeAdultMember(setupClient, `Welfare rest ${randomUUID()}`);
      const adultLists = seed.attendanceLists
        .filter((list) => list.serviceGroup === "adults" && list.serviceDate <= "2026-12-20")
        .sort((left, right) => left.serviceDate.localeCompare(right.serviceDate));
      const marks = adultLists.map((list, index) => ({
        listId: list.id,
        present: index < adultLists.length - 3,
      }));
      await setupClient.query(
        `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
         SELECT mark.list_id, $1, mark.present, $3
           FROM unnest($2::uuid[], $4::boolean[]) AS mark(list_id, present)`,
        [
          memberId,
          marks.map((mark) => mark.listId),
          menUnitId,
          marks.map((mark) => mark.present),
        ]
      );
      const previousList = adultLists[adultLists.length - 2];
      if (!previousList) throw new Error("Missing the previous seeded adults list.");
      const contactedAt = "2026-12-25T10:00:00Z";
      const followUpId = randomUUID();
      await setupClient.query(
        `INSERT INTO public.follow_ups
           (id, member_id, source_list_id, taken_by, taken_at, result, contacted_at)
         VALUES ($1, $2, $3, $4, $5, 'reached', $6)`,
        [followUpId, memberId, previousList.id, welfareId, contactedAt, contactedAt]
      );
      await setupClient.query(
        `SELECT private.recompute_absence_suggestions(
           $1::uuid, '2026-12-30T12:00:00Z'::timestamptz
         )`,
        [targetList.id]
      );
      const resting = await setupClient.query<{ rank: number | null }>(
        `SELECT rank FROM public.absence_suggestions
          WHERE list_id = $1 AND member_id = $2 AND is_current`,
        [targetList.id, memberId]
      );
      expect(resting.rows[0]?.rank).toBeNull();

      await actAs(setupClient, welfareId, async () => {
        await setupClient.query(
          `SELECT public.welfare_record_follow_up_result(
             $1, 'no_answer', 0
           )`,
          [followUpId]
        );
      });
      await setupClient.query(
        `SELECT private.recompute_absence_suggestions(
           $1::uuid, '2026-12-30T12:00:00Z'::timestamptz
         )`,
        [targetList.id]
      );
      const afterNoAnswer = await setupClient.query<{
        rank: number | null;
        contacted_at: Date;
      }>(
        `SELECT suggestion.rank, follow_up.contacted_at
           FROM public.absence_suggestions AS suggestion
           JOIN public.follow_ups AS follow_up ON follow_up.member_id = suggestion.member_id
          WHERE suggestion.list_id = $1
            AND suggestion.member_id = $2
            AND suggestion.is_current`,
        [targetList.id, memberId]
      );
      expect(afterNoAnswer.rows[0]?.rank).not.toBeNull();
      expect(afterNoAnswer.rows[0]?.contacted_at.toISOString()).toBe(
        new Date(contactedAt).toISOString()
      );

      await actAs(setupClient, welfareId, async () => {
        await setupClient.query(
          `SELECT public.welfare_record_follow_up_result(
             $1, 'reached', 1
           )`,
          [followUpId]
        );
      });
      const corrected = await setupClient.query<{ contacted_at: Date }>(
        "SELECT contacted_at FROM public.follow_ups WHERE id = $1",
        [followUpId]
      );
      expect(corrected.rows[0]?.contacted_at.toISOString()).toBe(
        new Date(contactedAt).toISOString()
      );
      await setupClient.query("SAVEPOINT result_closed_release");
      try {
        await actAs(setupClient, welfareId, async () => {
          await setupClient.query(
            "SELECT public.welfare_release_follow_up($1, 2)",
            [followUpId]
          );
        });
        throw new Error("A follow-up with a result was unexpectedly released.");
      } catch (error) {
        expect(error).toMatchObject({ code: "FF409" });
        await setupClient.query("ROLLBACK TO SAVEPOINT result_closed_release");
      }
      await setupClient.query("RELEASE SAVEPOINT result_closed_release");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("serializes concurrent actions on the same follow-up", async () => {
    const member = await setupClient.query<{ member_id: string }>(
      `SELECT am.member_id
         FROM public.attendance_marks AS am
         JOIN public.members AS m ON m.id = am.member_id
        WHERE am.list_id = $1
          AND NOT am.present
          AND m.status <> 'inactive'
          AND NOT EXISTS (
            SELECT 1 FROM public.follow_ups AS f
             WHERE f.member_id = am.member_id
               AND f.released_at IS NULL
               AND f.result IS NULL
          )
        ORDER BY m.id
        LIMIT 1`,
      [targetList.id]
    );
    if (!member.rows[0]) throw new Error("No eligible absent member for concurrency test.");
    const followUpId = randomUUID();
    await setupClient.query(
      `INSERT INTO public.follow_ups
         (id, member_id, suggestion_id, source_list_id, taken_by, taken_at)
       VALUES ($1, $2, NULL, $3, $4, now())`,
      [followUpId, member.rows[0].member_id, targetList.id, welfareId]
    );

    async function release(client: Client): Promise<string> {
      await client.query("BEGIN");
      try {
        await client.query("SET LOCAL lock_timeout = '5s'");
        const code = "released";
        await actAs(client, welfareId, async () => {
          await client.query(
            "SELECT public.welfare_release_follow_up($1, 0)",
            [followUpId]
          );
        });
        await client.query("COMMIT");
        return code;
      } catch (error) {
        await client.query("ROLLBACK");
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "FF409"
        ) {
          return "stale";
        }
        throw error;
      }
    }

    try {
      const outcomes = await Promise.all([
        release(firstClient),
        release(secondClient),
      ]);
      expect(outcomes.sort()).toEqual(["released", "stale"]);
    } finally {
      await setupClient.query("DELETE FROM public.follow_ups WHERE id = $1", [
        followUpId,
      ]);
    }
  }, 30000);

  it("keeps the previous approved list visible with the reopened date", async () => {
    await setupClient.query("BEGIN");
    try {
      const latest = await setupClient.query<{
        branch_id: string;
        service_date: string;
      }>(
        `SELECT s.branch_id, s.service_date::text
           FROM public.services AS s
           JOIN public.attendance_lists AS al ON al.service_id = s.id
          WHERE s.kind = 'sunday'
            AND al.service_group = 'adults'
            AND al.status = 'approved'
          ORDER BY s.service_date DESC
          LIMIT 1`
      );
      if (!latest.rows[0]) throw new Error("No approved adult list is available.");
      const nextDate = await setupClient.query<{ service_date: string }>(
        `SELECT candidate::date::text AS service_date
           FROM generate_series(
             (SELECT max(service_date) FROM public.services WHERE branch_id = $1 AND kind = 'sunday') + 1,
             (SELECT max(service_date) FROM public.services WHERE branch_id = $1 AND kind = 'sunday') + 520,
             interval '1 day'
           ) AS days(candidate)
          WHERE extract(isodow FROM candidate) = 7
            AND NOT EXISTS (
              SELECT 1 FROM public.services AS service
               WHERE service.branch_id = $1
                 AND service.kind = 'sunday'
                 AND service.service_date = candidate::date
            )
          ORDER BY candidate
          LIMIT 1`,
        [latest.rows[0].branch_id]
      );
      if (!nextDate.rows[0]) throw new Error("Could not find an unused Sunday.");
      const serviceId = randomUUID();
      const listId = randomUUID();
      await setupClient.query(
        `INSERT INTO public.services (id, branch_id, kind, service_date, name)
         VALUES ($1, $2, 'sunday', $3, 'Welfare reopened-list test')`,
        [serviceId, latest.rows[0].branch_id, nextDate.rows[0].service_date]
      );
      await setupClient.query(
        `INSERT INTO public.attendance_lists
           (id, service_id, service_group, status, approved_by, approved_at)
         VALUES ($1, $2, 'adults', 'approved', $3, now())`,
        [listId, serviceId, superAdminId]
      );
      await actAs(setupClient, superAdminId, async () => {
        await setupClient.query(
          "SELECT public.admin_reopen_attendance_list($1)",
          [listId]
        );
      });
      let latestResult: {
        service_date: string;
        reopened_date: string | null;
      }[] = [];
      await actAs(setupClient, welfareId, async () => {
        const result = await setupClient.query<{
          service_date: string;
          reopened_date: string | null;
        }>(
          "SELECT service_date::text, reopened_date::text FROM public.welfare_latest_list('adults')"
        );
        latestResult = result.rows;
      });
      expect(latestResult[0]?.service_date).toBe(latest.rows[0].service_date);
      expect(latestResult[0]?.reopened_date).toBe(nextDate.rows[0].service_date);
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("approves the seeded adults workload in under two seconds", async () => {
    await setupClient.query("BEGIN");
    try {
      const branch = await setupClient.query<{ id: string }>(
        "SELECT id FROM public.branches WHERE name = 'Main Branch' AND active LIMIT 1"
      );
      const sunday = await setupClient.query<{ service_date: string }>(
        `SELECT candidate::date::text AS service_date
           FROM generate_series(
             (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date + 1,
             (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date + 520,
             interval '1 day'
           ) AS days(candidate)
          WHERE extract(isodow FROM candidate) = 7
            AND NOT EXISTS (
              SELECT 1 FROM public.services AS service
               WHERE service.branch_id = $1
                 AND service.kind = 'sunday'
                 AND service.service_date = candidate::date
            )
          ORDER BY candidate
          LIMIT 1`,
        [branch.rows[0].id]
      );
      if (!sunday.rows[0]) throw new Error("Could not find an unused Sunday.");
      const serviceId = randomUUID();
      const listId = randomUUID();
      await setupClient.query(
        `INSERT INTO public.services (id, branch_id, kind, service_date, name)
         VALUES ($1, $2, 'sunday', $3, 'Welfare approval benchmark')`,
        [serviceId, branch.rows[0].id, sunday.rows[0].service_date]
      );
      await setupClient.query(
        `INSERT INTO public.attendance_lists
           (id, service_id, service_group, status, taker_id, submitted_at, received_at)
         VALUES ($1, $2, 'adults', 'submitted', $3, now(), now())`,
        [listId, serviceId, welfareId]
      );
      await setupClient.query(
        `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
         SELECT $1, m.id, true, m.unit_id
           FROM public.members AS m
           JOIN public.units AS u ON u.id = m.unit_id
          WHERE m.id = ANY($2::uuid[])
            AND m.status <> 'inactive'
            AND u.service_group = 'adults'`,
        [listId, seededMemberIds]
      );
      await actAs(setupClient, editorId, async () => {
        const startedAt = performance.now();
        await setupClient.query(
          "SELECT public.admin_approve_attendance_list($1, 0)",
          [listId]
        );
        const elapsedMs = performance.now() - startedAt;
        console.log(`Seeded adults approval: ${elapsedMs.toFixed(1)} ms`);
        expect(elapsedMs).toBeLessThan(2000);
      });
    } finally {
      await closeTransaction(setupClient);
    }
  }, 30000);

  it("adds a private note without changing the follow-up a unit leader can read", async () => {
    await setupClient.query("BEGIN");
    try {
      const memberId = await makeAdultMember(
        setupClient,
        `Welfare note ${randomUUID()}`
      );
      const followUpId = randomUUID();
      await setupClient.query(
        `INSERT INTO public.follow_ups
           (id, member_id, source_list_id, taken_by, taken_at)
         VALUES ($1, $2, $3, $4, now())`,
        [followUpId, memberId, targetList.id, welfareId]
      );
      const before = await setupClient.query<{ snapshot: unknown }>(
        "SELECT to_jsonb(f.*) AS snapshot FROM public.follow_ups AS f WHERE f.id = $1",
        [followUpId]
      );
      await actAs(setupClient, welfareId, async () => {
        await setupClient.query(
          "SELECT public.welfare_add_follow_up_note($1, 'Called, will visit Sunday.')",
          [followUpId]
        );
      });
      const after = await setupClient.query<{ snapshot: unknown }>(
        "SELECT to_jsonb(f.*) AS snapshot FROM public.follow_ups AS f WHERE f.id = $1",
        [followUpId]
      );
      // The follow_ups row (revision, updated_at, everything) stays byte-identical,
      // so a unit leader who can read follow_ups cannot detect that a note exists.
      expect(after.rows[0]?.snapshot).toEqual(before.rows[0]?.snapshot);
      const notes = await setupClient.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM public.follow_up_notes WHERE follow_up_id = $1",
        [followUpId]
      );
      expect(notes.rows[0]?.count).toBe("1");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("lists absentees with their latest result and no structure mismatch", async () => {
    await setupClient.query("BEGIN");
    try {
      const memberId = await makeAdultMember(
        setupClient,
        `Welfare absentee ${randomUUID()}`
      );
      await setupClient.query(
        `INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
         VALUES ($1, $2, false, $3)`,
        [targetList.id, memberId, menUnitId]
      );
      // A completed follow-up from this very list must surface in the result columns.
      await setupClient.query(
        `INSERT INTO public.follow_ups
           (id, member_id, source_list_id, taken_by, taken_at, result, contacted_at)
         VALUES ($1, $2, $3, $4, now(), 'reached', '2026-12-22T09:00:00Z')`,
        [randomUUID(), memberId, targetList.id, welfareId]
      );
      let rows: Array<{
        member_id: string;
        result: string | null;
        result_recorded_by_name: string | null;
      }> = [];
      await actAs(setupClient, welfareId, async () => {
        const result = await setupClient.query<{
          member_id: string;
          result: string | null;
          result_recorded_by_name: string | null;
        }>(
          `SELECT member_id, result, result_recorded_by_name
             FROM public.welfare_list_absentees($1, NULL)`,
          [targetList.id]
        );
        rows = result.rows;
      });
      const mine = rows.find((entry) => entry.member_id === memberId);
      expect(mine?.result).toBe("reached");
    } finally {
      await closeTransaction(setupClient);
    }
  });
});
