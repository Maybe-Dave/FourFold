"use client";

import { startTransition, useActionState } from "react";
import {
  forgotPasswordAction,
  type FormState,
} from "@/app/auth-actions";
import { EmailField } from "@/components/entry-fields";

const initialState: FormState = { message: "" };

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(
    forgotPasswordAction,
    initialState
  );

  if (state.message) {
    return (
      <div className="rounded-lg bg-blue-tint p-4">
        <p role="status" className="mt-0">
          {state.message}
        </p>
        <p className="mb-0">
          It can take a few minutes. Look in your spam folder too.
        </p>
      </div>
    );
  }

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
      <button type="submit" disabled={pending} className="w-full">
        {pending ? "Sending..." : "Send reset instructions"}
      </button>
    </form>
  );
}
