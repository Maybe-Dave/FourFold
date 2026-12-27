import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Cached for one request, because the menu and the page both check the login.
export const requireActiveLogin = cache(async () => {
  const supabase = await createClient();
  // getClaims checks the signature on the spot when the project signs its
  // tokens with a public key, which saves a trip to Supabase on every page.
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  if (error || !userId) {
    redirect("/login");
  }

  // The login, its roles and the units it leads come back together, so a page
  // waits on two trips to the database instead of three.
  const { data: row, error: loginError } = await supabase
    .from("logins")
    .select("id, full_name, active, login_roles(role), unit_leaders(unit_id)")
    .eq("id", userId)
    .maybeSingle();

  if (loginError) {
    throw new Error(`Could not verify the active login: ${loginError.message}`);
  }

  if (!row?.active) {
    redirect("/login?error=credentials");
  }

  const { login_roles, unit_leaders, ...login } = row;
  return {
    supabase,
    user: { id: userId, email: data.claims.email ?? null },
    login,
    roles: (login_roles ?? []).map(({ role }) => role).sort(),
    unitIds: (unit_leaders ?? []).map(({ unit_id }) => unit_id),
  };
});

export async function requireSuperAdmin() {
  const context = await requireActiveLogin();

  if (!context.roles.includes("super_admin")) {
    redirect("/account?error=forbidden");
  }

  return context;
}

export async function requireEditorOrSuperAdmin() {
  const context = await requireActiveLogin();

  if (
    !context.roles.some((role) => role === "editor" || role === "super_admin")
  ) {
    redirect("/account?error=forbidden");
  }

  return context;
}
