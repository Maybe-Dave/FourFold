import { buildSeedDataset } from "./lib/seed-data";
import {
  applySeedInCurrentTransaction,
  connectSeedDb,
  ensureSeedAuthUsers,
  loadSeedEnv,
} from "./lib/seed-db";

async function main() {
  const env = loadSeedEnv({ requireAdmin: true });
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
      await applySeedInCurrentTransaction(client, dataset, authIdsByEmail);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }

    console.log("seed:dev completed successfully.");
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
