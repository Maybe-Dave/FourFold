import "server-only";

import { cache } from "react";
import { requireActiveLogin } from "@/lib/auth";
import { getNavigation, ROLE_LABELS } from "@/lib/navigation";

// Cached for one request, because the menu and the More page both need it.
export const getNavigationContext = cache(async () => {
  const { supabase, login, roles, unitIds } = await requireActiveLogin();

  return {
    supabase,
    login,
    unitIds,
    roleSummary:
      roles.map((role) => ROLE_LABELS[role]).join(", ") || "No roles yet",
    navigation: getNavigation({
      roles,
      leadsUnit: unitIds.length > 0,
    }),
  };
});
