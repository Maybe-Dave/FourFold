import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { connectSeedDb, loadSeedEnv } from "./lib/seed-db";

async function askForDetails(): Promise<{ fullName: string; email: string }> {
  const rl = readline.createInterface({ input, output });
  try {
    const fullName = (await rl.question("Super admin name: ")).trim();
    const email = (await rl.question("Super admin email: ")).trim().toLowerCase();
    if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Enter a non-empty name and a valid email address.");
    }
    return { fullName, email };
  } finally {
    rl.close();
  }
}

async function main() {
  const env = loadSeedEnv({ requireAdmin: true });
  const { fullName, email } = await askForDetails();
  const client = await connectSeedDb(env);

  try {
    const existing = await client.query<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = $1) AS exists",
      [email]
    );
    if (existing.rows[0]?.exists) {
      throw new Error(
        "An Auth account already exists for that email. No invitation or database change was made."
      );
    }

    // The secret key is required to send the first Auth invitation without an existing super admin.
    const admin = createSupabaseClient(env.supabaseUrl, env.secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error: inviteError } =
      await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName },
      });
    if (inviteError) {
      throw new Error(`The invitation could not be sent: ${inviteError.message}`);
    }
    const invitedUserId = data.user?.id;
    if (!invitedUserId) {
      throw new Error("Supabase Auth did not return the invited user's ID.");
    }

    try {
      await client.query("BEGIN");
      const branch = await client.query<{ id: string }>(
        "SELECT id FROM public.branches WHERE name = 'Main Branch' LIMIT 1"
      );
      const branchId = branch.rows[0]?.id;
      if (!branchId) {
        throw new Error("Main Branch is missing. Apply the Stage 2 migrations first.");
      }

      await client.query(
        `INSERT INTO public.logins (id, branch_id, full_name, email, active)
         VALUES ($1, $2, $3, $4, true)`,
        [invitedUserId, branchId, fullName, email]
      );
      await client.query(
        `INSERT INTO public.login_roles (login_id, role)
         VALUES ($1, 'super_admin')`,
        [invitedUserId]
      );
      await client.query("COMMIT");
    } catch (saveError) {
      let rollbackMessage = "";
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        rollbackMessage = ` Rollback also failed: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}.`;
      }
      const { error: cleanupError } =
        await admin.auth.admin.deleteUser(invitedUserId);
      if (cleanupError) {
        throw new Error(
          `The database transaction failed (${saveError instanceof Error ? saveError.message : String(saveError)}), and the invited Auth account could not be removed (${cleanupError.message}).${rollbackMessage}`
        );
      }
      throw new Error(
        `The database transaction failed; the invited Auth account was removed: ${saveError instanceof Error ? saveError.message : String(saveError)}.${rollbackMessage}`
      );
    }

    console.log("First super admin invited and saved successfully.");
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
