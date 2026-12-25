import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildSeedDataset,
  SEED_LOGIN_EMAILS,
  TEST_PEOPLE,
} from "../../scripts/lib/seed-data";
import {
  connectSeedDb,
  loadSeedEnv,
  restoreSeededMembers,
} from "../../scripts/lib/seed-db";

describe("FourFold Stage 3 dummy data", () => {
  let client: Client;
  let hasSeedData = false;
  const seedDataset = buildSeedDataset();
  const seedMembers = seedDataset.members;
  const seedMemberIds = seedMembers.map((member) => member.id);
  const seedServiceIds = seedDataset.services.map((service) => service.id);
  const seedListIds = seedDataset.attendanceLists.map((list) => list.id);

  beforeAll(async () => {
    const env = loadSeedEnv({ requireAdmin: false });
    client = await connectSeedDb(env);

    const check = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.members WHERE id = ANY($1::uuid[])",
      [seedMemberIds]
    );
    hasSeedData = Number(check.rows[0].count) > 0;
  });

  afterAll(async () => {
    if (client) {
      await client.end();
    }
  });

  it("verifies seeded people, login, service, attendance, title, department, and anniversary counts", async (ctx) => {
    if (!hasSeedData) {
      ctx.skip("Dummy data is not loaded; run npm run seed:dev first.");
    }

    const totalPeople = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.members WHERE id = ANY($1::uuid[])",
      [seedMemberIds]
    );
    expect(totalPeople.rows[0].count).toBe(300);

    const byUnit = await client.query<{ name: string; count: number }>(
      `SELECT u.name, count(m.id)::int AS count
         FROM public.units AS u
         LEFT JOIN public.members AS m
           ON m.unit_id = u.id
          AND m.id = ANY($1::uuid[])
        GROUP BY u.name
        ORDER BY u.name`,
      [seedMemberIds]
    );
    expect(byUnit.rows).toEqual([
      { name: "Children", count: 60 },
      { name: "Men", count: 50 },
      { name: "Teenagers", count: 50 },
      { name: "Women", count: 60 },
      { name: "Youth", count: 80 },
    ]);

    const byStatus = await client.query<{ status: string; count: number }>(
      `SELECT status::text, count(*)::int AS count
         FROM public.members
        WHERE id = ANY($1::uuid[])
        GROUP BY status
        ORDER BY status`,
      [seedMemberIds]
    );
    expect(byStatus.rows).toEqual([
      { status: "first_timer", count: 10 },
      { status: "inactive", count: 5 },
      { status: "member", count: 285 },
    ]);

    const inactiveReasons = await client.query<{
      inactive_reason: string;
      count: number;
    }>(
      `SELECT inactive_reason::text, count(*)::int AS count
         FROM public.members
        WHERE status = 'inactive'
          AND id = ANY($1::uuid[])
        GROUP BY inactive_reason
        ORDER BY inactive_reason`,
      [seedMemberIds]
    );
    expect(inactiveReasons.rows).toEqual([
      { inactive_reason: "moved_away", count: 3 },
      { inactive_reason: "passed_away", count: 2 },
    ]);

    const loginsRes = await client.query<{
      total: number;
      distinct_members: number;
    }>(
      `SELECT
         count(*)::int AS total,
         count(DISTINCT member_id)::int AS distinct_members
       FROM public.logins
       WHERE lower(email) = ANY($1::text[])`,
      [SEED_LOGIN_EMAILS.map((e) => e.toLowerCase())]
    );
    expect(loginsRes.rows[0]).toEqual({ total: 15, distinct_members: 15 });

    const unitLeaders = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.unit_leaders AS ul
         JOIN public.logins AS l ON l.id = ul.login_id
        WHERE lower(l.email) = ANY($1::text[])`,
      [SEED_LOGIN_EMAILS.map((email) => email.toLowerCase())]
    );
    expect(unitLeaders.rows[0].count).toBe(5);

    const services = await client.query<{
      sundays: number;
      others: number;
    }>(
      `SELECT
         count(*) FILTER (WHERE kind = 'sunday')::int AS sundays,
         count(*) FILTER (WHERE kind <> 'sunday')::int AS others
      FROM public.services
      WHERE id = ANY($1::uuid[])`,
      [seedServiceIds]
    );
    expect(services.rows[0]).toEqual({ sundays: 16, others: 8 });

    const lists = await client.query<{ total: number; approved: number }>(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE status = 'approved')::int AS approved
       FROM public.attendance_lists
       WHERE id = ANY($1::uuid[])`,
      [seedListIds]
    );
    expect(lists.rows[0]).toEqual({ total: 48, approved: 48 });

    const marks = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.attendance_marks WHERE list_id = ANY($1::uuid[])",
      [seedListIds]
    );
    expect(marks.rows[0].count).toBe(4620);

    const headcounts = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.headcounts WHERE service_id = ANY($1::uuid[])",
      [seedServiceIds]
    );
    expect(headcounts.rows[0].count).toBe(24);

    const titles = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.titles WHERE member_id = ANY($1::uuid[])",
      [seedMemberIds]
    );
    expect(titles.rows[0].count).toBe(12);

    // Man in Men unit holding a Youth title.
    const crossUnitTitle = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.titles AS t
         JOIN public.members AS m ON m.id = t.member_id
         JOIN public.units AS mu ON mu.id = m.unit_id
         JOIN public.units AS tu ON tu.id = t.unit_id
        WHERE mu.name = 'Men'
          AND m.gender = 'male'
          AND tu.name = 'Youth'
          AND m.id = ANY($1::uuid[])`,
      [seedMemberIds]
    );
    expect(crossUnitTitle.rows[0].count).toBeGreaterThanOrEqual(1);

    const anniversaries = await client.query<{
      total: number;
      outside_adult_units: number;
    }>(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE u.name NOT IN ('Men', 'Women'))::int AS outside_adult_units
       FROM public.special_dates AS sd
       JOIN public.members AS m ON m.id = sd.member_id
       JOIN public.units AS u ON u.id = m.unit_id
       WHERE sd.kind = 'wedding_anniversary'
         AND m.id = ANY($1::uuid[])`,
      [seedMemberIds]
    );
    expect(anniversaries.rows[0]).toEqual({ total: 40, outside_adult_units: 0 });

    const byDept = await client.query<{ name: string; count: number }>(
      `SELECT d.name, count(md.id)::int AS count
         FROM public.departments AS d
         LEFT JOIN public.member_departments AS md
           ON md.department_id = d.id
          AND md.member_id = ANY($1::uuid[])
        GROUP BY d.name`,
      [seedMemberIds]
    );
    expect(byDept.rows).toHaveLength(5);
    for (const row of byDept.rows) {
      expect(row.count, `Department ${row.name}`).toBeGreaterThanOrEqual(10);
    }

    const childDepts = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.member_departments AS md
         JOIN public.members AS m ON m.id = md.member_id
         JOIN public.units AS u ON u.id = m.unit_id
        WHERE u.name = 'Children'
          AND m.id = ANY($1::uuid[])`,
      [seedMemberIds]
    );
    expect(childDepts.rows[0].count).toBe(0);

    const sharedPhones = await client.query<{ pairs: number }>(
      `SELECT count(*)::int AS pairs
         FROM (
           SELECT phone
             FROM public.members
            WHERE phone_owner = 'parent'
              AND id = ANY($1::uuid[])
            GROUP BY phone
           HAVING count(*) >= 2
         ) AS s`,
      [seedMemberIds]
    );
    expect(sharedPhones.rows[0].pairs).toBeGreaterThanOrEqual(10);
  });

  it("verifies exact attendance strings for all 12 test people", async (ctx) => {
    if (!hasSeedData) {
      ctx.skip("Dummy data is not loaded; run npm run seed:dev first.");
    }

    const res = await client.query<{ full_name: string; pattern: string }>(
      `SELECT
         m.full_name,
         COALESCE(string_agg(CASE WHEN am.present THEN 'P' ELSE 'A' END, '' ORDER BY s.service_date), '') AS pattern
       FROM public.members AS m
       LEFT JOIN public.attendance_marks AS am
         ON am.member_id = m.id
        AND am.list_id = ANY($2::uuid[])
       LEFT JOIN public.attendance_lists AS al ON al.id = am.list_id
       LEFT JOIN public.services AS s ON s.id = al.service_id
       WHERE m.id = ANY($1::uuid[])
       GROUP BY m.full_name`,
      [
        TEST_PEOPLE.map(
          (tp) =>
            seedMembers.find(
              (member) => member.key === `test-person-${tp.number}`
            )!.id
        ),
        seedListIds,
      ]
    );

    const byName = new Map(res.rows.map((r) => [r.full_name, r.pattern]));
    for (const tp of TEST_PEOPLE) {
      expect(byName.get(tp.fullName), tp.fullName).toBe(tp.pattern);
    }
  });

  it("verifies no dummy phone falls outside +234000... and no email falls outside example.com", async (ctx) => {
    if (!hasSeedData) {
      ctx.skip("Dummy data is not loaded; run npm run seed:dev first.");
    }

    const badPhones = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.members WHERE id = ANY($1::uuid[]) AND phone NOT LIKE '+234000%'",
      [seedMemberIds]
    );
    expect(badPhones.rows[0].count).toBe(0);

    const badMemberEmails = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.members WHERE id = ANY($1::uuid[]) AND email IS NOT NULL AND lower(email) NOT LIKE '%@example.com'",
      [seedMemberIds]
    );
    expect(badMemberEmails.rows[0].count).toBe(0);

    const badLoginEmails = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM public.logins AS l
         JOIN public.members AS m ON m.id = l.member_id
        WHERE m.id = ANY($1::uuid[])
          AND m.phone LIKE '+234000%'
          AND lower(l.email) NOT LIKE '%@example.com'`,
      [seedMemberIds]
    );
    expect(badLoginEmails.rows[0].count).toBe(0);
  });

  it("restores seeded member status and became-member date for seed:reset", async (ctx) => {
    if (!hasSeedData) {
      ctx.skip("Dummy data is not loaded; run npm run seed:dev first.");
    }

    const firstTimer = seedMembers.find((member) => member.status === "first_timer");
    if (!firstTimer) throw new Error("Seed dataset has no first timer to verify.");

    await client.query("BEGIN");
    try {
      await client.query(
        `UPDATE public.members
            SET status = 'member',
                inactive_reason = NULL,
                became_member_on = '2026-12-21'
          WHERE id = $1`,
        [firstTimer.id]
      );
      await restoreSeededMembers(client, seedDataset);

      const restored = await client.query<{
        status: string;
        became_member_on: string | null;
      }>(
        "SELECT status::text, became_member_on::text FROM public.members WHERE id = $1",
        [firstTimer.id]
      );
      expect(restored.rows[0]).toEqual({
        status: "first_timer",
        became_member_on: null,
      });
    } finally {
      await client.query("ROLLBACK");
    }
  }, 180000);
});
