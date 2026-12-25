"use server";

import { revalidatePath } from "next/cache";
import { requireActiveLogin } from "@/lib/auth";

export type NotificationActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function value(formData: FormData, key: string): string {
  const field = formData.get(key);
  return typeof field === "string" ? field.trim() : "";
}

function errorState(message: string): NotificationActionState {
  return { status: "error", message };
}

export async function markReadAction(
  _previous: NotificationActionState,
  formData: FormData
): Promise<NotificationActionState> {
  const { supabase } = await requireActiveLogin();
  const id = value(formData, "id");
  if (!ID_PATTERN.test(id)) {
    return errorState("That notification is no longer there.");
  }
  const { error } = await supabase.rpc("notifications_mark_read", { p_id: id });
  if (error) return errorState("Could not update the notification. Please try again.");
  revalidatePath("/notifications");
  return { status: "success", message: "" };
}

export async function markAllReadAction(
  _previous: NotificationActionState,
  _formData: FormData
): Promise<NotificationActionState> {
  const { supabase } = await requireActiveLogin();
  const { error } = await supabase.rpc("notifications_mark_all_read");
  if (error) return errorState("Could not update your notifications. Please try again.");
  revalidatePath("/notifications");
  return { status: "success", message: "All caught up." };
}
