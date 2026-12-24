import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getSupabasePublicEnv, getSupabaseSecretKey } from "./env";

const ORIGINAL_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
};

function restoreEnv() {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

describe("environment variable validation", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
  });

  afterEach(() => {
    restoreEnv();
  });

  it("returns public and secret values when present", () => {
    expect(getSupabasePublicEnv()).toEqual({
      url: "https://example.supabase.co",
      publishableKey: "sb_publishable_test",
    });
    expect(getSupabaseSecretKey()).toBe("sb_secret_test");
  });

  it("throws a clear message when NEXT_PUBLIC_SUPABASE_URL is missing", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;

    expect(() => getSupabasePublicEnv()).toThrow(
      /Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL/
    );
  });

  it("throws a clear message when NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is blank", () => {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "   ";

    expect(() => getSupabasePublicEnv()).toThrow(
      /Missing required environment variable: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/
    );
  });

  it("throws a clear message when SUPABASE_SECRET_KEY is missing", () => {
    delete process.env.SUPABASE_SECRET_KEY;

    expect(() => getSupabaseSecretKey()).toThrow(
      /Missing required environment variable: SUPABASE_SECRET_KEY/
    );
  });
});
