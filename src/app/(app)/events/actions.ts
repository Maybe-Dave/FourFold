"use server";

import { revalidatePath } from "next/cache";
import { requireActiveLogin } from "@/lib/auth";
import type { Json } from "@/lib/supabase/database.types";

export type EventActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// A browser datetime-local value, e.g. 2027-02-01T10:00 (optionally with seconds).
const LOCAL_DATETIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

function value(formData: FormData, key: string): string {
  const field = formData.get(key);
  return typeof field === "string" ? field.trim() : "";
}

function ids(formData: FormData, key: string): string[] {
  return formData
    .getAll(key)
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => ID_PATTERN.test(entry));
}

function errorState(message: string): EventActionState {
  return { status: "error", message };
}

function successState(message: string): EventActionState {
  return { status: "success", message };
}

function databaseError(code: string): EventActionState {
  if (code === "42501") return errorState("You are not allowed to make this change.");
  return errorState("Could not save the event. Please try again.");
}

function responseCode(result: Json): string | null {
  if (typeof result === "object" && result !== null && !Array.isArray(result)) {
    const code = (result as Record<string, Json | undefined>).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

export async function createEventAction(
  _previous: EventActionState,
  formData: FormData
): Promise<EventActionState> {
  const { supabase } = await requireActiveLogin();
  const title = value(formData, "title");
  const details = value(formData, "details");
  const place = value(formData, "place");
  const startsAt = value(formData, "starts_at");
  const endsAt = value(formData, "ends_at");
  const forEveryone = formData.get("for_everyone") === "on";
  const unitIds = ids(formData, "unit_ids");
  const departmentIds = ids(formData, "department_ids");

  if (title.length < 1 || title.length > 120) {
    return errorState("A title must be 1 to 120 characters.");
  }
  if (!LOCAL_DATETIME_PATTERN.test(startsAt)) {
    return errorState("Choose when the event starts.");
  }
  if (endsAt && !LOCAL_DATETIME_PATTERN.test(endsAt)) {
    return errorState("Check the end time.");
  }
  if (!forEveryone && unitIds.length === 0 && departmentIds.length === 0) {
    return errorState("Choose everyone, or pick at least one unit or department.");
  }

  const { data, error } = await supabase.rpc("admin_create_event", {
    p_title: title,
    p_details: details ? details : null,
    p_place: place ? place : null,
    p_starts_at: startsAt,
    p_ends_at: endsAt ? endsAt : null,
    p_for_everyone: forEveryone,
    p_unit_ids: forEveryone ? [] : unitIds,
    p_department_ids: forEveryone ? [] : departmentIds,
  });
  if (error) return databaseError(error.code);

  const code = responseCode(data);
  if (code === "created") {
    revalidatePath("/events");
    return successState("Event created.");
  }
  if (code === "title_required") return errorState("Enter a title.");
  if (code === "start_required") return errorState("Choose when the event starts.");
  if (code === "ends_before_starts") return errorState("The end time is before the start time.");
  if (code === "no_audience") {
    return errorState("Choose everyone, or pick at least one unit or department.");
  }
  if (code === "invalid_audience") return errorState("Choose valid units and departments.");
  return errorState("Could not create the event. Please try again.");
}

export async function cancelEventAction(
  _previous: EventActionState,
  formData: FormData
): Promise<EventActionState> {
  const { supabase } = await requireActiveLogin();
  const eventId = value(formData, "event_id");
  if (!ID_PATTERN.test(eventId)) {
    return errorState("That event is no longer there. Reload and try again.");
  }

  const { data, error } = await supabase.rpc("admin_cancel_event", {
    p_event_id: eventId,
  });
  if (error) return databaseError(error.code);

  const code = responseCode(data);
  if (code === "cancelled") {
    revalidatePath("/events");
    return successState("Event cancelled.");
  }
  if (code === "not_found") return errorState("That event is already cancelled or gone.");
  return errorState("Could not cancel the event. Please try again.");
}
