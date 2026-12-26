import fs from "node:fs";
import path from "node:path";
import {
  decrypt,
  loadBackupEnv,
  tableRowCounts,
  withClient,
} from "./lib/backup-db";

// Two jobs, so the restore drill in the Stage 11 checklist can be done end to end:
//
//   npm run restore -- <backup.sql.enc>
//     Decrypts the backup to <backup.sql> next to it. You then load it into the
//     EMPTY target project (push the migrations first for the schema, then
//     `psql ... -f <backup.sql>` for the data).
//
//   npm run restore -- --verify <backup.counts.json>
//     Connects to the project named by SUPABASE_DB_* (point these at the
//     restored project) and checks all 26 tables match the manifest's counts.

function decryptBackup(encPath: string): void {
  if (!encPath.endsWith(".sql.enc")) {
    throw new Error("Expected a .sql.enc backup file.");
  }
  const { passphrase } = loadBackupEnv();
  const sealed = fs.readFileSync(encPath);
  const plaintext = decrypt(sealed, passphrase);
  const outPath = encPath.slice(0, -".enc".length);
  fs.writeFileSync(outPath, plaintext);
  console.log(`Decrypted to: ${path.relative(process.cwd(), outPath)}`);
  console.log("Load it into the empty project: push migrations, then psql -f this file.");
}

async function verify(manifestPath: string): Promise<void> {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
    counts: Record<string, number>;
  };
  const expected = manifest.counts;
  const env = loadBackupEnv();
  const actual = await withClient(env, tableRowCounts);

  const tables = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  const mismatches: string[] = [];
  for (const table of [...tables].sort()) {
    const want = expected[table];
    const got = actual[table];
    if (want !== got) {
      mismatches.push(`  ${table}: expected ${want ?? "—"}, restored ${got ?? "—"}`);
    }
  }

  const restoredTableCount = Object.keys(actual).length;
  if (restoredTableCount !== 26) {
    mismatches.push(`  table count: expected 26, restored ${restoredTableCount}`);
  }

  if (mismatches.length > 0) {
    console.error("Row counts do NOT match:");
    console.error(mismatches.join("\n"));
    process.exitCode = 1;
    return;
  }
  console.log(`All 26 tables match. Restore verified (${Object.keys(actual).length} tables).`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === "--verify") {
    if (!args[1]) throw new Error("Usage: npm run restore -- --verify <backup.counts.json>");
    await verify(args[1]);
    return;
  }
  if (!args[0]) {
    throw new Error(
      "Usage: npm run restore -- <backup.sql.enc>  |  npm run restore -- --verify <backup.counts.json>"
    );
  }
  decryptBackup(args[0]);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
