"use server";

import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type FormState = { message: string };

const GENERIC_SIGN_IN_MESSAGE = "Email or password is incorrect.";
const RESET_MESSAGE =
  "If an account matches that email, password reset instructions will be sent.";

export async function signInAction(
  _previousState: FormState,
  formData: FormData
): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { message: GENERIC_SIGN_IN_MESSAGE };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    return { message: GENERIC_SIGN_IN_MESSAGE };
  }

  const { data: login, error: loginError } = await supabase
    .from("logins")
    .select("id, active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (loginError) {
    await supabase.auth.signOut();
    throw new Error(`Could not verify the active login: ${loginError.message}`);
  }

  if (!login?.active) {
    await supabase.auth.signOut();
    return { message: GENERIC_SIGN_IN_MESSAGE };
  }

  redirect("/dashboard");
}

export async function forgotPasswordAction(
  _previousState: FormState,
  formData: FormData
): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) {
      console.error(
        `[forgot-password] Supabase reset request failed (${error.status ?? "unknown"}).`
      );
    }
  }

  return { message: RESET_MESSAGE };
}

export async function updatePasswordAction(
  _previousState: FormState,
  formData: FormData
): Promise<FormState> {
  const { supabase } = await requireActiveLogin();
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (password.length < 10) {
    return { message: "Use a password with at least 10 characters." };
  }

  if (password !== confirmation) {
    return { message: "The passwords do not match." };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error?.code === "same_password") {
    return { message: "That is already your password. Choose a different one." };
  }
  if (error?.code === "weak_password") {
    return { message: "That password is too easy to guess. Choose another one." };
  }
  if (error) {
    return { message: "Password could not be updated. Please try again." };
  }

  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  const { supabase } = await requireActiveLogin();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(`Could not sign out: ${error.message}`);
  }

  redirect("/login");
}
