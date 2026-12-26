"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  cancelEventAction,
  createEventAction,
  type EventActionState,
} from "./actions";

const initialState: EventActionState = { status: "idle", message: "" };

type EventAction = (
  previous: EventActionState,
  formData: FormData
) => Promise<EventActionState>;

export type Option = { id: string; name: string };

function ActionForm({
  action,
  clearOnSuccess = false,
  children,
}: {
  action: EventAction;
  clearOnSuccess?: boolean;
  children: (pending: boolean) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (clearOnSuccess && state.status === "success") {
      formRef.current?.reset();
    }
  }, [clearOnSuccess, state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form ref={formRef} onSubmit={submit}>
      {children(pending)}
      {state.message ? (
        <p aria-live="polite">
          {state.status === "error" ? "Error: " : ""}
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function CreateEventForm({
  units,
  departments,
}: {
  units: Option[];
  departments: Option[];
}) {
  const [forEveryone, setForEveryone] = useState(true);
  return (
    <ActionForm action={createEventAction} clearOnSuccess>
      {(pending) => (
        <>
          <label>
            Title
            <input type="text" name="title" maxLength={120} required />
          </label>
          <label>
            Details (optional)
            <textarea name="details" maxLength={2000} />
          </label>
          <label>
            Place (optional)
            <input type="text" name="place" maxLength={200} />
          </label>
          <label>
            Starts (Lagos time)
            <input type="datetime-local" name="starts_at" required />
          </label>
          <label>
            Ends (optional)
            <input type="datetime-local" name="ends_at" />
          </label>
          <label>
            For everyone with a login
            <input
              type="checkbox"
              name="for_everyone"
              value="on"
              defaultChecked
              onChange={(event) => setForEveryone(event.currentTarget.checked)}
            />
          </label>
          {forEveryone ? null : (
            <>
              <label>
                Units
                <select name="unit_ids" multiple>
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Departments
                <select name="department_ids" multiple>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button type="submit" disabled={pending}>
            {pending ? "Creating..." : "Create event"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function CancelEventForm({ eventId }: { eventId: string }) {
  return (
    <ActionForm action={cancelEventAction}>
      {(pending) => (
        <>
          <input type="hidden" name="event_id" value={eventId} />
          <button
            type="submit"
            disabled={pending}
            className="border-red bg-transparent text-red"
          >
            {pending ? "Calling off..." : "Call it off"}
          </button>
        </>
      )}
    </ActionForm>
  );
}
