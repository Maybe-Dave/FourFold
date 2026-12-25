"use server";

import { revalidatePath } from "next/cache";
import { requireActiveLogin } from "@/lib/auth";
import type { Enums, Json } from "@/lib/supabase/database.types";

export type WelfareActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function value(formData: FormData, key: string): string {
  const field = formData.get(key);
  return typeof field === "string" ? field.trim() : "";
}

function errorState(message: string): WelfareActionState {
  return { status: "error", message };
}

function successState(message: string): WelfareActionState {
  return { status: "success", message };
}

function databaseError(code: string): WelfareActionState {
  if (code === "42501") return errorState("You are not allowed to make this change.");
  if (code === "FF409") return errorState("This follow-up changed. Reload and try again.");
  if (code === "P0002") return errorState("This follow-up is no longer available.");
  if (code === "23514" || code === "22023") {
    return errorState("Check the follow-up details and try again.");
  }
  return errorState("Could not save the follow-up. Please try again.");
}

function resultObject(
  result: Json
): Record<string, Json | undefined> | null {
  if (typeof result === "object" && result !== null && !Array.isArray(result)) {
    return result;
  }
  return null;
}

function responseCode(result: Json): string | null {
  const object = resultObject(result);
  return object && typeof object.code === "string" ? object.code : null;
}

function responseMessage(result: Json): WelfareActionState {
  const object = resultObject(result);
  const code = object && typeof object.code === "string" ? object.code : null;
  if (code === "changed_since_loaded") {
    return errorState("The list has changed. Reload before taking this name.");
  }
  if (code === "recently_contacted") {
    return errorState(
      "This person was contacted recently and is resting. Try again later."
    );
  }
  if (code === "already_taken") {
    const name =
      object && typeof object.taken_by_name === "string"
        ? object.taken_by_name
        : "another welfare worker";
    return errorState(`Already taken by ${name}.`);
  }
  if (code === "not_found") return errorState("This follow-up is no longer available.");
  if (code === "taken") return successState("Name taken.");
  if (code === "released") return successState("Name put back.");
  if (code === "saved") return successState("Follow-up saved.");
  return errorState("Could not save the follow-up. Please try again.");
}

function revalidateWelfare(memberId: string): void {
  revalidatePath("/welfare");
  revalidatePath(`/welfare/people/${memberId}`);
}

export async function takeFollowUpAction(
  _previous: WelfareActionState,
  formData: FormData
): Promise<WelfareActionState> {
  const { supabase } = await requireActiveLogin();
  const listId = value(formData, "list_id");
  const memberId = value(formData, "member_id");
  if (!ID_PATTERN.test(listId) || !ID_PATTERN.test(memberId)) {
    return errorState("This attendance entry is unavailable. Reload and try again.");
  }

  const { data, error } = await supabase.rpc("welfare_take_follow_up", {
    p_list_id: listId,
    p_member_id: memberId,
  });
  if (error) return databaseError(error.code);

  if (!responseCode(data)) {
    return errorState("Could not save the follow-up. Please try again.");
  }
  const state = responseMessage(data);
  if (state.status === "success") revalidateWelfare(memberId);
  return state;
}

export async function releaseFollowUpAction(
  _previous: WelfareActionState,
  formData: FormData
): Promise<WelfareActionState> {
  const { supabase } = await requireActiveLogin();
  const followUpId = value(formData, "follow_up_id");
  const memberId = value(formData, "member_id");
  const revision = Number(value(formData, "revision"));
  if (
    !ID_PATTERN.test(followUpId) ||
    !ID_PATTERN.test(memberId) ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  ) {
    return errorState("This follow-up changed. Reload and try again.");
  }

  const { data, error } = await supabase.rpc("welfare_release_follow_up", {
    p_follow_up_id: followUpId,
    p_expected_revision: revision,
  });
  if (error) return databaseError(error.code);

  if (!responseCode(data)) {
    return errorState("Could not save the follow-up. Please try again.");
  }
  const state = responseMessage(data);
  if (state.status === "success") revalidateWelfare(memberId);
  return state;
}

export async function recordFollowUpResultAction(
  _previous: WelfareActionState,
  formData: FormData
): Promise<WelfareActionState> {
  const { supabase } = await requireActiveLogin();
  const followUpId = value(formData, "follow_up_id");
  const memberId = value(formData, "member_id");
  const result = value(formData, "result");
  const revision = Number(value(formData, "revision"));
  const allowedResults: Enums<"follow_up_result">[] = [
    "reached",
    "no_answer",
    "travelling",
    "sick",
    "needs_visit",
    "moved_away",
  ];
  if (
    !ID_PATTERN.test(followUpId) ||
    !ID_PATTERN.test(memberId) ||
    !allowedResults.includes(result as Enums<"follow_up_result">) ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  ) {
    return errorState("Check the follow-up details and try again.");
  }

  const { data, error } = await supabase.rpc("welfare_record_follow_up_result", {
    p_follow_up_id: followUpId,
    p_result: result as Enums<"follow_up_result">,
    p_expected_revision: revision,
  });
  if (error) return databaseError(error.code);

  if (!responseCode(data)) {
    return errorState("Could not save the follow-up. Please try again.");
  }
  const state = responseMessage(data);
  if (state.status === "success") revalidateWelfare(memberId);
  return state;
}

export async function addFollowUpNoteAction(
  _previous: WelfareActionState,
  formData: FormData
): Promise<WelfareActionState> {
  const { supabase } = await requireActiveLogin();
  const followUpId = value(formData, "follow_up_id");
  const memberId = value(formData, "member_id");
  const body = value(formData, "body");
  if (
    !ID_PATTERN.test(followUpId) ||
    !ID_PATTERN.test(memberId) ||
    body.length < 1 ||
    body.length > 1000
  ) {
    return errorState("A note must contain 1 to 1000 characters.");
  }

  const { data, error } = await supabase.rpc("welfare_add_follow_up_note", {
    p_follow_up_id: followUpId,
    p_body: body,
  });
  if (error) return databaseError(error.code);

  if (!responseCode(data)) {
    return errorState("Could not save the follow-up. Please try again.");
  }
  const state = responseMessage(data);
  if (state.status === "success") revalidateWelfare(memberId);
  return state;
}
