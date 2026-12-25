"use client";

import {
  startTransition,
  useActionState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  markAllReadAction,
  markReadAction,
  type NotificationActionState,
} from "./actions";

const initialState: NotificationActionState = { status: "idle", message: "" };

type NotificationAction = (
  previous: NotificationActionState,
  formData: FormData
) => Promise<NotificationActionState>;

function ActionForm({
  action,
  children,
}: {
  action: NotificationAction;
  children: (pending: boolean) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form onSubmit={submit}>
      {children(pending)}
      {state.status === "error" && state.message ? (
        <p aria-live="polite">Error: {state.message}</p>
      ) : null}
    </form>
  );
}

export function MarkReadForm({ id }: { id: string }) {
  return (
    <ActionForm action={markReadAction}>
      {(pending) => (
        <>
          <input type="hidden" name="id" value={id} />
          <button type="submit" disabled={pending}>
            {pending ? "Marking..." : "Mark read"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function MarkAllReadForm() {
  return (
    <ActionForm action={markAllReadAction}>
      {(pending) => (
        <button type="submit" disabled={pending}>
          {pending ? "Marking..." : "Mark all read"}
        </button>
      )}
    </ActionForm>
  );
}
