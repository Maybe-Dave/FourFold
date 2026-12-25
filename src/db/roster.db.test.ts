import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

let setupClient: Client;
let branchId: string;
let editorId: string;
let viewerId: string;
let openingPrayerId: string;
let bibleReadingId: string;
let dutyPersonA: string;
let dutyPersonB: string;
let novemberSundayId: string;
let decemberSundayId: string;

async function loginId(email: string): Promise<string> {
  const result = await setupClient.query<{ id: string }>(
    "SELECT id FROM public.logins WHERE lower(email) = $1 AND active",
    [email]
  );
  if (!result.rows[0]) throw new Error(`Missing active seeded login ${email}.`);
  return result.rows[0].id;
}

async function activityId(name: string): Promise<string> {
  const result = await setupClient.query<{ id: string }>(
    "SELECT id FROM public.activities WHERE branch_id = $1 AND name = $2",
    [branchId, name]
  );
  if (!result.rows[0]) throw new Error(`Missing seeded activity ${name}.`);
  return result.rows[0].id;
}

async function sundayServiceId(date: string): Promise<string> {
  const result = await setupClient.query<{ id: string }>(
    "SELECT id FROM public.services WHERE branch_id = $1 AND kind = 'sunday' AND service_date = $2",
    [branchId, date]
  );
  if (!result.rows[0]) throw new Error(`Missing Sunday service on ${date}.`);
  return result.rows[0].id;
}

async function actAs(
  client: Client,
  asLoginId: string,
  operation: () => Promise<void>
): Promise<void> {
  const savepoint = `roster_identity_${randomUUID().replaceAll("-", "")}`;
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

describe("Stage 8 roster database workflows", () => {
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
    openingPrayerId = await activityId("Opening prayer");
    bibleReadingId = await activityId("Bible reading");
    dutyPersonA = await loginId("taker1@example.com");
    dutyPersonB = await loginId("taker2@example.com");
    novemberSundayId = await sundayServiceId("2026-11-01");
    decemberSundayId = await sundayServiceId("2026-12-06");
  });

  afterAll(async () => {
    if (setupClient) await setupClient.end();
  });

  it("adds, changes and removes a duty", async () => {
    await setupClient.query("BEGIN");
    try {
      let entryId = "";

      await actAs(setupClient, editorId, async () => {
        const added = await setupClient.query<{ result: { code: string; entry_id: string } }>(
          "SELECT public.admin_add_roster_entry($1, $2, $3, $4) AS result",
          [decemberSundayId, openingPrayerId, dutyPersonA, "Lead it"]
        );
        expect(added.rows[0].result.code).toBe("added");
        entryId = added.rows[0].result.entry_id;
      });

      const afterAdd = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.roster_entries WHERE service_id = $1",
        [decemberSundayId]
      );
      expect(afterAdd.rows[0].count).toBe("1");

      await actAs(setupClient, editorId, async () => {
        const changed = await setupClient.query<{ result: { code: string } }>(
          "SELECT public.admin_update_roster_entry($1, $2, $3, $4) AS result",
          [entryId, bibleReadingId, dutyPersonB, null]
        );
        expect(changed.rows[0].result.code).toBe("updated");
      });

      const afterChange = await setupClient.query<{
        activity_id: string;
        login_id: string;
        note: string | null;
      }>(
        "SELECT activity_id, login_id, note FROM public.roster_entries WHERE id = $1",
        [entryId]
      );
      expect(afterChange.rows[0].activity_id).toBe(bibleReadingId);
      expect(afterChange.rows[0].login_id).toBe(dutyPersonB);
      expect(afterChange.rows[0].note).toBeNull();

      await actAs(setupClient, editorId, async () => {
        const removed = await setupClient.query<{ result: { code: string } }>(
          "SELECT public.admin_remove_roster_entry($1) AS result",
          [entryId]
        );
        expect(removed.rows[0].result.code).toBe("removed");
      });

      const afterRemove = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.roster_entries WHERE service_id = $1",
        [decemberSundayId]
      );
      expect(afterRemove.rows[0].count).toBe("0");

      // The removal is recorded in the history.
      const audit = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.audit_log WHERE table_name = 'roster_entries' AND record_id = $1 AND action = 'DELETE'",
        [entryId]
      );
      expect(Number(audit.rows[0].count)).toBeGreaterThan(0);
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("refuses to duplicate the same duty for the same person", async () => {
    await setupClient.query("BEGIN");
    try {
      await actAs(setupClient, editorId, async () => {
        const first = await setupClient.query<{ result: { code: string } }>(
          "SELECT public.admin_add_roster_entry($1, $2, $3, $4) AS result",
          [decemberSundayId, openingPrayerId, dutyPersonA, null]
        );
        expect(first.rows[0].result.code).toBe("added");
        const second = await setupClient.query<{ result: { code: string } }>(
          "SELECT public.admin_add_roster_entry($1, $2, $3, $4) AS result",
          [decemberSundayId, openingPrayerId, dutyPersonA, null]
        );
        expect(second.rows[0].result.code).toBe("duplicate");
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("copies a month's roster to the next month, matching weekday to weekday", async () => {
    await setupClient.query("BEGIN");
    try {
      // Put one duty on the first Sunday of November.
      await actAs(setupClient, editorId, async () => {
        const added = await setupClient.query<{ result: { code: string } }>(
          "SELECT public.admin_add_roster_entry($1, $2, $3, $4) AS result",
          [novemberSundayId, openingPrayerId, dutyPersonA, "Carry over"]
        );
        expect(added.rows[0].result.code).toBe("added");
      });

      // Copy November into December in one step.
      let added = 0;
      await actAs(setupClient, editorId, async () => {
        const copied = await setupClient.query<{ result: { code: string; entries_added: number } }>(
          "SELECT public.admin_copy_roster_month(2026, 11, 2026, 12) AS result"
        );
        expect(copied.rows[0].result.code).toBe("copied");
        added = copied.rows[0].result.entries_added;
      });
      expect(added).toBeGreaterThanOrEqual(1);

      // The first Sunday of December received the same duty (weekday to weekday).
      const target = await setupClient.query<{ count: string; note: string | null }>(
        `SELECT count(*)::text AS count, max(note) AS note
           FROM public.roster_entries
          WHERE service_id = $1 AND activity_id = $2 AND login_id = $3`,
        [decemberSundayId, openingPrayerId, dutyPersonA]
      );
      expect(target.rows[0].count).toBe("1");
      expect(target.rows[0].note).toBe("Carry over");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("copies nothing when run a second time", async () => {
    await setupClient.query("BEGIN");
    try {
      await actAs(setupClient, editorId, async () => {
        await setupClient.query(
          "SELECT public.admin_add_roster_entry($1, $2, $3, $4)",
          [novemberSundayId, openingPrayerId, dutyPersonA, null]
        );
        const first = await setupClient.query<{ result: { entries_added: number } }>(
          "SELECT public.admin_copy_roster_month(2026, 11, 2026, 12) AS result"
        );
        expect(first.rows[0].result.entries_added).toBeGreaterThanOrEqual(1);
        const second = await setupClient.query<{ result: { entries_added: number } }>(
          "SELECT public.admin_copy_roster_month(2026, 11, 2026, 12) AS result"
        );
        expect(second.rows[0].result.entries_added).toBe(0);
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("refuses a viewer who tries to change the roster", async () => {
    await setupClient.query("BEGIN");
    try {
      await expect(
        actAs(setupClient, viewerId, async () => {
          await setupClient.query(
            "SELECT public.admin_add_roster_entry($1, $2, $3, $4)",
            [decemberSundayId, openingPrayerId, dutyPersonA, null]
          );
        })
      ).rejects.toThrow(/Active editor|insufficient_privilege/i);

      const count = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.roster_entries WHERE service_id = $1",
        [decemberSundayId]
      );
      expect(count.rows[0].count).toBe("0");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("lets any active login read the month's roster", async () => {
    await setupClient.query("BEGIN");
    try {
      await actAs(setupClient, editorId, async () => {
        await setupClient.query(
          "SELECT public.admin_add_roster_entry($1, $2, $3, $4)",
          [decemberSundayId, openingPrayerId, dutyPersonA, null]
        );
      });

      await actAs(setupClient, viewerId, async () => {
        const rows = await setupClient.query<{
          service_id: string;
          activity_name: string | null;
          login_name: string | null;
        }>("SELECT service_id, activity_name, login_name FROM public.roster_for_month(2026, 12)");
        const withDuty = rows.rows.filter((row) => row.service_id === decemberSundayId && row.activity_name);
        expect(withDuty.length).toBe(1);
        expect(withDuty[0].activity_name).toBe("Opening prayer");
        expect(withDuty[0].login_name).toBeTruthy();
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });
});
