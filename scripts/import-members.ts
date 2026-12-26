import fs from "node:fs";
import { Client } from "pg";
import { connectionConfig, loadDbEnv } from "./lib/backup-db";

// Imports the church's real member list from a CSV exported from the template.
//
//   npm run import:members -- <file.csv>              import everyone
//   npm run import:members -- <file.csv> --limit 10   the 10-person trial
//   npm run import:members -- <file.csv> --dry-run    validate only, insert nothing
//
// The whole run is one transaction: on --dry-run it is rolled back, so you can
// check every row is valid before committing. A bad row is reported with its
// line number and does not stop the others from being reported.

type Field =
  | "full_name"
  | "phone"
  | "gender"
  | "unit"
  | "birthday"
  | "address"
  | "email"
  | "phone_owner"
  | "departments";

// Minimal RFC 4180 CSV parser (handles quoted fields, commas and newlines).
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

// Match each header to a field by keyword, so the template's verbose headers work.
function fieldForHeader(header: string): Field | null {
  const h = header.toLowerCase();
  if (h.includes("phone owner")) return "phone_owner";
  if (h.includes("full name") || h === "name") return "full_name";
  if (h.includes("phone")) return "phone";
  if (h.includes("gender")) return "gender";
  if (h.includes("unit")) return "unit";
  if (h.includes("birthday")) return "birthday";
  if (h.includes("address")) return "address";
  if (h.includes("email")) return "email";
  if (h.includes("department")) return "departments";
  return null;
}

function orNull(value: string | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const dryRun = args.includes("--dry-run");
  const limitArg = args.indexOf("--limit");
  const limit = limitArg >= 0 ? Number(args[limitArg + 1]) : Infinity;
  if (!file) {
    throw new Error("Usage: npm run import:members -- <file.csv> [--limit N] [--dry-run]");
  }

  const grid = parseCsv(fs.readFileSync(file, "utf8"));
  if (grid.length < 2) throw new Error("The CSV has no data rows.");
  const headers = grid[0].map(fieldForHeader);
  if (!headers.includes("full_name") || !headers.includes("phone") || !headers.includes("unit")) {
    throw new Error("The CSV needs at least Full name, Phone and Unit columns.");
  }

  const dataRows = grid.slice(1, Number.isFinite(limit) ? 1 + limit : undefined);

  const client = new Client(connectionConfig(loadDbEnv()));
  await client.connect();
  let inserted = 0;
  const failures: string[] = [];
  try {
    await client.query("BEGIN");
    for (let i = 0; i < dataRows.length; i += 1) {
      const cells = dataRows[i];
      const get = (field: Field): string | undefined => {
        const index = headers.indexOf(field);
        return index >= 0 ? cells[index] : undefined;
      };
      const departments = (get("departments") ?? "")
        .split(";")
        .map((d) => d.trim())
        .filter((d) => d !== "");
      const lineNo = i + 2; // 1-based, plus the header row
      try {
        await client.query("SAVEPOINT row");
        await client.query(
          `SELECT public.members_import_row($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            orNull(get("full_name")),
            orNull(get("phone")),
            (get("gender") ?? "").trim().toLowerCase(),
            orNull(get("unit")),
            orNull(get("birthday")),
            orNull(get("address")),
            orNull(get("email")),
            (get("phone_owner") ?? "").trim().toLowerCase() || "self",
            departments,
          ]
        );
        await client.query("RELEASE SAVEPOINT row");
        inserted += 1;
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT row");
        await client.query("RELEASE SAVEPOINT row");
        const reason = error instanceof Error ? error.message : String(error);
        failures.push(`  line ${lineNo} (${orNull(get("full_name")) ?? "?"}): ${reason}`);
      }
    }

    if (dryRun || failures.length > 0) {
      await client.query("ROLLBACK");
    } else {
      await client.query("COMMIT");
    }
  } finally {
    await client.end();
  }

  console.log(`${dataRows.length} row(s) read.`);
  console.log(`${inserted} would import without error.`);
  if (failures.length > 0) {
    console.error(`${failures.length} row(s) have problems:`);
    console.error(failures.join("\n"));
  }
  if (dryRun) {
    console.log("Dry run: nothing was saved.");
  } else if (failures.length > 0) {
    console.error("Because some rows failed, NOTHING was saved. Fix them and run again.");
    process.exitCode = 1;
  } else {
    console.log(`Done: ${inserted} member(s) imported.`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
