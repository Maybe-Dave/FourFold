import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";

async function main() {
  const command = path.resolve(
    "node_modules",
    ".bin",
    process.platform === "win32" ? "supabase.cmd" : "supabase"
  );
  const generated = await new Promise<string>((resolve, reject) => {
    const child = spawn(
      command,
      ["gen", "types", "typescript", "--linked", "--schema", "public"],
      {
        cwd: process.cwd(),
        shell: process.platform === "win32",
        stdio: ["ignore", "pipe", "inherit"],
      }
    );
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Supabase type generation failed with exit code ${code}.`));
        return;
      }
      resolve(output);
    });
  });

  if (!generated.includes("export type Database")) {
    throw new Error("Supabase returned no public database types.");
  }
  await writeFile(
    path.resolve("src", "lib", "supabase", "database.types.ts"),
    generated,
    { encoding: "utf8" }
  );
  console.log("Generated public database types.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
