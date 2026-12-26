"use server";

import {
  REGISTRATION_RETRY_MESSAGE,
  REGISTRATION_THANK_YOU,
  validateRegistrationForm,
  type RegistrationField,
  type RegistrationGroup,
} from "@/lib/registration";
import { createAdminClient } from "@/lib/supabase/admin";

export type RegistrationActionState = {
  status: "idle" | "error" | "success";
  message: string;
  field?: RegistrationField;
};

async function submitRegistration(
  formData: FormData,
  serviceGroup: RegistrationGroup
): Promise<RegistrationActionState> {
  const result = validateRegistrationForm(formData, serviceGroup);
  if (result.kind === "bot") {
    return { status: "success", message: REGISTRATION_THANK_YOU };
  }
  if (result.kind === "invalid") {
    return { status: "error", message: result.message, field: result.field };
  }

  const { values } = result;
  // Anonymous registrations cannot execute this service_role-only function through the caller's own database access.
  const admin = createAdminClient();
  const { error } = await admin.rpc("submit_registration", {
    p_submission_id: values.submissionId,
    p_service_group: values.serviceGroup,
    p_full_name: values.fullName,
    p_phone: values.phone,
    p_gender: values.gender,
    p_birthday: values.birthday,
    p_address: values.address,
    p_email: values.email,
  });

  if (error?.code === "P0001" && error.message === REGISTRATION_RETRY_MESSAGE) {
    return { status: "error", message: REGISTRATION_RETRY_MESSAGE };
  }
  if (error) {
    console.error(error.code);
    return {
      status: "error",
      message: "Registration could not be sent. Please try again.",
    };
  }

  return { status: "success", message: REGISTRATION_THANK_YOU };
}

export async function registerAdultsAction(
  _previousState: RegistrationActionState,
  formData: FormData
): Promise<RegistrationActionState> {
  return submitRegistration(formData, "adults");
}

export async function registerTeensAction(
  _previousState: RegistrationActionState,
  formData: FormData
): Promise<RegistrationActionState> {
  return submitRegistration(formData, "teens");
}

export async function registerChildrenAction(
  _previousState: RegistrationActionState,
  formData: FormData
): Promise<RegistrationActionState> {
  return submitRegistration(formData, "children");
}

