"use client";

import { startTransition, useActionState, useState } from "react";
import {
  updatePasswordAction,
  type FormState,
} from "@/app/auth-actions";
import { PasswordField } from "@/components/entry-fields";
import { Icon } from "@/components/icons";

const initialState: FormState = { message: "" };

export function SetPasswordForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(
    updatePasswordAction,
    initialState
  );
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const rules = [
    { label: "At least 10 characters", met: password.length >= 10 },
    {
      label: "Both passwords match",
      met: password !== "" && password === confirmation,
    },
  ];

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
      {/* Tells the password manager which login this password is for. */}
      <input
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        hidden
      />
      <PasswordField
        label="New password"
        name="password"
        autoComplete="new-password"
        minLength={10}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <PasswordField
        label="Type the password again"
        name="confirmation"
        autoComplete="new-password"
        minLength={10}
        value={confirmation}
        onChange={(event) => setConfirmation(event.target.value)}
      />
      <ul className="grid gap-1 text-sm">
        {rules.map(({ label, met }) => (
          <li
            key={label}
            className={`flex items-center gap-2 border-0 p-0 ${met ? "font-semibold text-blue" : "text-muted"}`}
          >
            {met ? (
              <Icon name="check" className="size-4" />
            ) : (
              <span className="mx-1 size-2 rounded-full border border-control" />
            )}
            {label}
            <span className="sr-only">{met ? ": done" : ": not yet"}</span>
          </li>
        ))}
      </ul>
      {state.message ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending} className="w-full">
        {pending ? "Saving..." : "Save password"}
      </button>
    </form>
  );
}
