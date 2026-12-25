import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import {
  assertTestLoginPassword,
} from "./lib/safety";
import { connectSeedDb, loadSeedEnv } from "./lib/seed-db";
import { SEED_LOGIN_EMAILS } from "./lib/seed-data";

async function main() {
  const env = loadSeedEnv({ requireAdmin: true });
  const password = assertTestLoginPassword(env.testLoginPassword);
  const client = await connectSeedDb(env);

  try {
    const result = await client.query<{ id: string; email: string }>(
      `SELECT id, lower(email) AS email
         FROM auth.users
        WHERE lower(email) = ANY($1::text[])`,
      [SEED_LOGIN_EMAILS.map((email) => email.toLowerCase())]
    );
    const idsByEmail = new Map(
      result.rows.map((row) => [row.email, row.id])
    );
    const missing = SEED_LOGIN_EMAILS.filter(
      (email) => !idsByEmail.has(email.toLowerCase())
    );
    if (missing.length > 0) {
      throw new Error(
        `Cannot set test passwords: ${missing.length} seeded Auth account(s) are missing. Run seed:dev first.`
      );
    }

    // The secret key is required because only Auth Admin can set passwords without knowing the old password.
    const admin = createSupabaseClient(env.supabaseUrl, env.secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    for (const email of SEED_LOGIN_EMAILS) {
      const id = idsByEmail.get(email.toLowerCase());
      if (!id) {
        throw new Error("A seeded Auth account ID was unexpectedly missing.");
      }
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      if (error) {
        throw new Error(`Could not set a seeded test login password: ${error.message}`);
      }
    }

    console.log(`Set the shared test password for ${SEED_LOGIN_EMAILS.length} dummy logins.`);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
