import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

let setupClient: Client;
let firstClient: Client | undefined;
let secondClient: Client | undefined;
let seedTakerId: string;

async function newUnusedPastSunday(): Promise<string> {
  const result = await setupClient.query<{ service_date: string }>(
    `WITH local_today AS (
       SELECT (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date AS day
     ),
     candidates AS (
       SELECT (
         day - EXTRACT(ISODOW FROM day)::integer - (weeks.n * 7)
       )::date AS service_date
         FROM local_today
         CROSS JOIN generate_series(104, 260) AS weeks(n)
     )
     SELECT candidates.service_date::text
       FROM candidates
      WHERE NOT EXISTS (
        SELECT 1
          FROM public.services AS s
         WHERE s.kind = 'sunday'
           AND s.service_date = candidates.service_date
      )
      ORDER BY candidates.service_date DESC
      LIMIT 1`
  );
  if (!result.rows[0]) {
    throw new Error("Could not find an unused past Sunday for the concurrency test.");
  }
  return result.rows[0].service_date;
}

async function saveTheSameSubmission(
  connection: Client,
  listId: string,
  submissionId: string,
  serviceDate: string,
  memberId: string
) {
  await connection.query("BEGIN");
  try {
    await connection.query("SET LOCAL lock_timeout = '5s'");
    await connection.query("SET LOCAL ROLE authenticated");
    await connection.query(
      `SELECT
         set_config('request.jwt.claim.sub', $1, true),
         set_config('request.jwt.claim.role', 'authenticated', true),
         set_config('request.jwt.claims', $2, true)`,
      [seedTakerId, JSON.stringify({ role: "authenticated", sub: seedTakerId })]
    );
    const result = await connection.query<{ result: Record<string, unknown> }>(
      `SELECT public.attendance_submit_list(
         $1::uuid, $2::uuid, ARRAY[$3::uuid], $4::timestamptz, NULL
       ) AS result`,
      [listId, submissionId, memberId, `${serviceDate}T11:00:00.000Z`]
    );
    await connection.query("COMMIT");
    return result.rows[0].result;
  } catch (error) {
    await connection.query("ROLLBACK");
    throw error;
  }
}

describe("Stage 6 simultaneous attendance submissions", () => {
  beforeAll(async () => {
    const env = loadSeedEnv({ requireAdmin: false });
    setupClient = await connectSeedDb(env);
    firstClient = await connectSeedDb(env);
    secondClient = await connectSeedDb(env);
    const taker = await setupClient.query<{ id: string }>(
      "SELECT id FROM public.logins WHERE lower(email) = 'taker1@example.com' AND active"
    );
    if (!taker.rows[0]) {
      throw new Error("Seeded attendance concurrency fixtures are missing.");
    }
    seedTakerId = taker.rows[0].id;
  });

  afterAll(async () => {
    if (secondClient) await secondClient.end();
    if (firstClient) await firstClient.end();
    if (setupClient) await setupClient.end();
  });

  it("serializes two identical copies and cleans its own attendance rows", async () => {
    const first = firstClient;
    const second = secondClient;
    if (!first || !second) {
      throw new Error("Concurrency test connections were not initialized.");
    }
    const date = await newUnusedPastSunday();
    const serviceId = randomUUID();
    const listId = randomUUID();
    const submissionId = randomUUID();
    const memberId = randomUUID();
    let serviceCreated = false;
    let listCreated = false;
    let memberCreated = false;
    try {
      const fixture = await setupClient.query<{
        branch_id: string;
        youth_unit_id: string;
      }>(
        `SELECT b.id AS branch_id, u.id AS youth_unit_id
           FROM public.branches AS b
           JOIN public.units AS u ON u.branch_id = b.id
          WHERE b.name = 'Main Branch'
            AND b.active
            AND u.name = 'Youth'
          LIMIT 1`
      );
      if (!fixture.rows[0]) {
        throw new Error("Missing seeded Youth unit for the concurrency test.");
      }
      const phone = `+234000${String(Date.now()).slice(-7)}`;
      await setupClient.query(
        `INSERT INTO public.members
           (id, branch_id, full_name, phone, gender, unit_id, status, first_visit_on)
         VALUES ($1, $2, $3, $4, 'male', $5, 'first_timer', '2000-01-02')`,
        [
          memberId,
          fixture.rows[0].branch_id,
          `Made-up concurrent person ${randomUUID()}`,
          phone,
          fixture.rows[0].youth_unit_id,
        ]
      );
      memberCreated = true;
      await setupClient.query(
        `INSERT INTO public.services (id, branch_id, kind, service_date, name)
         SELECT $1, id, 'sunday', $2::date, 'Made-up concurrency test'
           FROM public.branches
          WHERE name = 'Main Branch'
            AND active
          LIMIT 1`,
        [serviceId, date]
      );
      serviceCreated = true;
      await setupClient.query(
        `INSERT INTO public.attendance_lists
           (id, service_id, service_group, taker_id, status)
         VALUES ($1, $2, 'adults', $3, 'open')`,
        [listId, serviceId, seedTakerId]
      );
      listCreated = true;

      const outcomes = await Promise.allSettled([
        saveTheSameSubmission(first, listId, submissionId, date, memberId),
        saveTheSameSubmission(second, listId, submissionId, date, memberId),
      ]);
      const failed = outcomes.find(
        (outcome): outcome is PromiseRejectedResult => outcome.status === "rejected"
      );
      if (failed) throw failed.reason;
      const results = outcomes.map((outcome) => {
        if (outcome.status !== "fulfilled") {
          throw new Error("Both attendance submissions must finish.");
        }
        return outcome.value;
      });
      expect(results.map((result) => result.code).sort()).toEqual([
        "already_saved",
        "saved",
      ]);
      const saved = await setupClient.query<{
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
        [listId, memberId]
      );
      expect(saved.rows[0]).toEqual({
        member_marks: 1,
        present: true,
        revision: 1,
      });
    } finally {
      if (listCreated) {
        await setupClient.query("DELETE FROM public.attendance_marks WHERE list_id = $1", [listId]);
        await setupClient.query("DELETE FROM public.attendance_lists WHERE id = $1", [listId]);
      }
      if (serviceCreated) {
        await setupClient.query("DELETE FROM public.services WHERE id = $1", [serviceId]);
      }
      if (memberCreated) {
        await setupClient.query("DELETE FROM public.members WHERE id = $1", [memberId]);
      }
    }
  }, 180000);
});
