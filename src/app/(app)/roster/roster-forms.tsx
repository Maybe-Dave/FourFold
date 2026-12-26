"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  addRosterEntryAction,
  copyRosterMonthAction,
  removeRosterEntryAction,
  saveActivityAction,
  updateRosterEntryAction,
  type RosterActionState,
} from "./actions";

const initialState: RosterActionState = { status: "idle", message: "" };

type RosterAction = (
  previous: RosterActionState,
  formData: FormData
) => Promise<RosterActionState>;

export type ActivityOption = { id: string; name: string };
export type PersonOption = { id: string; name: string };

function ActionForm({
  action,
  clearOnSuccess = false,
  children,
}: {
  action: RosterAction;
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

function ActivitySelect({
  activities,
  defaultValue,
}: {
  activities: ActivityOption[];
  defaultValue?: string;
}) {
  return (
    <label>
      Duty
      <select name="activity_id" defaultValue={defaultValue ?? ""} required>
        <option value="" disabled>
          Choose a duty
        </option>
        {activities.map((activity) => (
          <option key={activity.id} value={activity.id}>
            {activity.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function PersonSelect({
  people,
  defaultValue,
}: {
  people: PersonOption[];
  defaultValue?: string;
}) {
  return (
    <label>
      Person
      <select name="login_id" defaultValue={defaultValue ?? ""} required>
        <option value="" disabled>
          Choose a person
        </option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AddRosterEntryForm({
  serviceId,
  activities,
  people,
}: {
  serviceId: string;
  activities: ActivityOption[];
  people: PersonOption[];
}) {
  return (
    <ActionForm action={addRosterEntryAction} clearOnSuccess>
      {(pending) => (
        <>
          <input type="hidden" name="service_id" value={serviceId} />
          <ActivitySelect activities={activities} />
          <PersonSelect people={people} />
          <label>
            Note (optional)
            <input type="text" name="note" maxLength={200} />
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Adding..." : "Add duty"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function EditRosterEntryForm({
  entryId,
  activityId,
  loginId,
  note,
  activities,
  people,
}: {
  entryId: string;
  activityId: string;
  loginId: string;
  note: string | null;
  activities: ActivityOption[];
  people: PersonOption[];
}) {
  return (
    <ActionForm action={updateRosterEntryAction}>
      {(pending) => (
        <>
          <input type="hidden" name="entry_id" value={entryId} />
          <ActivitySelect activities={activities} defaultValue={activityId} />
          <PersonSelect people={people} defaultValue={loginId} />
          <label>
            Note (optional)
            <input type="text" name="note" maxLength={200} defaultValue={note ?? ""} />
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Change duty"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function RemoveRosterEntryForm({ entryId }: { entryId: string }) {
  return (
    <ActionForm action={removeRosterEntryAction}>
      {(pending) => (
        <>
          <input type="hidden" name="entry_id" value={entryId} />
          <button
            type="submit"
            disabled={pending}
            className="border-red bg-transparent text-red"
          >
            {pending ? "Removing..." : "Remove duty"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function CopyRosterForm({
  sourceYear,
  sourceMonth,
  targetYear,
  targetMonth,
  label,
}: {
  sourceYear: number;
  sourceMonth: number;
  targetYear: number;
  targetMonth: number;
  label: string;
}) {
  return (
    <ActionForm action={copyRosterMonthAction}>
      {(pending) => (
        <>
          <input type="hidden" name="source_year" value={sourceYear} />
          <input type="hidden" name="source_month" value={sourceMonth} />
          <input type="hidden" name="target_year" value={targetYear} />
          <input type="hidden" name="target_month" value={targetMonth} />
          <button type="submit" disabled={pending}>
            {pending ? "Copying..." : label}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function AddActivityForm() {
  return (
    <ActionForm action={saveActivityAction} clearOnSuccess>
      {(pending) => (
        <>
          <label>
            New duty
            <input type="text" name="name" maxLength={80} required />
          </label>
          <label>
            Order
            <input type="number" name="sort_order" min={0} defaultValue={0} />
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Add duty"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function EditActivityForm({
  id,
  name,
  sortOrder,
  active,
}: {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
}) {
  return (
    <ActionForm action={saveActivityAction}>
      {(pending) => (
        <>
          <input type="hidden" name="id" value={id} />
          <label>
            Name
            <input type="text" name="name" maxLength={80} defaultValue={name} required />
          </label>
          <label>
            Order
            <input type="number" name="sort_order" min={0} defaultValue={sortOrder} />
          </label>
          <input type="hidden" name="active_set" value="1" />
          <label>
            In use
            <input type="checkbox" name="active" value="on" defaultChecked={active} />
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Save"}
          </button>
        </>
      )}
    </ActionForm>
  );
}
