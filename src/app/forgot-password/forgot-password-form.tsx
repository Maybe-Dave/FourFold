"use client";

import { useActionState } from "react";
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
    <form action={formAction}>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <button type="submit" disabled={pending}>
        Send reset instructions
      </button>
      {state.message ? <p role="status">{state.message}</p> : null}
    </form>
  );
}
