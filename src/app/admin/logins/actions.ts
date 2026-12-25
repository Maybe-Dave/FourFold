"use server";

import type { Enums } from "@/lib/supabase/database.types";
import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type AdminActionState = {
  message: string;
  status: "error" | "success" | "warning" | "";
};

const VALID_ROLES = [
  "super_admin",
  "attendance_taker",
  "editor",
  "welfare",
  "viewer",
] as const satisfies readonly Enums<"app_role">[];

function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formIds(formData: FormData, key: string): string[] | null {
  const values = formData.getAll(key);
  if (
    values.some(
      (value) =>
        typeof value !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          value
        )
    )
  ) {
    return null;
  }
  return values as string[];
}

function formRoles(formData: FormData): Enums<"app_role">[] | null {
  const values = formData.getAll("roles");
  if (
    values.some(
      (value) =>
        typeof value !== "string" ||
        !VALID_ROLES.includes(value as Enums<"app_role">)
    )
  ) {
    return null;
  }
  return values as Enums<"app_role">[];
}

async function getAdminLogin(
  supabase: Awaited<ReturnType<typeof requireSuperAdmin>>["supabase"],
  loginId: string
) {
  const { data, error } = await supabase.rpc("admin_list_logins");
  if (error) {
    throw new Error(`Could not load login details: ${error.message}`);
  }
  return data.find((login) => login.login_id === loginId) ?? null;
}

export async function inviteLoginAction(
  _previousState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const { supabase } = await requireSuperAdmin();
  const fullName = formString(formData, "full_name");
  const email = formString(formData, "email").toLowerCase();
  const memberId = formString(formData, "member_id") || null;
  const roles = formRoles(formData);
  const unitIds = formIds(formData, "unit_ids");

  if (
    !fullName ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    roles === null ||
    unitIds === null ||
    (memberId !== null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        memberId
      ))
  ) {
    return { status: "error", message: "Check the login details and try again." };
  }

  const { data: branches, error: branchError } = await supabase
    .from("branches")
    .select("id")
    .eq("name", "Main Branch")
    .limit(1);
  if (branchError) {
    throw new Error(`Could not find the main branch: ${branchError.message}`);
  }
  const branchId = branches[0]?.id;
  if (!branchId) {
    throw new Error("Main Branch is missing.");
  }

  const { data: existing, error: existingError } = await supabase.rpc(
    "admin_list_logins"
  );
  if (existingError) {
    throw new Error(`Could not check existing logins: ${existingError.message}`);
  }
  if (existing.some((login) => login.email.toLowerCase() === email)) {
    return {
      status: "error",
      message: "A login already exists for that email address.",
    };
  }

  // The logged-in user's RLS access cannot invite or remove Supabase Auth users.
  const admin = createAdminClient();
  const { data, error: inviteError } =
    await admin.auth.admin.inviteUserByEmail(email);
  if (inviteError) {
    return {
      status: "error",
      message: `Invitation failed: ${inviteError.message}`,
    };
  }
  const invitedUserId = data.user?.id;
  if (!invitedUserId) {
    throw new Error("Supabase Auth did not return the invited user's ID.");
  }

  const { error: saveError } = await supabase.rpc("admin_save_login", {
    p_login_id: invitedUserId,
    p_branch_id: branchId,
    p_full_name: fullName,
    p_email: email,
    p_member_id: memberId,
    p_roles: roles,
    p_unit_ids: unitIds,
  });

  if (saveError) {
    const { error: cleanupError } =
      await admin.auth.admin.deleteUser(invitedUserId);
    if (cleanupError) {
      return {
        status: "error",
        message: `Login saving failed (${saveError.message}); the invited Auth account could not be removed (${cleanupError.message}).`,
      };
    }
    return {
      status: "error",
      message: `Login saving failed and the invited Auth account was removed: ${saveError.message}`,
    };
  }

  revalidatePath("/admin/logins");
  return { status: "success", message: "Invitation sent and login saved." };
}

export async function updateLoginAction(
  _previousState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const { supabase } = await requireSuperAdmin();
  const loginId = formString(formData, "login_id");
  const memberId = formString(formData, "member_id") || null;
  const roles = formRoles(formData);
  const unitIds = formIds(formData, "unit_ids");

  if (
    !loginId ||
    roles === null ||
    unitIds === null ||
    (memberId !== null &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        memberId
      ))
  ) {
    return { status: "error", message: "Check the login details and try again." };
  }

  const login = await getAdminLogin(supabase, loginId);
  if (!login) {
    return { status: "error", message: "That login no longer exists." };
  }

  const { error } = await supabase.rpc("admin_save_login", {
    p_login_id: login.login_id,
    p_branch_id: login.branch_id,
    p_full_name: login.full_name,
    p_email: login.email,
    p_member_id: memberId,
    p_roles: roles,
    p_unit_ids: unitIds,
  });

  if (error) {
    return { status: "error", message: `Login changes failed: ${error.message}` };
  }
  revalidatePath("/admin/logins");
  return { status: "success", message: "Login changes saved." };
}

export async function setLoginActiveAction(
  _previousState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const { supabase } = await requireSuperAdmin();
  const loginId = formString(formData, "login_id");
  const activeText = formString(formData, "active");
  if (!loginId || (activeText !== "true" && activeText !== "false")) {
    return { status: "error", message: "Invalid login status request." };
  }
  const active = activeText === "true";
  const login = await getAdminLogin(supabase, loginId);
  if (!login) {
    return { status: "error", message: "That login no longer exists." };
  }
  if (login.active === active) {
    return { status: "success", message: "Login status is unchanged." };
  }

  const { error: databaseError } = await supabase.rpc(
    "admin_set_login_active",
    { p_login_id: loginId, p_active: active }
  );
  if (databaseError) {
    return {
      status: "error",
      message: `Login status could not be changed: ${databaseError.message}`,
    };
  }

  // Auth blocking is deliberately second: the database immediately rejects the next request.
  const admin = createAdminClient();
  const { error: authError } = await admin.auth.admin.updateUserById(loginId, {
    ban_duration: active ? "none" : "876000h",
  });
  if (authError) {
    revalidatePath("/admin/logins");
    return {
      status: "warning",
      message: `Database status was saved, but Supabase Auth was not updated. Retry the Auth update.`,
    };
  }
  revalidatePath("/admin/logins");
  return {
    status: "success",
    message: active ? "Login switched on." : "Login switched off.",
  };
}

export async function retryAuthSyncAction(
  _previousState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const { supabase } = await requireSuperAdmin();
  const loginId = formString(formData, "login_id");
  const login = await getAdminLogin(supabase, loginId);
  if (!login) {
    return { status: "error", message: "That login no longer exists." };
  }

  // Auth state must match the database; the database remains the access-control authority.
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(loginId, {
    ban_duration: login.active ? "none" : "876000h",
  });
  if (error) {
    return {
      status: "warning",
      message: "Supabase Auth still needs an update. Retry again later.",
    };
  }
  return { status: "success", message: "Supabase Auth now matches the login." };
}

export async function resendInviteAction(
  _previousState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const { supabase } = await requireSuperAdmin();
  const login = await getAdminLogin(supabase, formString(formData, "login_id"));
  if (!login) {
    return { status: "error", message: "That login no longer exists." };
  }
  if (!login.active) {
    return { status: "error", message: "Switch the login on before inviting." };
  }

  // Only Auth Admin can inspect invite confirmation state or send an invite for an existing user.
  const admin = createAdminClient();
  const { data, error: lookupError } = await admin.auth.admin.getUserById(
    login.login_id
  );
  if (lookupError || !data.user) {
    return {
      status: "error",
      message: `Could not check the account email status${lookupError ? `: ${lookupError.message}` : "."}`,
    };
  }

  if (data.user.email_confirmed_at) {
    const { error } = await supabase.auth.resetPasswordForEmail(login.email);
    if (error) {
      return {
        status: "error",
        message: `Password reset email could not be sent to ${login.email}: ${error.message}`,
      };
    }
    return {
      status: "success",
      message: `Password reset email sent to ${login.email}.`,
    };
  }

  const { error } = await admin.auth.admin.inviteUserByEmail(login.email);
  if (error) {
    return {
      status: "error",
      message: `Invitation could not be resent to ${login.email}: ${error.message}`,
    };
  }
  return {
    status: "success",
    message: `Invitation resent to ${login.email}.`,
  };
}
