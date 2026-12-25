"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function confirmAction(formData: FormData): Promise<void> {
  const tokenHash = formData.get("token_hash");
  const type = formData.get("type");

  if (
    typeof tokenHash !== "string" ||
    !tokenHash ||
    (type !== "invite" && type !== "recovery")
  ) {
    redirect("/auth/confirm?error=invalid");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });

  if (error) {
    redirect("/auth/confirm?error=invalid");
  }

  redirect("/set-password");
}
