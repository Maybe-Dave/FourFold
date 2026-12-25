"use client";

import { useActionState } from "react";
import { signInAction, type FormState } from "@/app/auth-actions";

const initialState: FormState = { message: "" };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(
    signInAction,
    initialState
  );

  return (
    <form action={formAction}>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <button type="submit" disabled={pending}>
        Sign in
      </button>
      {state.message ? <p role="alert">{state.message}</p> : null}
    </form>
  );
}
