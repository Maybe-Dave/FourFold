"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import type { Enums } from "@/lib/supabase/database.types";
import {
  approveAttendanceListAction,
  assignAttendanceTakerAction,
  confirmAttendanceListAction,
  createServiceAction,
  prepareSundayAction,
  reopenAttendanceListAction,
  saveHeadcountsAction,
  submitAttendanceListAction,
  type AttendanceActionState,
} from "./actions";

const INITIAL_STATE: AttendanceActionState = { status: "idle", message: "" };

type DispatchFormAction = (formData: FormData) => void;

function submitWithoutReset(
  event: FormEvent<HTMLFormElement>,
  action: DispatchFormAction,
  beforeDispatch?: (formData: FormData) => void
) {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  beforeDispatch?.(formData);
  startTransition(() => action(formData));
}

function ActionMessage({ state }: { state: AttendanceActionState }) {
  if (!state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>
  );
}

export function PrepareSundayForm() {
  const [state, action, pending] = useActionState(
    prepareSundayAction,
    INITIAL_STATE
  );
  return (
    <form onSubmit={(event) => submitWithoutReset(event, action)}>
      <label>
        Sunday date
        <input name="service_date" type="date" required />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Preparing..." : "Prepare a Sunday"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function AssignTakerForm({
  listId,
  currentTakerId,
  takers,
}: {
  listId: string;
  currentTakerId: string | null;
  takers: Array<{ login_id: string; full_name: string }>;
}) {
  const [state, action, pending] = useActionState(
    assignAttendanceTakerAction,
    INITIAL_STATE
  );
  return (
    <form onSubmit={(event) => submitWithoutReset(event, action)}>
      <input type="hidden" name="list_id" value={listId} />
      <label>
        Attendance taker
        <select name="taker_id" defaultValue={currentTakerId ?? ""} required>
          <option value="" disabled>
            Choose a taker
          </option>
          {takers.map((taker) => (
            <option key={taker.login_id} value={taker.login_id}>
              {taker.full_name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Assigning..." : "Assign taker"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function ConfirmListForm({ listId }: { listId: string }) {
  const [state, action, pending] = useActionState(
    confirmAttendanceListAction,
    INITIAL_STATE
  );
  return (
    <form onSubmit={(event) => submitWithoutReset(event, action)}>
      <input type="hidden" name="list_id" value={listId} />
      <button type="submit" disabled={pending}>
        {pending ? "Confirming..." : "Confirm list"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export type AttendancePerson = {
  member_id: string;
  full_name: string;
  unit_id: string;
  unit_name: string;
  member_status: Enums<"member_status">;
  present: boolean;
};

export function AttendanceSubmissionForm({
  listId,
  revision,
  people,
  canEdit,
}: {
  listId: string;
  revision: number;
  people: AttendancePerson[];
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(
    submitAttendanceListAction,
    INITIAL_STATE
  );
  const [initialSubmissionId] = useState(() => crypto.randomUUID());
  const [submissionOverride, setSubmissionOverride] = useState<{
    revision: number;
    id: string;
  } | null>(null);
  const successfulRevision =
    state.status === "success" ? state.revision : undefined;
  const activeRevision = Math.max(revision, successfulRevision ?? revision);
  const savedPresentIds =
    state.status === "success" &&
    state.revision !== undefined &&
    state.revision >= revision &&
    state.presentIds
      ? state.presentIds
      : people.filter((person) => person.present).map((person) => person.member_id);
  const [draft, setDraft] = useState(() => ({
    revision,
    presentIds: new Set(
      people.filter((person) => person.present).map((person) => person.member_id)
    ),
  }));
  const presentIds =
    draft.revision === activeRevision
      ? draft.presentIds
      : new Set(savedPresentIds);
  const submissionId =
    submissionOverride && submissionOverride.revision >= activeRevision
      ? submissionOverride.id
      : state.submissionToken ?? initialSubmissionId;

  return (
    <form
      onSubmit={(event) =>
        submitWithoutReset(event, action, (formData) => {
          formData.set("finished_at", new Date().toISOString());
        })
      }
    >
      <input type="hidden" name="list_id" value={listId} />
      <input type="hidden" name="submission_id" value={submissionId} />
      <input
        type="hidden"
        name="expected_revision"
        value={canEdit ? activeRevision : ""}
      />
      <p>{presentIds.size} people marked present</p>
      <ul>
        {people.map((person) => (
          <li key={person.member_id}>
            <label>
              <input
                type="checkbox"
                name="member_ids"
                value={person.member_id}
                checked={presentIds.has(person.member_id)}
                onChange={(event) => {
                  const next = new Set(presentIds);
                  if (event.target.checked) next.add(person.member_id);
                  else next.delete(person.member_id);
                  setDraft({ revision: activeRevision, presentIds: next });
                  setSubmissionOverride({
                    revision: activeRevision,
                    id: crypto.randomUUID(),
                  });
                }}
              />
              {person.full_name} — {person.unit_name} — {person.member_status}
            </label>
          </li>
        ))}
      </ul>
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Submit attendance"}
      </button>
      <ActionMessage state={state} />
      {state.status === "success" && state.skippedPeople?.length ? (
        <ul aria-label="Skipped attendance entries">
          {state.skippedPeople.map((person) => (
            <li key={person.id}>
              {person.name} —{" "}
              {person.reason === "moved_group"
                ? "moved to another group"
                : "first visit is later than this Sunday"}
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

export function ApproveListForm({
  listId,
  revision,
}: {
  listId: string;
  revision: number;
}) {
  const [state, action, pending] = useActionState(
    approveAttendanceListAction,
    INITIAL_STATE
  );
  return (
    <form onSubmit={(event) => submitWithoutReset(event, action)}>
      <input type="hidden" name="list_id" value={listId} />
      <input type="hidden" name="expected_revision" value={revision} />
      <button type="submit" disabled={pending}>
        {pending ? "Approving..." : "Approve list"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function ReopenListForm({ listId }: { listId: string }) {
  const [state, action, pending] = useActionState(
    reopenAttendanceListAction,
    INITIAL_STATE
  );
  return (
    <form onSubmit={(event) => submitWithoutReset(event, action)}>
      <input type="hidden" name="list_id" value={listId} />
      <button type="submit" disabled={pending}>
        {pending ? "Reopening..." : "Reopen list"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function CreateServiceForm() {
  const [state, action, pending] = useActionState(
    createServiceAction,
    INITIAL_STATE
  );
  return (
    <form onSubmit={(event) => submitWithoutReset(event, action)}>
      <h2>Add a service</h2>
      <label>
        Name
        <input name="name" maxLength={120} required />
      </label>
      <label>
        Type
        <select name="kind" defaultValue="midweek">
          <option value="midweek">Midweek</option>
          <option value="friday">Friday</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label>
        Date
        <input name="service_date" type="date" required />
      </label>
      <label>
        Start time
        <input name="start_time" type="time" />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Adding..." : "Add service"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function HeadcountForm({
  service,
}: {
  service: {
    service_id: string;
    adults: number | null;
    teens: number | null;
    children: number | null;
  };
}) {
  const [state, action, pending] = useActionState(
    saveHeadcountsAction,
    INITIAL_STATE
  );
  return (
    <form onSubmit={(event) => submitWithoutReset(event, action)}>
      <input type="hidden" name="service_id" value={service.service_id} />
      <label>
        Adults
        {service.adults === null ? <span> Not entered</span> : null}
        <input
          name="adults"
          type="number"
          min="0"
          step="1"
          defaultValue={service.adults ?? ""}
          required
        />
      </label>
      <label>
        Teens
        {service.teens === null ? <span> Not entered</span> : null}
        <input
          name="teens"
          type="number"
          min="0"
          step="1"
          defaultValue={service.teens ?? ""}
          required
        />
      </label>
      <label>
        Children
        {service.children === null ? <span> Not entered</span> : null}
        <input
          name="children"
          type="number"
          min="0"
          step="1"
          defaultValue={service.children ?? ""}
          required
        />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Save all three headcounts"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}
