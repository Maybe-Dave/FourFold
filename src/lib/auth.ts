import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Cached for one request, because the menu and the page both check the login.
export const requireActiveLogin = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    redirect("/login");
  }

  const { data: login, error: loginError } = await supabase
    .from("logins")
    .select("id, full_name, active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (loginError) {
    throw new Error(`Could not verify the active login: ${loginError.message}`);
  }

  if (!login?.active) {
    redirect("/login?error=credentials");
  }

  return { supabase, user: data.user, login };
});

export async function requireSuperAdmin() {
  const context = await requireActiveLogin();
  const { data: role, error } = await context.supabase
    .from("login_roles")
    .select("role")
    .eq("login_id", context.user.id)
    .eq("role", "super_admin")
    .maybeSingle();

  if (error) {
    throw new Error(`Could not verify super admin access: ${error.message}`);
  }

  if (!role) {
    redirect("/account?error=forbidden");
  }

  return context;
}

export async function requireEditorOrSuperAdmin() {
  const context = await requireActiveLogin();
  const { data: roles, error } = await context.supabase
    .from("login_roles")
    .select("role")
    .eq("login_id", context.user.id);

  if (error) {
    throw new Error(`Could not verify editor access: ${error.message}`);
  }

  if (!roles.some(({ role }) => role === "editor" || role === "super_admin")) {
    redirect("/account?error=forbidden");
  }

  return context;
}
