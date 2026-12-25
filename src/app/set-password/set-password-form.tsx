"use client";

import { useActionState } from "react";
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
    <form action={formAction}>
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
      <button type="submit" disabled={pending}>
        Set password
      </button>
      {state.message ? <p role="alert">{state.message}</p> : null}
    </form>
  );
}
