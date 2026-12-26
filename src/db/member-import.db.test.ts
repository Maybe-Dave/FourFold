import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectSeedDb, loadSeedEnv } from "../../scripts/lib/seed-db";

let setupClient: Client;
let superAdminId: string;
let viewerId: string;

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
  const savepoint = `imp_identity_${randomUUID().replaceAll("-", "")}`;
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

const IMPORT_SQL = "SELECT public.members_import_row($1,$2,$3,$4,$5,$6,$7,$8,$9) AS id";

describe("Stage 11 member import", () => {
  beforeAll(async () => {
    const env = loadSeedEnv({ requireAdmin: false });
    setupClient = await connectSeedDb(env);
    superAdminId = await loginId("superadmin1@example.com");
    viewerId = await loginId("viewer1@example.com");
  });

  afterAll(async () => {
    if (setupClient) await setupClient.end();
  });

  it("imports a member with their unit and departments, as a member", async () => {
    await setupClient.query("BEGIN");
    try {
      const phone = "+2348190000001";
      await actAs(setupClient, superAdminId, async () => {
        await setupClient.query(IMPORT_SQL, [
          "Imported Youth One",
          phone,
          "male",
          "Youth",
          "1996-03-04",
          "3 Import Road",
          "youth.one@real.example",
          "self",
          ["Choir", "Ushering"],
        ]);
      });

      const member = await setupClient.query<{
        status: string;
        unit_name: string;
        has_join_date: boolean;
      }>(
        `SELECT m.status, u.name AS unit_name, m.became_member_on IS NOT NULL AS has_join_date
           FROM public.members m JOIN public.units u ON u.id = m.unit_id
          WHERE m.phone = $1`,
        [phone]
      );
      expect(member.rows[0].status).toBe("member");
      expect(member.rows[0].unit_name).toBe("Youth");
      expect(member.rows[0].has_join_date).toBe(true);

      const depts = await setupClient.query<{ count: string }>(
        `SELECT count(*)::int AS count
           FROM public.member_departments md
           JOIN public.members m ON m.id = md.member_id
          WHERE m.phone = $1`,
        [phone]
      );
      expect(Number(depts.rows[0].count)).toBe(2);
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });

  it("refuses a member whose gender does not match the unit", async () => {
    await setupClient.query("BEGIN");
    try {
      await expect(
        actAs(setupClient, superAdminId, async () => {
          await setupClient.query(IMPORT_SQL, [
            "Wrong Gender",
            "+2348190000002",
            "female",
            "Men",
            null,
            null,
            null,
            "self",
            [],
          ]);
        })
      ).rejects.toThrow(/not allowed in unit/i);
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });

  it("refuses an unknown unit and an unknown department", async () => {
    await setupClient.query("BEGIN");
    try {
      await expect(
        actAs(setupClient, superAdminId, async () => {
          await setupClient.query(IMPORT_SQL, [
            "No Such Unit",
            "+2348190000003",
            "male",
            "Elders",
            null,
            null,
            null,
            "self",
            [],
          ]);
        })
      ).rejects.toThrow(/unknown unit/i);

      await expect(
        actAs(setupClient, superAdminId, async () => {
          await setupClient.query(IMPORT_SQL, [
            "No Such Dept",
            "+2348190000004",
            "male",
            "Youth",
            null,
            null,
            null,
            "self",
            ["Orchestra"],
          ]);
        })
      ).rejects.toThrow(/unknown or inactive department/i);
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });

  it("refuses a non-super-admin", async () => {
    await setupClient.query("BEGIN");
    try {
      await expect(
        actAs(setupClient, viewerId, async () => {
          await setupClient.query(IMPORT_SQL, [
            "Not Allowed",
            "+2348190000005",
            "male",
            "Youth",
            null,
            null,
            null,
            "self",
            [],
          ]);
        })
      ).rejects.toThrow(/super admin|insufficient_privilege|42501/i);
    } finally {
      await setupClient.query("ROLLBACK");
    }
  });
});
