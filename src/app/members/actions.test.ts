import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, requireEditorOrSuperAdmin } = vi.hoisted(() => ({
  from: vi.fn(),
  requireEditorOrSuperAdmin: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireEditorOrSuperAdmin }));

import { saveMemberAction, type MemberActionState } from "./actions";

const initialState: MemberActionState = { status: "idle", message: "" };

describe("save member action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const branchQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "9a7f3805-a54b-4730-9da2-bd90e8a1339d" },
        error: null,
      }),
    };
    const memberQuery = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "23514", message: "private database detail" },
      }),
    };
    from.mockImplementation((table: string) =>
      table === "branches" ? branchQuery : memberQuery
    );
    requireEditorOrSuperAdmin.mockResolvedValue({
      supabase: { from },
    });
  });

  it("explains a gender and unit mismatch instead of showing a generic retry", async () => {
    const formData = new FormData();
    formData.set("full_name", "Made Up Person");
    formData.set("phone", "+2340000099002");
    formData.set("phone_owner", "self");
    formData.set("gender", "female");
    formData.set("unit_id", "9a7f3805-a54b-4730-9da2-bd90e8a1339e");
    formData.set("status", "first_timer");
    formData.set("birthday", "");
    formData.set("first_visit_on", "");
    formData.set("became_member_on", "");
    formData.set("address", "");
    formData.set("email", "");
    formData.set("inactive_reason", "");

    await expect(saveMemberAction(initialState, formData)).resolves.toEqual({
      status: "error",
      message: "The selected unit does not fit this person's gender.",
    });
  });
});
