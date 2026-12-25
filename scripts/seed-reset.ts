import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { buildSeedDataset } from "./lib/seed-data";
import {
  applySeedInCurrentTransaction,
  connectSeedDb,
  ensureSeedAuthUsers,
  loadSeedEnv,
  restoreSeededMembers,
  wipeActivityAndSeedLogins,
} from "./lib/seed-db";

async function confirmReset(): Promise<void> {
  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(
      "This clears service, attendance, headcount, follow-up, absence-suggestion, event/audience/roster, registration, title, special-date, member-department, notification, and push-subscription rows, then re-seeds. It does not delete members, activities, any login/Auth account, or audit history. It refreshes the 15 seeded login records, roles, and unit links, and may create missing seeded Auth accounts.\nType RESET to continue: "
    );
    if (answer !== "RESET") {
      throw new Error("seed:reset cancelled (confirmation text did not match RESET).");
    }
  } finally {
    rl.close();
  }
}

async function main() {
  const env = loadSeedEnv({ requireAdmin: true });
  await confirmReset();

  const dataset = buildSeedDataset();
  const client = await connectSeedDb(env);

  try {
    const authIdsByEmail = await ensureSeedAuthUsers(
      client,
      env.supabaseUrl,
      env.secretKey
    );

    await client.query("BEGIN");
    try {
      await wipeActivityAndSeedLogins(client);
      await restoreSeededMembers(client, dataset);
      await applySeedInCurrentTransaction(client, dataset, authIdsByEmail);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }

    console.log("seed:reset completed successfully.");
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
