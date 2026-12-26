import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireEditorOrSuperAdmin, rpc } = vi.hoisted(() => ({
  requireEditorOrSuperAdmin: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireEditorOrSuperAdmin }));

import {
  confirmRegistrationNewAction,
  type RegistrationReviewState,
} from "./actions";

const initialState: RegistrationReviewState = { status: "idle", message: "" };

function form(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set("registration_id", "9a7f3805-a54b-4730-9da2-bd90e8a1339d");
  formData.set("full_name", "Made Up Person");
  formData.set("phone", "+2340000099002");
  formData.set("phone_owner", "self");
  formData.set("gender", "female");
  formData.set("unit_id", "9a7f3805-a54b-4730-9da2-bd90e8a1339e");
  formData.set("birthday", "");
  formData.set("first_visit_on", "");
  formData.set("address", "");
  formData.set("email", "");
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  return formData;
}

describe("registration review action errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: null, error: null });
    requireEditorOrSuperAdmin.mockResolvedValue({
      supabase: { rpc },
    });
  });

  it("explains that a registration was already reviewed without exposing database text", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "P0002", message: "private raw database detail" },
    });

    await expect(
      confirmRegistrationNewAction(initialState, form())
    ).resolves.toEqual({
      status: "error",
      message:
        "This entry was already reviewed by someone else. Refresh the queue before continuing.",
    });
  });

  it("explains unit incompatibility without exposing database text", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "23514", message: "private raw database detail" },
    });

    const result = await confirmRegistrationNewAction(initialState, form());
    expect(result).toEqual({
      status: "error",
      message: "The selected unit does not fit this person's gender or age group.",
    });
    expect(result.message).not.toContain("private raw database detail");
  });
});
