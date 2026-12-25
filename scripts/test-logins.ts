import { randomUUID } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import {
  assertDevSupabaseUrl,
  assertTestLoginPassword,
} from "./lib/safety";
import { getEnvValue, loadSeedEnv, readDotEnvLocal } from "./lib/seed-db";
import { buildSeedDataset, SEED_LOGIN_EMAILS } from "./lib/seed-data";

async function main() {
  const fileEnv = readDotEnvLocal();
  const env = loadSeedEnv({ requireAdmin: true });
  const supabaseUrl = assertDevSupabaseUrl(env.supabaseUrl);
  const publishableKey = getEnvValue(
    fileEnv,
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
  );
  if (!publishableKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local or environment."
    );
  }
  const password = assertTestLoginPassword(env.testLoginPassword);
  const client = createSupabaseClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const expectedRoles = new Map(
    buildSeedDataset().loginSpecs.map((login) => [
      login.email.toLowerCase(),
      login.role,
    ])
  );
  let signedIn = 0;
  let rolesVerified = 0;
  const failures: string[] = [];

  for (const email of SEED_LOGIN_EMAILS) {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.user) {
      failures.push(`One dummy login did not sign in (${error?.status ?? "no user"}).`);
      continue;
    }

    signedIn++;
    const { data: roles, error: rolesError } = await client
      .from("login_roles")
      .select("role")
      .eq("login_id", data.user.id)
      .order("role");
    const expectedRole = expectedRoles.get(email.toLowerCase());
    const actualRoles = (roles ?? []).map(({ role }) => role).sort();
    if (
      rolesError ||
      !expectedRole ||
      actualRoles.length !== 1 ||
      actualRoles[0] !== expectedRole
    ) {
      failures.push(
        `A signed-in dummy login did not return its expected role (${rolesError?.code ?? "role mismatch"}).`
      );
    } else {
      rolesVerified++;
    }

    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) {
      failures.push("A dummy login session could not be signed out.");
    }
  }

  let signupRefused = false;
  const probeClient = createSupabaseClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const probeEmail = `public-signup-${randomUUID()}@example.com`;
  const { data: signupData, error: signupError } =
    await probeClient.auth.signUp({
      email: probeEmail,
      password: randomUUID() + randomUUID(),
    });

  if (signupError?.status === 422 && !signupData.user) {
    signupRefused = true;
  } else {
    if (signupData.user) {
      // This key is used only to remove the probe account if public sign-up was unexpectedly open.
      const admin = createSupabaseClient(supabaseUrl, env.secretKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: cleanupError } = await admin.auth.admin.deleteUser(
        signupData.user.id
      );
      if (cleanupError) {
        failures.push(
          "Public sign-up was unexpectedly accepted and its probe account could not be removed."
        );
      }
    }
    failures.push(
      signupError
        ? `Public sign-up refusal could not be verified (HTTP ${signupError.status ?? "unknown"}).`
        : "Public sign-up was unexpectedly accepted."
    );
  }

  console.log(`Dummy logins signed in: ${signedIn}/${SEED_LOGIN_EMAILS.length}.`);
  console.log(`Public sign-up refused: ${signupRefused ? "yes" : "no"}.`);
  console.log(`Expected roles verified: ${rolesVerified}/${SEED_LOGIN_EMAILS.length}.`);

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
