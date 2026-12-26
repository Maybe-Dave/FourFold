import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Client, type ClientConfig } from "pg";

// Backups can run against any project (the dev one while building, the real one
// before launch), so this helper is deliberately NOT guarded to the dev ref the
// way scripts/lib/safety.ts is. It only reads connection details and a passphrase.

const CA_CERT_PATH = path.resolve(process.cwd(), "certs/supabase-ca.crt");

export type DbConn = {
  host: string;
  user: string;
  password: string;
};

export type BackupEnv = DbConn & {
  passphrase: string;
};

// A small, generic .env.local reader: unlike scripts/lib/seed-db.ts it does not
// restrict the keys, so BACKUP_PASSPHRASE and the DB vars all come through.
function readEnvFile(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const values: Record<string, string> = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function required(fileEnv: Record<string, string>, key: string): string {
  const value = (process.env[key] ?? fileEnv[key] ?? "").trim();
  if (!value) {
    throw new Error(`Missing ${key} in the environment or .env.local.`);
  }
  return value;
}

export function loadDbEnv(): DbConn {
  const fileEnv = readEnvFile();
  return {
    host: required(fileEnv, "SUPABASE_DB_HOST"),
    user: required(fileEnv, "SUPABASE_DB_USER"),
    password: required(fileEnv, "SUPABASE_DB_PASSWORD"),
  };
}

export function loadBackupEnv(): BackupEnv {
  const fileEnv = readEnvFile();
  return {
    ...loadDbEnv(),
    passphrase: required(fileEnv, "BACKUP_PASSPHRASE"),
  };
}

export function connectionConfig(env: DbConn): ClientConfig {
  const useTls = env.host !== "localhost" && env.host !== "127.0.0.1";
  const ca =
    useTls && fs.existsSync(CA_CERT_PATH)
      ? fs.readFileSync(CA_CERT_PATH, "utf8")
      : undefined;
  return {
    host: env.host,
    port: 5432,
    user: env.user,
    password: env.password,
    // Supabase's database is always "postgres"; the override is only for a local
    // scratch database when testing the scripts.
    database: process.env.SUPABASE_DB_NAME?.trim() || "postgres",
    ssl: useTls ? (ca ? { ca } : { rejectUnauthorized: false }) : undefined,
  };
}

// A database URL for the Supabase CLI's `db dump`, with the password URL-encoded.
export function databaseUrl(env: DbConn): string {
  return `postgresql://${encodeURIComponent(env.user)}:${encodeURIComponent(
    env.password
  )}@${env.host}:5432/postgres`;
}

export async function withClient<T>(
  env: DbConn,
  run: (client: Client) => Promise<T>
): Promise<T> {
  const client = new Client(connectionConfig(env));
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

// Every ordinary (base) table in the public schema, so the 26-table check does
// not depend on a hard-coded list.
export async function tableRowCounts(
  client: Client
): Promise<Record<string, number>> {
  const tables = await client.query<{ table_name: string }>(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`
  );
  const counts: Record<string, number> = {};
  for (const { table_name } of tables.rows) {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::bigint AS count FROM public.${quoteIdent(table_name)}`
    );
    counts[table_name] = Number(result.rows[0].count);
  }
  return counts;
}

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

// AES-256-GCM with a scrypt-derived key. Layout: salt(16) | iv(12) | authTag(16) | ciphertext.
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;

export function encrypt(plaintext: Buffer, passphrase: string): Buffer {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = scryptSync(passphrase, salt, KEY_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([salt, iv, authTag, ciphertext]);
}

export function decrypt(payload: Buffer, passphrase: string): Buffer {
  const salt = payload.subarray(0, SALT_BYTES);
  const iv = payload.subarray(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const authTag = payload.subarray(SALT_BYTES + IV_BYTES, SALT_BYTES + IV_BYTES + 16);
  const ciphertext = payload.subarray(SALT_BYTES + IV_BYTES + 16);
  const key = scryptSync(passphrase, salt, KEY_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
