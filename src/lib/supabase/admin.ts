import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv, getSupabaseSecretKey } from "@/lib/env";
import type { FourFoldDatabase } from "@/lib/supabase/database.functions.types";

// Uses the Supabase secret key strictly on the server for privileged admin operations
// (such as inviting users or background tasks) where the logged-in user's own RLS access
// cannot do the job. Every caller must explain why the admin client is required.
export function createAdminClient() {
  const { url } = getSupabasePublicEnv();
  const secretKey = getSupabaseSecretKey();

  return createSupabaseClient<FourFoldDatabase>(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
