function assertPresent(name: string, value: string | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error(
      `Missing required environment variable: ${name}. Add it to .env.local (see .env.example) and restart the app.`
    );
  }
  return trimmed;
}

export function getSupabasePublicEnv(): {
  url: string;
  publishableKey: string;
} {
  // Read NEXT_PUBLIC_ variables by their full literal names so Next.js can inline them in browser bundles.
  const url = assertPresent(
    "NEXT_PUBLIC_SUPABASE_URL",
    process.env.NEXT_PUBLIC_SUPABASE_URL
  );
  const publishableKey = assertPresent(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );

  return { url, publishableKey };
}

export function getSupabaseSecretKey(): string {
  return assertPresent("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY);
}
