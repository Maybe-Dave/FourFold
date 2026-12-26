import "server-only";

import { cache } from "react";
import { requireActiveLogin } from "@/lib/auth";
import { getNavigation, ROLE_LABELS } from "@/lib/navigation";

// Cached for one request, because the menu and the More page both need it.
export const getNavigationContext = cache(async () => {
  const { supabase, user, login } = await requireActiveLogin();
  const [roles, leaderLinks] = await Promise.all([
    supabase
      .from("login_roles")
      .select("role")
      .eq("login_id", user.id)
      .order("role"),
    supabase.from("unit_leaders").select("unit_id").eq("login_id", user.id),
  ]);
  if (roles.error) {
    throw new Error(`Could not load your roles: ${roles.error.message}`);
  }
  if (leaderLinks.error) {
    throw new Error(
      `Could not load your unit links: ${leaderLinks.error.message}`
    );
  }

  const roleNames = roles.data.map(({ role }) => role);
  const unitIds = leaderLinks.data.map(({ unit_id }) => unit_id);
  return {
    supabase,
    login,
    unitIds,
    roleSummary:
      roleNames.map((role) => ROLE_LABELS[role]).join(", ") || "No roles yet",
    navigation: getNavigation({
      roles: roleNames,
      leadsUnit: unitIds.length > 0,
    }),
  };
});
