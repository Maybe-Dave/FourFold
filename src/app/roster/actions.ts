"use server";

import { revalidatePath } from "next/cache";
import { requireActiveLogin } from "@/lib/auth";
import type { Json } from "@/lib/supabase/database.types";

export type RosterActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function value(formData: FormData, key: string): string {
  const field = formData.get(key);
  return typeof field === "string" ? field.trim() : "";
}

function errorState(message: string): RosterActionState {
  return { status: "error", message };
}

function successState(message: string): RosterActionState {
  return { status: "success", message };
}

function databaseError(code: string): RosterActionState {
  if (code === "42501") return errorState("You are not allowed to make this change.");
  return errorState("Could not save the change. Please try again.");
}

function resultObject(result: Json): Record<string, Json | undefined> | null {
  if (typeof result === "object" && result !== null && !Array.isArray(result)) {
    return result;
  }
  return null;
}

function responseCode(result: Json): string | null {
  const object = resultObject(result);
  return object && typeof object.code === "string" ? object.code : null;
}

function month(formData: FormData, key: string): number {
  return Number.parseInt(value(formData, key), 10);
}

function isMonth(month: number): boolean {
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

function isYear(year: number): boolean {
  return Number.isInteger(year) && year >= 2000 && year <= 2100;
}

export async function saveActivityAction(
  _previous: RosterActionState,
  formData: FormData
): Promise<RosterActionState> {
  const { supabase } = await requireActiveLogin();
  const name = value(formData, "name");
  const sortOrder = Number.parseInt(value(formData, "sort_order") || "0", 10);
  // The checkbox is only present on the edit form; a new duty starts in use.
  const active =
    value(formData, "active_set") === "1" ? formData.get("active") === "on" : true;
  const id = value(formData, "id");
  if (name.length < 1 || name.length > 80) {
    return errorState("A duty name must be 1 to 80 characters.");
  }
  if (id && !ID_PATTERN.test(id)) {
    return errorState("That duty is no longer there. Reload and try again.");
  }

  const { data, error } = await supabase.rpc("admin_save_activity", {
    p_name: name,
    p_sort_order: Number.isSafeInteger(sortOrder) ? sortOrder : 0,
    p_active: active,
    p_id: id ? id : null,
  });
  if (error) return databaseError(error.code);

  const code = responseCode(data);
  if (code === "saved") {
    revalidatePath("/roster/activities");
    revalidatePath("/roster");
    return successState("Duty saved.");
  }
  if (code === "duplicate_name") return errorState("A duty with that name already exists.");
  if (code === "name_required") return errorState("Enter a duty name.");
  if (code === "not_found") return errorState("That duty is no longer there. Reload and try again.");
  return errorState("Could not save the duty. Please try again.");
}

export async function addRosterEntryAction(
  _previous: RosterActionState,
  formData: FormData
): Promise<RosterActionState> {
  const { supabase } = await requireActiveLogin();
  const serviceId = value(formData, "service_id");
  const activityId = value(formData, "activity_id");
  const loginId = value(formData, "login_id");
  const note = value(formData, "note");
  if (!ID_PATTERN.test(serviceId) || !ID_PATTERN.test(activityId) || !ID_PATTERN.test(loginId)) {
    return errorState("Choose a service, a duty and a person.");
  }
  if (note.length > 200) return errorState("A note must be 200 characters or fewer.");

  const { data, error } = await supabase.rpc("admin_add_roster_entry", {
    p_service_id: serviceId,
    p_activity_id: activityId,
    p_login_id: loginId,
    p_note: note ? note : null,
  });
  if (error) return databaseError(error.code);

  const code = responseCode(data);
  if (code === "added") {
    revalidatePath("/roster");
    return successState("Duty added.");
  }
  if (code === "duplicate") return errorState("That person already has this duty for this service.");
  if (code === "invalid_choice") return errorState("Choose a valid service, duty and person.");
  return errorState("Could not add the duty. Please try again.");
}

export async function updateRosterEntryAction(
  _previous: RosterActionState,
  formData: FormData
): Promise<RosterActionState> {
  const { supabase } = await requireActiveLogin();
  const entryId = value(formData, "entry_id");
  const activityId = value(formData, "activity_id");
  const loginId = value(formData, "login_id");
  const note = value(formData, "note");
  if (!ID_PATTERN.test(entryId) || !ID_PATTERN.test(activityId) || !ID_PATTERN.test(loginId)) {
    return errorState("Choose a duty and a person.");
  }
  if (note.length > 200) return errorState("A note must be 200 characters or fewer.");

  const { data, error } = await supabase.rpc("admin_update_roster_entry", {
    p_entry_id: entryId,
    p_activity_id: activityId,
    p_login_id: loginId,
    p_note: note ? note : null,
  });
  if (error) return databaseError(error.code);

  const code = responseCode(data);
  if (code === "updated") {
    revalidatePath("/roster");
    return successState("Duty changed.");
  }
  if (code === "duplicate") return errorState("That person already has this duty for this service.");
  if (code === "invalid_choice") return errorState("Choose a valid duty and person.");
  if (code === "not_found") return errorState("That duty is no longer there. Reload and try again.");
  return errorState("Could not change the duty. Please try again.");
}

export async function removeRosterEntryAction(
  _previous: RosterActionState,
  formData: FormData
): Promise<RosterActionState> {
  const { supabase } = await requireActiveLogin();
  const entryId = value(formData, "entry_id");
  if (!ID_PATTERN.test(entryId)) {
    return errorState("That duty is no longer there. Reload and try again.");
  }

  const { data, error } = await supabase.rpc("admin_remove_roster_entry", {
    p_entry_id: entryId,
  });
  if (error) return databaseError(error.code);

  const code = responseCode(data);
  if (code === "removed") {
    revalidatePath("/roster");
    return successState("Duty removed.");
  }
  if (code === "not_found") return errorState("That duty is no longer there. Reload and try again.");
  return errorState("Could not remove the duty. Please try again.");
}

export async function copyRosterMonthAction(
  _previous: RosterActionState,
  formData: FormData
): Promise<RosterActionState> {
  const { supabase } = await requireActiveLogin();
  const sourceYear = month(formData, "source_year");
  const sourceMonth = month(formData, "source_month");
  const targetYear = month(formData, "target_year");
  const targetMonth = month(formData, "target_month");
  if (
    !isYear(sourceYear) ||
    !isMonth(sourceMonth) ||
    !isYear(targetYear) ||
    !isMonth(targetMonth)
  ) {
    return errorState("Choose which month to copy from.");
  }

  const { data, error } = await supabase.rpc("admin_copy_roster_month", {
    p_source_year: sourceYear,
    p_source_month: sourceMonth,
    p_target_year: targetYear,
    p_target_month: targetMonth,
  });
  if (error) return databaseError(error.code);

  const object = resultObject(data);
  const code = object && typeof object.code === "string" ? object.code : null;
  if (code === "copied") {
    const added = object && typeof object.entries_added === "number" ? object.entries_added : 0;
    revalidatePath("/roster");
    return successState(
      added === 1 ? "Copied 1 duty from the previous month." : `Copied ${added} duties from the previous month.`
    );
  }
  if (code === "same_month") return errorState("Choose a different month to copy from.");
  return errorState("Could not copy the roster. Please try again.");
}
