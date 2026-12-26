"use client";

import { startTransition, useActionState } from "react";
import {
  updatePasswordAction,
  type FormState,
} from "@/app/auth-actions";
import { PasswordField } from "@/components/entry-fields";

const initialState: FormState = { message: "" };

export function SetPasswordForm() {
  const [state, formAction, pending] = useActionState(
    updatePasswordAction,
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
      <PasswordField
        label="New password"
        name="password"
        autoComplete="new-password"
        minLength={10}
      />
      <PasswordField
        label="Type the password again"
        name="confirmation"
        autoComplete="new-password"
        minLength={10}
      />
      {state.message ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending} className="w-full">
        {pending ? "Saving..." : "Set password"}
      </button>
    </form>
  );
}
