import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

// The generator reads "today" from the timestamp passed in, so the tests pin it
// to just after the last seeded Sunday (2026-12-20), inside the 10-day window
// that absentee alerts use.
const NOW = "2026-12-25 12:00:00+01";

let setupClient: Client;
let branchId: string;
let editorId: string;
let viewerId: string;
let welfareId: string;
let superAdminId: string;
let openingPrayerId: string;
let unitAId: string;
let loginInUnitA: string;
let loginInUnitB: string;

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
  const savepoint = `notif_identity_${randomUUID().replaceAll("-", "")}`;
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

async function generate(client: Client): Promise<number> {
  const result = await client.query<{ result: { enqueued: number } }>(
    "SELECT public.notifications_generate($1::timestamptz) AS result",
    [NOW]
  );
  return result.rows[0].result.enqueued;
}

async function countFor(
  client: Client,
  loginRef: string,
  kind: string
): Promise<number> {
  const result = await client.query<{ count: string }>(
    "SELECT count(*) FROM public.notifications WHERE recipient_login_id = $1 AND kind = $2::public.notification_kind",
    [loginRef, kind]
  );
  return Number(result.rows[0].count);
}

async function closeTransaction(client: Client): Promise<void> {
  await client.query("ROLLBACK");
}

describe("Stage 9 notifications database workflows", () => {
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
    welfareId = await loginId("welfare1@example.com");
    superAdminId = await loginId("superadmin1@example.com");

    const activity = await setupClient.query<{ id: string }>(
      "SELECT id FROM public.activities WHERE branch_id = $1 AND name = 'Opening prayer'",
      [branchId]
    );
    if (!activity.rows[0]) throw new Error("Missing seeded activity Opening prayer.");
    openingPrayerId = activity.rows[0].id;

    // Two active logins whose members belong to different units, for the
    // targeted-event test.
    const pair = await setupClient.query<{ id: string; unit_id: string }>(
      `SELECT l.id, m.unit_id
         FROM public.logins l
         JOIN public.members m ON m.id = l.member_id
        WHERE l.active AND l.branch_id = $1
        ORDER BY m.unit_id, l.id`,
      [branchId]
    );
    const byUnit = new Map<string, string>();
    for (const row of pair.rows) {
      if (!byUnit.has(row.unit_id)) byUnit.set(row.unit_id, row.id);
    }
    const units = [...byUnit.entries()];
    if (units.length < 2) throw new Error("Need two logins in different units.");
    [unitAId, loginInUnitA] = units[0];
    loginInUnitB = units[1][1];
  });

  afterAll(async () => {
    if (setupClient) await setupClient.end();
  });

  it("alerts welfare and unit leaders about a recently approved Sunday list, idempotently", async () => {
    await setupClient.query("BEGIN");
    try {
      await generate(setupClient);
      // welfare1 gets one absentees digest per approved group (adults/teens/children).
      expect(await countFor(setupClient, welfareId, "absentees")).toBe(3);

      // At least one unit leader was alerted about their unit's absentees.
      const leaderAlerts = await setupClient.query<{ count: string }>(
        `SELECT count(*) FROM public.notifications n
          WHERE n.kind = 'absentees' AND n.title LIKE 'Absentees in %'`
      );
      expect(Number(leaderAlerts.rows[0].count)).toBeGreaterThan(0);

      const total = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.notifications WHERE kind = 'absentees'"
      );
      // A second run adds nothing.
      const again = await generate(setupClient);
      expect(again).toBe(0);
      const totalAfter = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.notifications WHERE kind = 'absentees'"
      );
      expect(totalAfter.rows[0].count).toBe(total.rows[0].count);
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("shows a login only its own notifications and clears them when read", async () => {
    await setupClient.query("BEGIN");
    try {
      await generate(setupClient);

      await actAs(setupClient, welfareId, async () => {
        const mine = await setupClient.query<{ kind: string }>(
          "SELECT kind FROM public.notifications_for_me(100)"
        );
        expect(mine.rows.length).toBe(3);
        expect(mine.rows.every((r) => r.kind === "absentees")).toBe(true);

        const unread = await setupClient.query<{ n: number }>(
          "SELECT public.notifications_unread_count() AS n"
        );
        expect(unread.rows[0].n).toBe(3);

        const firstId = (
          await setupClient.query<{ id: string }>(
            "SELECT id FROM public.notifications_for_me(1)"
          )
        ).rows[0].id;
        await setupClient.query("SELECT public.notifications_mark_read($1)", [firstId]);

        const unreadAfter = await setupClient.query<{ n: number }>(
          "SELECT public.notifications_unread_count() AS n"
        );
        expect(unreadAfter.rows[0].n).toBe(2);
      });

      // A viewer who was not a recipient sees none of them.
      await actAs(setupClient, viewerId, async () => {
        const mine = await setupClient.query<{ count: string }>(
          "SELECT count(*) FROM public.notifications_for_me(100)"
        );
        expect(mine.rows[0].count).toBe("0");
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("marks every notification read at once", async () => {
    await setupClient.query("BEGIN");
    try {
      await generate(setupClient);
      await actAs(setupClient, welfareId, async () => {
        await setupClient.query("SELECT public.notifications_mark_all_read()");
        const unread = await setupClient.query<{ n: number }>(
          "SELECT public.notifications_unread_count() AS n"
        );
        expect(unread.rows[0].n).toBe(0);
      });
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("tells editors when a list is submitted for approval", async () => {
    await setupClient.query("BEGIN");
    try {
      // A fresh Sunday service (far in the future so it cannot clash with any
      // real service) with a submitted, not yet approved, list.
      const serviceId = randomUUID();
      await setupClient.query(
        `INSERT INTO public.services (id, branch_id, kind, service_date, name)
         VALUES ($1, $2, 'sunday', '2030-01-06', 'Sunday service')`,
        [serviceId, branchId]
      );
      const list = await setupClient.query<{ id: string }>(
        `INSERT INTO public.attendance_lists (service_id, service_group, status, submitted_at)
         VALUES ($1, 'adults', 'submitted', $2::timestamptz)
         RETURNING id`,
        [serviceId, NOW]
      );
      const listId = list.rows[0].id;

      await generate(setupClient);
      const got = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.notifications WHERE recipient_login_id = $1 AND dedupe_key = $2",
        [editorId, `pending_approval:${listId}:${editorId}`]
      );
      expect(got.rows[0].count).toBe("1");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("reminds a rostered person of their duty", async () => {
    await setupClient.query("BEGIN");
    try {
      // A non-Sunday service (no per-date uniqueness) inside the reminder window,
      // so the test never clashes with a real service. Duty reminders fire for
      // any service kind.
      const serviceId = randomUUID();
      await setupClient.query(
        `INSERT INTO public.services (id, branch_id, kind, service_date, name)
         VALUES ($1, $2, 'friday', '2027-01-15', 'Friday service')`,
        [serviceId, branchId]
      );
      const entry = await setupClient.query<{ id: string }>(
        `INSERT INTO public.roster_entries (service_id, activity_id, login_id)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [serviceId, openingPrayerId, editorId]
      );
      const entryId = entry.rows[0].id;

      await generate(setupClient);
      // Three days before and the morning of -> two reminders for this duty.
      const got = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.notifications WHERE dedupe_key IN ($1, $2)",
        [`duty3:${entryId}`, `dutyAM:${entryId}`]
      );
      expect(got.rows[0].count).toBe("2");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("sends an event to everyone, and a targeted event only to the chosen unit", async () => {
    await setupClient.query("BEGIN");
    try {
      // For everyone.
      const everyoneEvent = randomUUID();
      await setupClient.query(
        `INSERT INTO public.events (id, branch_id, title, starts_at, for_everyone)
         VALUES ($1, $2, 'Carol service', '2026-12-28 17:00:00+01', true)`,
        [everyoneEvent, branchId]
      );
      // Targeted at unit A only.
      const targetedEvent = randomUUID();
      await setupClient.query(
        `INSERT INTO public.events (id, branch_id, title, starts_at, for_everyone)
         VALUES ($1, $2, 'Unit meeting', '2026-12-29 17:00:00+01', false)`,
        [targetedEvent, branchId]
      );
      await setupClient.query(
        "INSERT INTO public.event_audiences (event_id, unit_id) VALUES ($1, $2)",
        [targetedEvent, unitAId]
      );

      await generate(setupClient);

      // Everyone with a login got the all-church announcement.
      expect(await countFor(setupClient, loginInUnitA, "event")).toBeGreaterThanOrEqual(1);
      expect(await countFor(setupClient, loginInUnitB, "event")).toBeGreaterThanOrEqual(1);

      // Only the unit-A login got the targeted one.
      const targetedToA = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.notifications WHERE recipient_login_id = $1 AND dedupe_key LIKE $2",
        [loginInUnitA, `event_announce:${targetedEvent}:%`]
      );
      const targetedToB = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.notifications WHERE recipient_login_id = $1 AND dedupe_key LIKE $2",
        [loginInUnitB, `event_announce:${targetedEvent}:%`]
      );
      expect(targetedToA.rows[0].count).toBe("1");
      expect(targetedToB.rows[0].count).toBe("0");
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("lets a super admin run the generator but refuses an ordinary viewer", async () => {
    await setupClient.query("BEGIN");
    try {
      await actAs(setupClient, superAdminId, async () => {
        const ok = await setupClient.query<{ result: { code: string } }>(
          "SELECT public.notifications_generate($1::timestamptz) AS result",
          [NOW]
        );
        expect(ok.rows[0].result.code).toBe("ok");
      });

      await expect(
        actAs(setupClient, viewerId, async () => {
          await setupClient.query(
            "SELECT public.notifications_generate($1::timestamptz)",
            [NOW]
          );
        })
      ).rejects.toThrow(/super admin|insufficient_privilege|42501/i);
    } finally {
      await closeTransaction(setupClient);
    }
  });

  it("lets the delivery worker read due rows and record outcomes, but not an ordinary login", async () => {
    await setupClient.query("BEGIN");
    try {
      // Insert our own due, pending notification so the test does not depend on
      // whatever the generator produced or on rows a real deployment's worker
      // has already delivered (on a live DB those are already "sent").
      const target = randomUUID();
      await setupClient.query(
        `INSERT INTO public.notifications
           (id, recipient_login_id, kind, title, body, link, send_at, dedupe_key)
         VALUES ($1, $2, 'absentees', 'Due email for the worker',
                 'A pending notification that is due now.', '/notifications',
                 now() - interval '1 hour', $3)`,
        [target, welfareId, `test_due_email:${target}`]
      );

      // Service-role context (no auth.uid()): our row is read as due for email.
      const due = await setupClient.query<{ id: string; email: string }>(
        "SELECT id, email FROM public.notifications_due('email', 500) WHERE id = $1",
        [target]
      );
      expect(due.rows.length).toBe(1);
      expect(due.rows[0].email).toContain("@");

      await setupClient.query(
        "SELECT public.notifications_mark_delivered($1, 'email', 'sent')",
        [target]
      );
      const after = await setupClient.query<{ email_status: string; attempts: number }>(
        "SELECT email_status, attempts FROM public.notifications WHERE id = $1",
        [target]
      );
      expect(after.rows[0].email_status).toBe("sent");
      expect(after.rows[0].attempts).toBe(1);

      // A delivered row is no longer due.
      const dueAfter = await setupClient.query<{ count: string }>(
        "SELECT count(*) FROM public.notifications_due('email', 500) WHERE id = $1",
        [target]
      );
      expect(dueAfter.rows[0].count).toBe("0");

      // An ordinary login cannot mark anything delivered.
      await expect(
        actAs(setupClient, welfareId, async () => {
          await setupClient.query(
            "SELECT public.notifications_mark_delivered($1, 'email', 'sent')",
            [target]
          );
        })
      ).rejects.toThrow(/permission denied|insufficient_privilege|delivery worker/i);
    } finally {
      await closeTransaction(setupClient);
    }
  });
});
