"use client";

import { startTransition, useActionState } from "react";
import {
  updatePasswordAction,
  type FormState,
} from "@/app/auth-actions";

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
      <label>
        New password
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
        />
      </label>
      <label>
        Type the password again
        <input
          name="confirmation"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
        />
      </label>
      {state.message ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Set password"}
      </button>
    </form>
  );
}
