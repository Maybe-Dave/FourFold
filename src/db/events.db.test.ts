import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

let setupClient: Client;
let branchId: string;
let editorId: string;
let viewerId: string;
let viewerUnitId: string;
let otherUnitId: string;
let choirDepartmentId: string;

const FUTURE_START = "2027-02-01 10:00:00";
const FUTURE_END = "2027-02-01 12:00:00";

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
  asLoginId: string,
  operation: () => Promise<void>
): Promise<void> {
  const savepoint = `events_identity_${randomUUID().replaceAll("-", "")}`;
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

async function closeTransaction(client: Client): Promise<void> {
  await client.query("ROLLBACK");
}

describe("Stage 8 events database workflows", () => {
  beforeAll(async () => {
    const env = loadSeedEnv({ requireAdmin: false });
    setupClient = await connectSeedDb(env);
    const branch = await setupClient.query<{ id: string }>(
      "SELECT id FROM public.branches WHERE name = 'Main Branch' AND active LIMIT 1"
    );
    if (!branch.rows[0]) throw new Error("Missing active Main Branch.");
    branchId = branch.rows[0].id;
    editorId = await loginId("editor1@example.com");
    viewerId = await loginId("viewer1@example.com");

    const viewerUnit = await setupClient.query<{ unit_id: string }>(
      `SELECT m.unit_id
         FROM public.logins AS l
         JOIN public.members AS m ON m.id = l.member_id
        WHERE l.id = $1`,
      [viewerId]
    );
    if (!viewerUnit.rows[0]) throw new Error("Viewer login has no member unit.");
    viewerUnitId = viewerUnit.rows[0].unit_id;

    const other = await setupClient.query<{ id: string }>(
      "SELECT id FROM public.units WHERE branch_id = $1 AND id <> $2 LIMIT 1",
      [branchId, viewerUnitId]
    );
    if (!other.rows[0]) throw new Error("Need a second unit for the targeting test.");
    otherUnitId = other.rows[0].id;

    const choir = await setupClient.query<{ id: string }>(
      "SELECT id FROM public.departments WHERE branch_id = $1 AND name = 'Choir'",
      [branchId]
    );
    if (!choir.rows[0]) throw new Error("Missing the Choir department.");
    choirDepartmentId = choir.rows[0].id;
  });

  afterAll(async () => {
    if (setupClient) await setupClient.end();
  });

  it("creates an event for everyone with a login", async () => {
    await setupClient.query("BEGIN");
    try {
      let eventId = "";
      await actAs(setupClient, editorId, async () => {
        const created = await setupClient.query<{ result: { code: string; event_id: string } }>(
          `SELECT public.admin_create_event(
             $1, $2, $3, $4::timestamp, $5::timestamp, $6, $7::uuid[], $8::uuid[]
           ) AS result`,
          ["Harvest service", "Bring a friend", "Main hall", FUTURE_START, FUTURE_END, true, [], []]
        );
        expect(created.rows[0].result.code).toBe("created");
        eventId = created.rows[0].result.event_id;
      });

      const event = await setupClient.query<{ for_everyone: boolean; audiences: string }>(
        `SELECT e.for_everyone,
                (SELECT count(*)::text FROM public.event_audiences ea WHERE ea.event_id = e.id) AS audiences
           FROM public.events AS e WHERE e.id = $1`,
        [eventId]
      );
      expect(event.rows[0].for_everyone).toBe(true);
      expect(event.rows[0].audiences).toBe("0");

      // A plain viewer sees an everyone event.
      await actAs(setupClient, viewerId, async () => {
        const mine = await setupClient.query<{ id: string }>(
          "SELECT id FROM public.events_for_me() WHERE id = $1",
          [eventId]
        );
        expect(mine.rows.length).toBe(1);
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("creates an event for chosen units and departments", async () => {
    await setupClient.query("BEGIN");
    try {
      let eventId = "";
      await actAs(setupClient, editorId, async () => {
        const created = await setupClient.query<{ result: { code: string; event_id: string } }>(
          `SELECT public.admin_create_event(
             $1, $2, $3, $4::timestamp, $5::timestamp, $6, $7::uuid[], $8::uuid[]
           ) AS result`,
          ["Choir rehearsal", null, "Choir room", FUTURE_START, null, false, [otherUnitId], [choirDepartmentId]]
        );
        expect(created.rows[0].result.code).toBe("created");
        eventId = created.rows[0].result.event_id;
      });

      const audiences = await setupClient.query<{ unit_count: string; dept_count: string }>(
        `SELECT
           count(*) FILTER (WHERE unit_id IS NOT NULL)::text AS unit_count,
           count(*) FILTER (WHERE department_id IS NOT NULL)::text AS dept_count
         FROM public.event_audiences WHERE event_id = $1`,
        [eventId]
      );
      expect(audiences.rows[0].unit_count).toBe("1");
      expect(audiences.rows[0].dept_count).toBe("1");

      // The editor's management list reports the two audiences.
      await actAs(setupClient, editorId, async () => {
        const listed = await setupClient.query<{ audiences: Array<{ type: string; name: string }> }>(
          "SELECT audiences FROM public.admin_events_list() WHERE id = $1",
          [eventId]
        );
        expect(listed.rows[0].audiences.length).toBe(2);
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("refuses an event that is neither for everyone nor targeted", async () => {
    await setupClient.query("BEGIN");
    try {
      await actAs(setupClient, editorId, async () => {
        const result = await setupClient.query<{ result: { code: string } }>(
          `SELECT public.admin_create_event(
             $1, $2, $3, $4::timestamp, $5::timestamp, $6, $7::uuid[], $8::uuid[]
           ) AS result`,
          ["Nobody's event", null, null, FUTURE_START, null, false, [], []]
        );
        expect(result.rows[0].result.code).toBe("no_audience");
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("shows a targeted event only to the chosen unit", async () => {
    await setupClient.query("BEGIN");
    try {
      let mineEventId = "";
      let othersEventId = "";
      await actAs(setupClient, editorId, async () => {
        const mine = await setupClient.query<{ result: { event_id: string } }>(
          `SELECT public.admin_create_event($1,$2,$3,$4::timestamp,$5::timestamp,$6,$7::uuid[],$8::uuid[]) AS result`,
          ["For my unit", null, null, FUTURE_START, null, false, [viewerUnitId], []]
        );
        mineEventId = mine.rows[0].result.event_id;
        const others = await setupClient.query<{ result: { event_id: string } }>(
          `SELECT public.admin_create_event($1,$2,$3,$4::timestamp,$5::timestamp,$6,$7::uuid[],$8::uuid[]) AS result`,
          ["For another unit", null, null, FUTURE_START, null, false, [otherUnitId], []]
        );
        othersEventId = others.rows[0].result.event_id;
      });

      await actAs(setupClient, viewerId, async () => {
        const visible = await setupClient.query<{ id: string }>(
          "SELECT id FROM public.events_for_me() WHERE id = ANY($1)",
          [[mineEventId, othersEventId]]
        );
        const ids = visible.rows.map((row) => row.id);
        expect(ids).toContain(mineEventId);
        expect(ids).not.toContain(othersEventId);
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("refuses a viewer who tries to create an event", async () => {
    await setupClient.query("BEGIN");
    try {
      await expect(
        actAs(setupClient, viewerId, async () => {
          await setupClient.query(
            `SELECT public.admin_create_event($1,$2,$3,$4::timestamp,$5::timestamp,$6,$7::uuid[],$8::uuid[])`,
            ["Sneaky event", null, null, FUTURE_START, null, true, [], []]
          );
        })
      ).rejects.toThrow(/Active editor|insufficient_privilege/i);
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("cancels an event so it drops out of everyone's list", async () => {
    await setupClient.query("BEGIN");
    try {
      let eventId = "";
      await actAs(setupClient, editorId, async () => {
        const created = await setupClient.query<{ result: { event_id: string } }>(
          `SELECT public.admin_create_event($1,$2,$3,$4::timestamp,$5::timestamp,$6,$7::uuid[],$8::uuid[]) AS result`,
          ["Postponed event", null, null, FUTURE_START, null, true, [], []]
        );
        eventId = created.rows[0].result.event_id;
        const cancelled = await setupClient.query<{ result: { code: string } }>(
          "SELECT public.admin_cancel_event($1) AS result",
          [eventId]
        );
        expect(cancelled.rows[0].result.code).toBe("cancelled");
      });

      await actAs(setupClient, viewerId, async () => {
        const mine = await setupClient.query<{ id: string }>(
          "SELECT id FROM public.events_for_me() WHERE id = $1",
          [eventId]
        );
        expect(mine.rows.length).toBe(0);
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });
});
