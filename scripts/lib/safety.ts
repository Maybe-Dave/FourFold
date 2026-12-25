export const DEV_PROJECT_REF = "mmbvpefzofofcarjsuwe";
export const EXPECTED_DEV_SUPABASE_URL = `https://${DEV_PROJECT_REF}.supabase.co`;

export function assertDevDatabaseUser(user: string | undefined): string {
  const trimmed = user?.trim() ?? "";
  if (!trimmed) {
    throw new Error("Missing SUPABASE_DB_USER in .env.local or environment.");
  }
  if (!trimmed.includes(DEV_PROJECT_REF)) {
    throw new Error(
      `Refusing to run against a non-development database: SUPABASE_DB_USER must contain project ref ${DEV_PROJECT_REF}.`
    );
  }
  return trimmed;
}

export function assertDevSupabaseUrl(url: string | undefined): string {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL in .env.local or environment."
    );
  }
  if (trimmed !== EXPECTED_DEV_SUPABASE_URL) {
    throw new Error(
      `Refusing to run against a non-development Supabase project: NEXT_PUBLIC_SUPABASE_URL must be exactly ${EXPECTED_DEV_SUPABASE_URL}.`
    );
  }
  return trimmed;
}

export function assertDevSeedTarget(input: {
  dbUser: string | undefined;
  supabaseUrl: string | undefined;
}): { dbUser: string; supabaseUrl: string } {
  // Validate both targets before calling the Supabase Admin API or opening a DB connection.
  const supabaseUrl = assertDevSupabaseUrl(input.supabaseUrl);
  const dbUser = assertDevDatabaseUser(input.dbUser);
  return { dbUser, supabaseUrl };
}

export function assertTestLoginPassword(password: string): string {
  if (password.length < 16) {
    throw new Error("TEST_LOGIN_PASSWORD must be at least 16 characters long.");
  }
  return password;
}
