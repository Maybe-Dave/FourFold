import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  databaseUrl,
  encrypt,
  loadBackupEnv,
  tableRowCounts,
  withClient,
  type BackupEnv,
} from "./lib/backup-db";

// Produces one encrypted, data-only backup plus a plaintext row-count manifest.
// Schema is reproduced on restore from the migrations, so the dump is data only,
// which keeps restore into an empty project simple and ownership-independent.
//
// The weekly GitHub Actions workflow runs this and uploads the .enc file as a
// build artifact, i.e. stored outside Supabase and encrypted with a passphrase
// kept in GitHub Secrets. It never writes the passphrase anywhere.

function supabaseBin(): string {
  return path.resolve(
    "node_modules",
    ".bin",
    process.platform === "win32" ? "supabase.cmd" : "supabase"
  );
}

async function dumpData(env: BackupEnv, outFile: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      supabaseBin(),
      ["db", "dump", "--db-url", databaseUrl(env), "--data-only", "-f", outFile],
      {
        cwd: process.cwd(),
        shell: process.platform === "win32",
        // The db URL carries the password, so keep it out of inherited stdio logs.
        stdio: ["ignore", "ignore", "inherit"],
      }
    );
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0) {
        reject(new Error(`supabase db dump failed with exit code ${code}.`));
        return;
      }
      resolve();
    });
  });
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
}

async function main(): Promise<void> {
  const env = loadBackupEnv();

  const counts = await withClient(env, tableRowCounts);
  const tableNames = Object.keys(counts);
  if (tableNames.length !== 26) {
    throw new Error(
      `Expected 26 public tables, found ${tableNames.length}. Refusing to write a partial backup.`
    );
  }

  const backupsDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(backupsDir, { recursive: true });
  const base = `fourfold-data-${stamp()}`;

  const tmpSql = path.join(os.tmpdir(), `${base}.sql`);
  try {
    await dumpData(env, tmpSql);
    const plaintext = fs.readFileSync(tmpSql);
    const sealed = encrypt(plaintext, env.passphrase);
    const encPath = path.join(backupsDir, `${base}.sql.enc`);
    fs.writeFileSync(encPath, sealed);

    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    const manifest = {
      created_at: new Date().toISOString(),
      host: env.host.replace(/^[^.]+/, "***"),
      tables: tableNames.length,
      total_rows: total,
      counts,
    };
    const manifestPath = path.join(backupsDir, `${base}.counts.json`);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    console.log(`Backup written: ${path.relative(process.cwd(), encPath)}`);
    console.log(`Manifest written: ${path.relative(process.cwd(), manifestPath)}`);
    console.log(`26 tables, ${total} rows, encrypted (${sealed.length} bytes).`);
  } finally {
    if (fs.existsSync(tmpSql)) fs.rmSync(tmpSql);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
