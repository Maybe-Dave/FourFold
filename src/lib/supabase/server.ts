import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getSupabasePublicEnv } from "@/lib/env";
import type { FourFoldDatabase } from "@/lib/supabase/database.functions.types";

export async function createClient() {
  // Reading a session checks the clock, so never do it while pages are prepared early.
  await connection();
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabasePublicEnv();

  return createServerClient<FourFoldDatabase>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where response cookies cannot be mutated.
          // Server Components cannot mutate response cookies; proxy.ts refreshes the session.
        }
      },
    },
  });
}
