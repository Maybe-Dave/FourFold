"use server";

import { revalidatePath } from "next/cache";
import { requireActiveLogin, requireEditorOrSuperAdmin } from "@/lib/auth";
import type { Enums } from "@/lib/supabase/database.types";

export type AttendanceActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validTime(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [hours, minutes] = value.split(":").map(Number);
  return hours <= 23 && minutes <= 59;
}

function failure(message: string): AttendanceActionState {
  return { status: "error", message };
}

function databaseFailure(code: string): AttendanceActionState {
  if (code === "42501") return failure("You are not allowed to make this change.");
  if (code === "P0002") return failure("This attendance entry is unavailable. Refresh and try again.");
  if (code === "FF409") return failure("This list changed since you loaded it. Reload before approving.");
  if (code === "22023") return failure("Check the attendance details and try again.");
  if (code === "23514") return failure("This attendance entry cannot be changed in its current state.");
  return failure("Could not save attendance. Please try again.");
}

export async function assignAttendanceTakerAction(
  _previousState: AttendanceActionState,
  formData: FormData
): Promise<AttendanceActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const listId = field(formData, "list_id");
  const takerId = field(formData, "taker_id");
  if (!ID_PATTERN.test(listId) || !ID_PATTERN.test(takerId)) {
    return failure("Choose a valid attendance taker.");
  }

  const { error } = await supabase.rpc("admin_assign_attendance_taker", {
    p_list_id: listId,
    p_taker_id: takerId,
  });
  if (error) return databaseFailure(error.code);

  revalidatePath(`/attendance/lists/${listId}`);
  revalidatePath("/attendance");
  return { status: "success", message: "Attendance taker assigned." };
}

export async function confirmAttendanceListAction(
  _previousState: AttendanceActionState,
  formData: FormData
): Promise<AttendanceActionState> {
  const { supabase } = await requireActiveLogin();
  const listId = field(formData, "list_id");
  if (!ID_PATTERN.test(listId)) return failure("Choose a valid attendance list.");

  const { error } = await supabase.rpc("attendance_confirm_list", {
    p_list_id: listId,
  });
  if (error) return databaseFailure(error.code);

  revalidatePath(`/attendance/lists/${listId}`);
  revalidatePath("/attendance");
  return { status: "success", message: "Attendance list confirmed." };
}

export async function approveAttendanceListAction(
  _previousState: AttendanceActionState,
  formData: FormData
): Promise<AttendanceActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const listId = field(formData, "list_id");
  const expectedRevisionValue = field(formData, "expected_revision");
  const expectedRevision = Number(expectedRevisionValue);
  if (
    !ID_PATTERN.test(listId) ||
    !/^\d+$/.test(expectedRevisionValue) ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    return failure("Choose a valid attendance list.");
  }

  const { data, error } = await supabase.rpc("admin_approve_attendance_list", {
    p_list_id: listId,
    p_expected_revision: expectedRevision,
  });
  if (error) return databaseFailure(error.code);

  revalidatePath(`/attendance/lists/${listId}`);
  revalidatePath("/attendance");
  revalidatePath("/attendance/totals");
  return {
    status: "success",
    message: `Attendance approved. ${data} registration(s) are still waiting for review.`,
  };
}

export async function reopenAttendanceListAction(
  _previousState: AttendanceActionState,
  formData: FormData
): Promise<AttendanceActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const listId = field(formData, "list_id");
  if (!ID_PATTERN.test(listId)) return failure("Choose a valid attendance list.");

  const { error } = await supabase.rpc("admin_reopen_attendance_list", {
    p_list_id: listId,
  });
  if (error) return databaseFailure(error.code);

  revalidatePath(`/attendance/lists/${listId}`);
  revalidatePath("/attendance");
  revalidatePath("/attendance/totals");
  return { status: "success", message: "Attendance list reopened." };
}

export async function reviewAttendanceListAction(
  previousState: AttendanceActionState,
  formData: FormData
): Promise<AttendanceActionState> {
  const action = field(formData, "review_action");
  if (action === "approve") {
    return approveAttendanceListAction(previousState, formData);
  }
  if (action === "reopen") {
    return reopenAttendanceListAction(previousState, formData);
  }
  return failure("Choose a valid attendance action.");
}

export async function saveHeadcountsAction(
  _previousState: AttendanceActionState,
  formData: FormData
): Promise<AttendanceActionState> {
  const { supabase } = await requireActiveLogin();
  const serviceId = field(formData, "service_id");
  const adults = field(formData, "adults");
  const teens = field(formData, "teens");
  const children = field(formData, "children");
  if (
    !ID_PATTERN.test(serviceId) ||
    !/^\d+$/.test(adults) ||
    !/^\d+$/.test(teens) ||
    !/^\d+$/.test(children) ||
    [adults, teens, children].some(
      (count) => !Number.isSafeInteger(Number(count))
    )
  ) {
    return failure("Enter a zero-or-greater whole number for each group.");
  }

  const { error } = await supabase.rpc("attendance_save_headcounts", {
    p_service_id: serviceId,
    p_adults: Number(adults),
    p_teens: Number(teens),
    p_children: Number(children),
  });
  if (error) {
    if (error.code === "23514") {
      return failure("This service is in the future or cannot have headcounts.");
    }
    return databaseFailure(error.code);
  }

  revalidatePath(`/attendance/services/${serviceId}`);
  revalidatePath("/attendance");
  revalidatePath("/attendance/totals");
  return { status: "success", message: "Headcounts saved." };
}

export async function createServiceAction(
  _previousState: AttendanceActionState,
  formData: FormData
): Promise<AttendanceActionState> {
  const { supabase } = await requireEditorOrSuperAdmin();
  const name = field(formData, "name").replace(/\s+/g, " ");
  const kind = field(formData, "kind");
  const serviceDate = field(formData, "service_date");
  const startTime = field(formData, "start_time");

  if (!["sunday", "friday", "midweek", "other"].includes(kind)) {
    return failure("Choose a service type.");
  }
  if (!validDate(serviceDate)) {
    return failure("Choose a valid service date.");
  }

  if (kind === "sunday") {
    const weekday = new Date(`${serviceDate}T00:00:00.000Z`).getUTCDay();
    if (weekday !== 0) return failure("Choose a Sunday date.");

    const { error } = await supabase.rpc("admin_prepare_sunday", {
      p_service_date: serviceDate,
    });
    if (error) return databaseFailure(error.code);

    revalidatePath("/attendance");
    revalidatePath("/attendance/totals");
    return { status: "success", message: "Sunday lists are ready." };
  }

  if (startTime !== "" && !validTime(startTime)) {
    return failure("Enter a valid service start time.");
  }
  if (kind === "other" && !name) {
    return failure("Enter a name for this service.");
  }
  const serviceName =
    name || (kind === "friday" ? "Friday service" : "Midweek service");
  if (serviceName.length > 120) {
    return failure("Check the service details and try again.");
  }

  const { data: branch, error: branchError } = await supabase
    .from("branches")
    .select("id")
    .eq("name", "Main Branch")
    .eq("active", true)
    .limit(1)
    .maybeSingle();
  if (branchError || !branch) {
    return failure("Could not load the church branch. Please try again.");
  }

  const { error } = await supabase.from("services").insert({
    branch_id: branch.id,
    kind: kind as Enums<"service_kind">,
    service_date: serviceDate,
    start_time: startTime || null,
    name: serviceName,
  });
  if (error) {
    return error.code === "23505"
      ? failure("A Sunday service already exists for that date.")
      : databaseFailure(error.code);
  }

  revalidatePath("/attendance");
  return { status: "success", message: "Service added." };
}
