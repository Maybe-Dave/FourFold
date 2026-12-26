"use server";

import { requireActiveLogin } from "@/lib/auth";

export type PushActionResult = { ok: boolean; message: string };

type SubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceDescription?: string;
};

function isNonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export async function savePushSubscription(
  input: SubscriptionInput
): Promise<PushActionResult> {
  if (!isNonEmpty(input?.endpoint) || !isNonEmpty(input?.p256dh) || !isNonEmpty(input?.auth)) {
    return { ok: false, message: "That subscription was incomplete. Try again." };
  }
  const { supabase, user } = await requireActiveLogin();
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      login_id: user.id,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      device_description: isNonEmpty(input.deviceDescription)
        ? input.deviceDescription.slice(0, 200)
        : null,
    },
    { onConflict: "endpoint" }
  );
  if (error) {
    return { ok: false, message: "Could not save the subscription. Please try again." };
  }
  return { ok: true, message: "This device will now receive notifications." };
}

export async function removePushSubscription(endpoint: string): Promise<PushActionResult> {
  if (!isNonEmpty(endpoint)) {
    return { ok: false, message: "Nothing to remove." };
  }
  const { supabase } = await requireActiveLogin();
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", endpoint);
  if (error) {
    return { ok: false, message: "Could not turn off notifications on this device." };
  }
  return { ok: true, message: "This device will no longer receive notifications." };
}
