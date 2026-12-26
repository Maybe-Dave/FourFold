import { loadBackupEnv, withClient } from "./lib/backup-db";

// Guard for the LIVE (real church) project before real data goes in: it must
// hold none of the dummy people or test logins from the dev project. Point
// SUPABASE_DB_* at the real project and run `npm run check:live`.
//
// All seeded dummy data uses @example.com emails and +234000... phone numbers
// (see src/db/seed.db.test.ts), so those are the fingerprints we refuse.

async function main(): Promise<void> {
  const env = loadBackupEnv();
  const problems: string[] = [];

  await withClient(env, async (client) => {
    const dummyLogins = await client.query<{ count: string }>(
      "SELECT count(*)::bigint AS count FROM public.logins WHERE lower(email) LIKE '%@example.com'"
    );
    if (Number(dummyLogins.rows[0].count) > 0) {
      problems.push(`${dummyLogins.rows[0].count} test login(s) with an @example.com address`);
    }

    const dummyMemberEmails = await client.query<{ count: string }>(
      "SELECT count(*)::bigint AS count FROM public.members WHERE email IS NOT NULL AND lower(email) LIKE '%@example.com'"
    );
    if (Number(dummyMemberEmails.rows[0].count) > 0) {
      problems.push(`${dummyMemberEmails.rows[0].count} member(s) with an @example.com address`);
    }

    const dummyMemberPhones = await client.query<{ count: string }>(
      "SELECT count(*)::bigint AS count FROM public.members WHERE phone LIKE '+234000%'"
    );
    if (Number(dummyMemberPhones.rows[0].count) > 0) {
      problems.push(`${dummyMemberPhones.rows[0].count} member(s) with a dummy +234000 phone number`);
    }
  });

  if (problems.length > 0) {
    console.error("The live database still contains dummy data:");
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("Run seed:reset / clear it before going live.");
    process.exitCode = 1;
    return;
  }
  console.log("Live database is clean: no dummy people or test logins found.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
