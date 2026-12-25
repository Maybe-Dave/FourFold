"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Enums } from "@/lib/supabase/database.types";
import { normalizePhoneNumber } from "@/lib/registration";
import { lagosToday } from "@/lib/dates";
import { requireEditorOrSuperAdmin } from "@/lib/auth";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INACTIVE_REASONS = ["moved_away", "passed_away", "other"] as const;
const TITLE_LEVELS = ["leader", "assistant", "other"] as const;
const SPECIAL_DATE_KINDS = ["wedding_anniversary", "other"] as const;

export type MemberActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalDate(value: string): string | null | undefined {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return value;
}

function failed(message: string): MemberActionState {
  return { status: "error", message };
}

function succeeded(message: string): MemberActionState {
  return { status: "success", message };
}

export async function saveMemberAction(
  _previousState: MemberActionState,
  formData: FormData
): Promise<MemberActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const memberId = field(formData, "member_id");
  const fullName = field(formData, "full_name").replace(/\s+/g, " ");
  const phone = normalizePhoneNumber(field(formData, "phone"));
  const phoneOwner = field(formData, "phone_owner");
  const gender = field(formData, "gender");
  const unitId = field(formData, "unit_id");
  const status = field(formData, "status");
  const inactiveReason = field(formData, "inactive_reason");
  const birthday = optionalDate(field(formData, "birthday"));
  const firstVisitOn = optionalDate(field(formData, "first_visit_on"));
  const becameMemberOn = optionalDate(field(formData, "became_member_on"));
  const address = field(formData, "address");
  const email = field(formData, "email");

  if (
    (memberId !== "" && !UUID_PATTERN.test(memberId)) ||
    !fullName ||
    fullName.length > 160 ||
    !phone ||
    (phoneOwner !== "self" && phoneOwner !== "parent") ||
    (gender !== "male" && gender !== "female") ||
    !UUID_PATTERN.test(unitId) ||
    !["first_timer", "member", "inactive"].includes(status) ||
    birthday === undefined ||
    firstVisitOn === undefined ||
    becameMemberOn === undefined ||
    (birthday !== null && birthday > lagosToday()) ||
    (firstVisitOn !== null && firstVisitOn > lagosToday()) ||
    address.length > 500 ||
    email.length > 254 ||
    (email !== "" && !EMAIL_PATTERN.test(email)) ||
    (status === "inactive" &&
      !INACTIVE_REASONS.includes(
        inactiveReason as (typeof INACTIVE_REASONS)[number]
      ))
  ) {
    return failed("Check the member details and try again.");
  }

  const { data: branch, error: branchError } = await supabase
    .from("branches")
    .select("id")
    .eq("name", "Main Branch")
    .limit(1)
    .maybeSingle();
  if (branchError) return failed("Could not load the branch. Please try again.");
  if (!branch) return failed("Main Branch is unavailable.");

  const payload = {
    branch_id: branch.id,
    full_name: fullName,
    phone,
    phone_owner: phoneOwner as Enums<"phone_owner_type">,
    gender: gender as Enums<"gender_type">,
    birthday,
    address: address || null,
    email: email || null,
    unit_id: unitId,
    status: status as Enums<"member_status">,
    inactive_reason:
      status === "inactive"
        ? (inactiveReason as Enums<"inactive_reason_type">)
        : null,
    first_visit_on: firstVisitOn,
    became_member_on: becameMemberOn,
  };

  let savedId = memberId;
  if (memberId) {
    const { data, error } = await supabase
      .from("members")
      .update(payload)
      .eq("id", memberId)
      .select("id")
      .maybeSingle();
    if (error) {
      return error.code === "23514"
        ? failed("The selected unit does not fit this person's gender.")
        : failed("Could not save this member. Please try again.");
    }
    if (!data) return failed("This member no longer exists.");
    savedId = data.id;
  } else {
    const { data, error } = await supabase
      .from("members")
      .insert(payload)
      .select("id")
      .single();
    if (error) {
      return error.code === "23514"
        ? failed("The selected unit does not fit this person's gender.")
        : failed("Could not add this member. Please try again.");
    }
    savedId = data.id;
  }

  revalidatePath("/members");
  revalidatePath(`/members/${savedId}`);
  redirect(`/members/${savedId}`);
}

export async function addMemberDepartmentAction(
  _previousState: MemberActionState,
  formData: FormData
): Promise<MemberActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const memberId = field(formData, "member_id");
  const departmentId = field(formData, "department_id");
  if (!UUID_PATTERN.test(memberId) || !UUID_PATTERN.test(departmentId)) {
    return failed("Choose a valid department.");
  }
  const { error } = await supabase
    .from("member_departments")
    .insert({ member_id: memberId, department_id: departmentId });
  if (error && error.code !== "23505") {
    return failed("Could not add the department. Please try again.");
  }
  revalidatePath(`/members/${memberId}`);
  return succeeded("Department saved.");
}

export async function removeMemberDepartmentAction(
  _previousState: MemberActionState,
  formData: FormData
): Promise<MemberActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const memberId = field(formData, "member_id");
  const departmentId = field(formData, "department_id");
  if (!UUID_PATTERN.test(memberId) || !UUID_PATTERN.test(departmentId)) {
    return failed("Choose a valid department.");
  }
  const { error } = await supabase
    .from("member_departments")
    .delete()
    .eq("member_id", memberId)
    .eq("department_id", departmentId);
  if (error) return failed("Could not remove the department. Please try again.");
  revalidatePath(`/members/${memberId}`);
  return succeeded("Department removed.");
}

export async function saveTitleAction(
  _previousState: MemberActionState,
  formData: FormData
): Promise<MemberActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const memberId = field(formData, "member_id");
  const titleId = field(formData, "title_id");
  const name = field(formData, "name");
  const level = field(formData, "level");
  const departmentId = field(formData, "department_id");
  const unitId = field(formData, "unit_id");
  const startsOn = optionalDate(field(formData, "starts_on"));
  const endsOn = optionalDate(field(formData, "ends_on"));

  if (
    !UUID_PATTERN.test(memberId) ||
    (titleId !== "" && !UUID_PATTERN.test(titleId)) ||
    !name ||
    name.length > 160 ||
    !TITLE_LEVELS.includes(level as (typeof TITLE_LEVELS)[number]) ||
    (departmentId !== "" && unitId !== "") ||
    startsOn === null ||
    startsOn === undefined ||
    endsOn === undefined ||
    (departmentId !== "" && !UUID_PATTERN.test(departmentId)) ||
    (unitId !== "" && !UUID_PATTERN.test(unitId))
  ) {
    return failed("Check the title details and try again.");
  }

  const payload = {
    name,
    level: level as Enums<"title_level">,
    department_id: departmentId || null,
    unit_id: unitId || null,
    starts_on: startsOn,
    ends_on: endsOn,
  };

  if (titleId) {
    const { error } = await supabase
      .from("titles")
      .update(payload)
      .eq("id", titleId)
      .eq("member_id", memberId);
    if (error) return failed("Could not update the title. Please try again.");
  } else {
    const { error } = await supabase
      .from("titles")
      .insert({ ...payload, member_id: memberId });
    if (error) return failed("Could not add the title. Please try again.");
  }
  revalidatePath(`/members/${memberId}`);
  return succeeded(titleId ? "Title updated." : "Title added.");
}

export async function saveSpecialDateAction(
  _previousState: MemberActionState,
  formData: FormData
): Promise<MemberActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const memberId = field(formData, "member_id");
  const specialDateId = field(formData, "special_date_id");
  const kind = field(formData, "kind");
  const label = field(formData, "label");
  const date = optionalDate(field(formData, "date"));
  if (
    !UUID_PATTERN.test(memberId) ||
    (specialDateId !== "" && !UUID_PATTERN.test(specialDateId)) ||
    !SPECIAL_DATE_KINDS.includes(kind as (typeof SPECIAL_DATE_KINDS)[number]) ||
    !label ||
    label.length > 160 ||
    date === null ||
    date === undefined
  ) {
    return failed("Check the special date details and try again.");
  }

  const payload = {
    kind: kind as Enums<"special_date_kind">,
    label,
    date,
  };
  if (specialDateId) {
    const { error } = await supabase
      .from("special_dates")
      .update(payload)
      .eq("id", specialDateId)
      .eq("member_id", memberId);
    if (error) {
      return failed("Could not update the special date. Please try again.");
    }
  } else {
    const { error } = await supabase
      .from("special_dates")
      .insert({ ...payload, member_id: memberId });
    if (error) {
      return failed("Could not add the special date. Please try again.");
    }
  }
  revalidatePath(`/members/${memberId}`);
  return succeeded(specialDateId ? "Special date updated." : "Special date added.");
}

export async function deleteSpecialDateAction(
  _previousState: MemberActionState,
  formData: FormData
): Promise<MemberActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const memberId = field(formData, "member_id");
  const specialDateId = field(formData, "special_date_id");
  if (!UUID_PATTERN.test(memberId) || !UUID_PATTERN.test(specialDateId)) {
    return failed("Choose a valid special date.");
  }
  const { error } = await supabase.rpc("admin_delete_special_date", {
    p_special_date_id: specialDateId,
  });
  if (error) return failed("Could not remove the special date. Please try again.");
  revalidatePath(`/members/${memberId}`);
  return succeeded("Special date removed.");
}
