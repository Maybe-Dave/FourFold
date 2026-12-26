import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

let setupClient: Client;
let viewerId: string;

async function loginId(email: string): Promise<string> {
  const result = await setupClient.query<{ id: string }>(
    "SELECT id FROM public.logins WHERE lower(email) = $1 AND active",
    [email]
  );
  if (!result.rows[0]) throw new Error(`Missing active seeded login ${email}.`);
  return result.rows[0].id;
}

async function scalar(sql: string): Promise<number> {
  const result = await setupClient.query<{ n: string }>(sql);
  return Number(result.rows[0].n);
}

async function actAs(
  client: Client,
  asLoginId: string,
  operation: () => Promise<void>
): Promise<void> {
  const savepoint = `dash_identity_${randomUUID().replaceAll("-", "")}`;
  await client.query(`SAVEPOINT ${savepoint}`);
  try {
    await client.query("SET LOCAL ROLE authenticated");
    await client.query(
      `SELECT
         set_config('request.jwt.claim.sub', $1, true),
         set_config('request.jwt.claim.role', 'authenticated', true),
         set_config('request.jwt.claims', $2, true)`,
      [asLoginId, JSON.stringify({ role: "authenticated", sub: asLoginId })]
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

describe("Stage 10 dashboard figures", () => {
  beforeAll(async () => {
    const env = loadSeedEnv({ requireAdmin: false });
    setupClient = await connectSeedDb(env);
    viewerId = await loginId("viewer1@example.com");
  });

  afterAll(async () => {
    if (setupClient) await setupClient.end();
  });

  it("gives any login the headline numbers and the last two Sundays", async () => {
    await setupClient.query("BEGIN");
    try {
      const expectedMembers = await scalar(
        "SELECT count(*) AS n FROM public.members WHERE status = 'member'"
      );
      await actAs(setupClient, viewerId, async () => {
        const row = await setupClient.query<{ overview: Record<string, unknown> }>(
          "SELECT public.dashboard_overview() AS overview"
        );
        const o = row.rows[0].overview;
        expect(o.total_members).toBe(expectedMembers);
        expect(Array.isArray(o.sundays)).toBe(true);
        expect((o.sundays as unknown[]).length).toBe(2);
        const last = (o.sundays as Array<Record<string, number>>)[0];
        expect(last.total).toBe(last.adults + last.teens + last.children);
      });
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });

  it("returns the Sunday trend in date order, newest last", async () => {
    await setupClient.query("BEGIN");
    try {
      await actAs(setupClient, viewerId, async () => {
        const rows = await setupClient.query<{ service_date: string; total: number }>(
          "SELECT service_date, total FROM public.dashboard_sunday_trend(12)"
        );
        expect(rows.rows.length).toBeGreaterThan(0);
        expect(rows.rows.length).toBeLessThanOrEqual(12);
        const times = rows.rows.map((r) => new Date(r.service_date).getTime());
        const ascending = times.every((t, i) => i === 0 || t >= times[i - 1]);
        expect(ascending).toBe(true);
      });
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });

  it("breaks the latest Sunday down by unit, with present never above members", async () => {
    await setupClient.query("BEGIN");
    try {
      const unitCount = await scalar("SELECT count(*) AS n FROM public.units");
      await actAs(setupClient, viewerId, async () => {
        const rows = await setupClient.query<{
          present: number;
          members: number;
          percent: number;
        }>("SELECT present, members, percent FROM public.dashboard_attendance_by_unit()");
        expect(rows.rows.length).toBe(unitCount);
        for (const r of rows.rows) {
          expect(r.present).toBeLessThanOrEqual(r.members);
          expect(r.percent).toBeGreaterThanOrEqual(0);
          expect(r.percent).toBeLessThanOrEqual(100);
        }
      });
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });

  it("breaks the latest Sunday down by active department", async () => {
    await setupClient.query("BEGIN");
    try {
      const deptCount = await scalar(
        "SELECT count(*) AS n FROM public.departments WHERE active"
      );
      await actAs(setupClient, viewerId, async () => {
        const rows = await setupClient.query<{ present: number; members: number }>(
          "SELECT present, members FROM public.dashboard_attendance_by_department()"
        );
        expect(rows.rows.length).toBe(deptCount);
        for (const r of rows.rows) {
          expect(r.present).toBeLessThanOrEqual(r.members);
        }
      });
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });

  it("lists this week's birthdays, anniversaries and duties", async () => {
    await setupClient.query("BEGIN");
    try {
      await actAs(setupClient, viewerId, async () => {
        const row = await setupClient.query<{ week: Record<string, unknown> }>(
          "SELECT public.dashboard_this_week() AS week"
        );
        const w = row.rows[0].week;
        expect(Array.isArray(w.birthdays)).toBe(true);
        expect(Array.isArray(w.anniversaries)).toBe(true);
        expect(Array.isArray(w.duties)).toBe(true);
      });
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });
});
