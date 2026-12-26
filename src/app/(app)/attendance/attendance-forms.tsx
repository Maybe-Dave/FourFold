"use client";

import {
  startTransition,
  useActionState,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import type { Enums } from "@/lib/supabase/database.types";
import {
  assignAttendanceTakerAction,
  confirmAttendanceListAction,
  createServiceAction,
  reviewAttendanceListAction,
  saveHeadcountsAction,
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
    <form
      className="mt-1 mb-0 grid-cols-[1fr_auto] items-end gap-2"
      onSubmit={(event) => submitWithoutReset(event, action)}
    >
      <input type="hidden" name="list_id" value={listId} />
      <label className="text-sm">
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
        {pending ? "Assigning..." : "Assign"}
      </button>
      <div className="col-span-2 empty:hidden">
        <ActionMessage state={state} />
      </div>
    </form>
  );
}

export function ConfirmListForm({ listId }: { listId: string }) {
  const [state, action, pending] = useActionState(
    confirmAttendanceListAction,
    INITIAL_STATE
  );
  return (
    <form
      className="mt-3 rounded-lg bg-surface p-4"
      onSubmit={(event) => submitWithoutReset(event, action)}
    >
      <input type="hidden" name="list_id" value={listId} />
      <p className="my-0">You are asked to take this list.</p>
      <button type="submit" disabled={pending}>
        {pending ? "Confirming..." : "I will take it"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

export function AttendanceListReviewForms({
  listId,
  revision,
  status,
}: {
  listId: string;
  revision: number;
  status: Enums<"attendance_list_status">;
}) {
  const [state, action, pending] = useActionState(
    reviewAttendanceListAction,
    INITIAL_STATE
  );
  return (
    <form
      className="my-0"
      onSubmit={(event) => submitWithoutReset(event, action)}
    >
      <input type="hidden" name="list_id" value={listId} />
      <input type="hidden" name="expected_revision" value={revision} />
      <input
        type="hidden"
        name="review_action"
        value={status === "approved" ? "reopen" : "approve"}
      />
      {status === "submitted" ? (
        <button type="submit" disabled={pending}>
          {pending ? "Approving..." : "Approve list"}
        </button>
      ) : null}
      {status === "approved" ? (
        <button
          type="submit"
          disabled={pending}
          className="border-control bg-transparent text-ink"
        >
          {pending ? "Reopening..." : "Reopen list"}
        </button>
      ) : null}
      <ActionMessage state={state} />
    </form>
  );
}

export function CreateServiceForm() {
  const [state, setState] = useState(INITIAL_STATE);
  const [pending, startCreateTransition] = useTransition();
  const [kind, setKind] = useState("");
  const [serviceDate, setServiceDate] = useState("");
  const isNonFriday =
    kind === "friday" &&
    serviceDate !== "" &&
    new Date(`${serviceDate}T00:00:00.000Z`).getUTCDay() !== 5;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const formData = new FormData(form);
        startCreateTransition(async () => {
          const result = await createServiceAction(state, formData);
          setState(result);
          if (result.status === "success") {
            form.reset();
            setKind("");
            setServiceDate("");
          }
        });
      }}
    >
      <label>
        Type
        <select
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          required
        >
          <option value="" disabled>
            Choose a type
          </option>
          <option value="sunday">Sunday</option>
          <option value="friday">Friday</option>
          <option value="midweek">Midweek</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label>
        Date
        <input
          name="service_date"
          type="date"
          value={serviceDate}
          onChange={(event) => setServiceDate(event.target.value)}
          required
        />
      </label>
      {kind !== "" && kind !== "sunday" ? (
        <>
          <label>
            Name
            <input
              name="name"
              maxLength={120}
              required={kind === "other"}
            />
          </label>
          <label>
            Start time (optional)
            <input name="start_time" type="time" />
          </label>
          {isNonFriday ? (
            <p role="status">
              This date is not a Friday. You can still add the service.
            </p>
          ) : null}
        </>
      ) : null}
      <button type="submit" disabled={pending}>
        {pending ? "Adding..." : "Add service"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}

const HEADCOUNTS = [
  ["adults", "Adults"],
  ["teens", "Teens"],
  ["children", "Children"],
] as const;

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
  const [counts, setCounts] = useState({
    adults: service.adults?.toString() ?? "",
    teens: service.teens?.toString() ?? "",
    children: service.children?.toString() ?? "",
  });
  const total = Object.values(counts).reduce(
    (sum, count) => sum + Number(count),
    0
  );

  return (
    <form
      className="max-w-xl gap-5"
      onSubmit={(event) => submitWithoutReset(event, action)}
    >
      <input type="hidden" name="service_id" value={service.service_id} />
      <div className="grid w-full grid-cols-3 gap-3">
        {HEADCOUNTS.map(([name, label]) => (
          <label key={name}>
            {label}
            {/* Not type="number": those boxes change when a page scrolls. */}
            <input
              name={name}
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={5}
              autoComplete="off"
              placeholder="–"
              value={counts[name]}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "");
                setCounts({ ...counts, [name]: digits });
              }}
              className="h-18 text-center text-3xl! font-bold!"
              required
            />
          </label>
        ))}
      </div>
      <p className="my-0">
        <output className="block text-6xl font-bold tracking-tight">
          {total}
        </output>
        people in total
      </p>
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Save"}
      </button>
      <ActionMessage state={state} />
    </form>
  );
}
