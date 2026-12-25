import { describe, expect, it } from "vitest";
import {
  DEV_PROJECT_REF,
  EXPECTED_DEV_SUPABASE_URL,
  assertDevDatabaseUser,
  assertDevSeedTarget,
  assertDevSupabaseUrl,
  assertTestLoginPassword,
} from "./safety";

describe("seed script dev target safety checks", () => {
  const validUser = `postgres.${DEV_PROJECT_REF}`;

  it("accepts the exact development Supabase URL and matching DB user", () => {
    expect(
      assertDevSeedTarget({
        supabaseUrl: EXPECTED_DEV_SUPABASE_URL,
        dbUser: validUser,
      })
    ).toEqual({
      supabaseUrl: EXPECTED_DEV_SUPABASE_URL,
      dbUser: validUser,
    });
  });

  it("rejects a Supabase URL pointing to another project", () => {
    expect(() =>
      assertDevSupabaseUrl("https://otherprojectref12345.supabase.co")
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL must be exactly/);
  });

  it("rejects a Supabase URL with a trailing slash or different path", () => {
    expect(() =>
      assertDevSupabaseUrl(`${EXPECTED_DEV_SUPABASE_URL}/`)
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL must be exactly/);
  });

  it("rejects a missing Supabase URL", () => {
    expect(() => assertDevSupabaseUrl("")).toThrow(
      /Missing NEXT_PUBLIC_SUPABASE_URL/
    );
  });

  it("rejects a DB user that does not contain the dev project ref", () => {
    expect(() => assertDevDatabaseUser("postgres.otherprojectref")).toThrow(
      /must contain project ref/
    );
  });

  it("rejects combined check if either URL or DB user targets another project", () => {
    expect(() =>
      assertDevSeedTarget({
        supabaseUrl: "https://otherprojectref.supabase.co",
        dbUser: validUser,
      })
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL must be exactly/);

    expect(() =>
      assertDevSeedTarget({
        supabaseUrl: EXPECTED_DEV_SUPABASE_URL,
        dbUser: "postgres.otherprojectref",
      })
    ).toThrow(/must contain project ref/);
  });

  it("requires a test login password of at least 16 characters", () => {
    expect(assertTestLoginPassword("0123456789abcdef")).toBe(
      "0123456789abcdef"
    );
    expect(() => assertTestLoginPassword("too-short")).toThrow(
      /at least 16 characters/
    );
  });
});
