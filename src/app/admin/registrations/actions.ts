"use server";

import { revalidatePath } from "next/cache";
import { requireEditorOrSuperAdmin } from "@/lib/auth";
import { normalizePhoneNumber } from "@/lib/registration";
import { lagosToday } from "@/lib/dates";

export type RegistrationReviewState = {
  status: "idle" | "error" | "success";
  message: string;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function errorState(message: string): RegistrationReviewState {
  return { status: "error", message };
}

function reviewedElsewhere(): RegistrationReviewState {
  return errorState(
    "This entry was already reviewed by someone else. Refresh the queue before continuing."
  );
}

function dateError(code: string): RegistrationReviewState | null {
  return code === "22008"
    ? errorState("Birthday and first-visit dates cannot be in the future.")
    : null;
}

function reviewError(code: string): RegistrationReviewState {
  if (code === "P0002") return reviewedElsewhere();
  if (code === "23514") {
    return errorState(
      "The selected unit does not fit this person's gender or age group."
    );
  }
  return errorState("Could not save this review. Please try again.");
}

export async function confirmRegistrationNewAction(
  _previousState: RegistrationReviewState,
  formData: FormData
): Promise<RegistrationReviewState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const registrationId = field(formData, "registration_id");
  const fullName = field(formData, "full_name").replace(/\s+/g, " ");
  const phone = normalizePhoneNumber(field(formData, "phone"));
  const gender = field(formData, "gender");
  const phoneOwner = field(formData, "phone_owner");
  const unitId = field(formData, "unit_id");
  const birthday = optionalDate(field(formData, "birthday"));
  const firstVisitOn = optionalDate(field(formData, "first_visit_on"));
  const address = field(formData, "address");
  const email = field(formData, "email");
  const today = lagosToday();

  if (
    !UUID_PATTERN.test(registrationId) ||
    !UUID_PATTERN.test(unitId) ||
    !fullName ||
    fullName.length > 160 ||
    !phone ||
    (gender !== "male" && gender !== "female") ||
    (phoneOwner !== "self" && phoneOwner !== "parent") ||
    birthday === undefined ||
    firstVisitOn === undefined ||
    address.length > 500 ||
    email.length > 254 ||
    (email !== "" && !EMAIL_PATTERN.test(email))
  ) {
    return errorState("Check the corrected member details and try again.");
  }
  if (
    (birthday !== null && birthday > today) ||
    (firstVisitOn !== null && firstVisitOn > today)
  ) {
    return errorState("Birthday and first-visit dates cannot be in the future.");
  }

  const { error } = await supabase.rpc("admin_confirm_registration_new", {
    p_registration_id: registrationId,
    p_full_name: fullName,
    p_phone: phone,
    p_phone_owner: phoneOwner,
    p_gender: gender,
    p_birthday: birthday,
    p_address: address || null,
    p_email: email || null,
    p_unit_id: unitId,
    p_first_visit_on: firstVisitOn,
  });
  if (error) {
    return dateError(error.code) ?? reviewError(error.code);
  }

  revalidatePath("/admin/registrations");
  revalidatePath("/members");
  return { status: "success", message: "Registration confirmed as a new person." };
}

export async function confirmRegistrationExistingAction(
  _previousState: RegistrationReviewState,
  formData: FormData
): Promise<RegistrationReviewState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const registrationId = field(formData, "registration_id");
  const memberId = field(formData, "member_id");
  if (!UUID_PATTERN.test(registrationId) || !UUID_PATTERN.test(memberId)) {
    return errorState("Choose a valid member.");
  }

  const { error } = await supabase.rpc("admin_confirm_registration_existing", {
    p_registration_id: registrationId,
    p_member_id: memberId,
  });
  if (error) return reviewError(error.code);

  revalidatePath("/admin/registrations");
  return { status: "success", message: "Registration linked to the member." };
}

export async function rejectRegistrationAction(
  _previousState: RegistrationReviewState,
  formData: FormData
): Promise<RegistrationReviewState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const registrationId = field(formData, "registration_id");
  if (!UUID_PATTERN.test(registrationId)) {
    return errorState("Choose a valid registration.");
  }

  const { error } = await supabase.rpc("admin_reject_registration", {
    p_registration_id: registrationId,
  });
  if (error) return reviewError(error.code);

  revalidatePath("/admin/registrations");
  return { status: "success", message: "Registration rejected." };
}
