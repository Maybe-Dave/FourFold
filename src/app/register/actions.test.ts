import { beforeEach, describe, expect, it, vi } from "vitest";

const { createAdminClient, rpc } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

import {
  registerAdultsAction,
  type RegistrationActionState,
} from "./actions";
import {
  REGISTRATION_RETRY_MESSAGE,
  REGISTRATION_THANK_YOU,
} from "@/lib/registration";

function form(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set("submission_id", "9a7f3805-a54b-4730-9da2-bd90e8a1339d");
  formData.set("full_name", "Made Up Person");
  formData.set("phone", "+2340000099002");
  formData.set("gender", "female");
  formData.set("consent", "yes");
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  return formData;
}

const initialState: RegistrationActionState = { status: "idle", message: "" };

describe("public registration actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: undefined, error: null });
    createAdminClient.mockReturnValue({ rpc });
  });

  it("returns the ordinary thank-you for a trapped form without saving", async () => {
    const result = await registerAdultsAction(
      initialState,
      form({ website: "bot-filled" })
    );

    expect(result).toEqual({ status: "success", message: REGISTRATION_THANK_YOU });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("returns the same thank-you after a saved or repeated submission", async () => {
    const first = await registerAdultsAction(initialState, form());
    rpc.mockResolvedValue({ data: undefined, error: null });
    const retry = await registerAdultsAction(initialState, form());

    expect(first).toEqual({ status: "success", message: REGISTRATION_THANK_YOU });
    expect(retry).toEqual(first);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("shows only the short retry message when the database rate limit is reached", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: REGISTRATION_RETRY_MESSAGE },
    });
    await expect(registerAdultsAction(initialState, form())).resolves.toEqual({
      status: "error",
      message: REGISTRATION_RETRY_MESSAGE,
    });
  });

  it("logs only the database error code when saving fails", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({
      data: null,
      error: {
        code: "XX000",
        message: "Made Up Person +2340000099002 private database details",
      },
    });

    try {
      await registerAdultsAction(initialState, form());

      expect(errorLog.mock.calls).toEqual([["XX000"]]);
    } finally {
      errorLog.mockRestore();
    }
  });

  it("does not call the database when required fields are missing", async () => {
    await expect(
      registerAdultsAction(initialState, form({ consent: "" }))
    ).resolves.toMatchObject({ status: "error" });
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
