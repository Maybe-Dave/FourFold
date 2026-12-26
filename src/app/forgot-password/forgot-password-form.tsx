"use client";

import { startTransition, useActionState } from "react";
import {
  forgotPasswordAction,
  type FormState,
} from "@/app/auth-actions";

const initialState: FormState = { message: "" };

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(
    forgotPasswordAction,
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
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      {state.message ? <p role="status">{state.message}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Sending..." : "Send reset instructions"}
      </button>
    </form>
  );
}
