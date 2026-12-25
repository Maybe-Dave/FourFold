import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireSuperAdmin,
  createAdminClient,
  revalidatePath,
  adminListLogins,
  getUserById,
  inviteUserByEmail,
  deleteUser,
  resetPasswordForEmail,
} = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  createAdminClient: vi.fn(),
  revalidatePath: vi.fn(),
  adminListLogins: vi.fn(),
  getUserById: vi.fn(),
  inviteUserByEmail: vi.fn(),
  deleteUser: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireSuperAdmin }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { resendInviteAction } from "./actions";

const loginId = "9a7f3805-a54b-4730-9da2-bd90e8a1339d";
const email = "member@example.com";
const login = {
  login_id: loginId,
  branch_id: "b2e44de8-d595-4e8c-a782-419463f5ce92",
  full_name: "Test Member",
  email,
  member_id: null,
  active: true,
  roles: ["viewer"],
  unit_ids: [],
};
const supabase = {
  rpc: adminListLogins,
  auth: { resetPasswordForEmail },
};
const authAdmin = {
  getUserById,
  inviteUserByEmail,
  deleteUser,
};

function form() {
  const formData = new FormData();
  formData.set("login_id", loginId);
  return formData;
}

describe("resendInviteAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireSuperAdmin.mockResolvedValue({ supabase });
    adminListLogins.mockResolvedValue({ data: [login], error: null });
    getUserById.mockResolvedValue({
      data: { user: { id: loginId, email, email_confirmed_at: null } },
      error: null,
    });
    inviteUserByEmail.mockResolvedValue({ error: null });
    resetPasswordForEmail.mockResolvedValue({ error: null });
    createAdminClient.mockReturnValue({ auth: { admin: authAdmin } });
  });

  it("resends an invite for an unconfirmed account without changing or deleting it", async () => {
    const result = await resendInviteAction(
      { message: "", status: "" },
      form()
    );

    expect(result).toEqual({
      status: "success",
      message: `Invitation resent to ${email}.`,
    });
    expect(requireSuperAdmin).toHaveBeenCalledOnce();
    expect(adminListLogins).toHaveBeenCalledWith("admin_list_logins");
    expect(getUserById).toHaveBeenCalledWith(loginId);
    expect(inviteUserByEmail).toHaveBeenCalledWith(email);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
    expect(adminListLogins).toHaveBeenCalledTimes(1);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("sends a password reset email to a confirmed account", async () => {
    getUserById.mockResolvedValue({
      data: {
        user: { id: loginId, email, email_confirmed_at: "2026-12-24T10:00:00Z" },
      },
      error: null,
    });

    const result = await resendInviteAction(
      { message: "", status: "" },
      form()
    );

    expect(result).toEqual({
      status: "success",
      message: `Password reset email sent to ${email}.`,
    });
    expect(resetPasswordForEmail).toHaveBeenCalledWith(email);
    expect(inviteUserByEmail).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("does not send anything for a switched-off login", async () => {
    adminListLogins.mockResolvedValue({
      data: [{ ...login, active: false }],
      error: null,
    });

    const result = await resendInviteAction(
      { message: "", status: "" },
      form()
    );

    expect(result).toEqual({
      status: "error",
      message: "Switch the login on before inviting.",
    });
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("never deletes an account when resending an invite fails", async () => {
    inviteUserByEmail.mockResolvedValue({
      error: { message: "Invite failed" },
    });

    const result = await resendInviteAction(
      { message: "", status: "" },
      form()
    );

    expect(result).toEqual({
      status: "error",
      message: `Invitation could not be resent to ${email}: Invite failed`,
    });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("does not send anything when the active-super-admin check fails", async () => {
    requireSuperAdmin.mockRejectedValue(new Error("Not authorized"));

    await expect(
      resendInviteAction({ message: "", status: "" }, form())
    ).rejects.toThrow("Not authorized");

    expect(adminListLogins).not.toHaveBeenCalled();
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
