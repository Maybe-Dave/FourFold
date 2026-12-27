"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { signInAction, type FormState } from "@/app/auth-actions";
import { EmailField, PasswordField } from "@/components/entry-fields";

const initialState: FormState = { message: "" };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(
    signInAction,
    initialState
  );

  return (
    <form
      action={formAction}
      // Keeps what was typed after an error. The action above still covers a
      // press before the page has finished loading.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <EmailField />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
      />
      {state.message ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending} className="w-full">
        {pending ? "Signing in..." : "Sign in"}
      </button>
      <Link
        href="/forgot-password"
        className="-my-2 flex min-h-12 w-full items-center justify-center font-semibold text-red no-underline"
      >
        Forgot your password?
      </Link>
    </form>
  );
}
