"use client";

import { startTransition, useActionState, useState } from "react";
import type { Tables } from "@/lib/supabase/database.types";
import {
  addMemberDepartmentAction,
  deleteSpecialDateAction,
  removeMemberDepartmentAction,
  saveSpecialDateAction,
  saveTitleAction,
  type MemberActionState,
} from "./actions";

type Department = { id: string; name: string };
type Unit = { id: string; name: string };
type Title = Tables<"titles">;
type SpecialDate = Tables<"special_dates">;

const initialState: MemberActionState = { status: "idle", message: "" };

function ActionMessage({ state }: { state: MemberActionState }) {
  if (state.status === "idle") return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>
  );
}

export function RemoveDepartmentForm({
  memberId,
  departmentId,
}: {
  memberId: string;
  departmentId: string;
}) {
  const [state, formAction, pending] = useActionState(
    removeMemberDepartmentAction,
    initialState
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="member_id" value={memberId} />
      <input type="hidden" name="department_id" value={departmentId} />
      <ActionMessage state={state} />
      <button type="submit" disabled={pending}>
        Remove
      </button>
    </form>
  );
}

export function AddDepartmentForm({
  memberId,
  departments,
}: {
  memberId: string;
  departments: Department[];
}) {
  const [state, formAction, pending] = useActionState(
    addMemberDepartmentAction,
    initialState
  );
  const [departmentId, setDepartmentId] = useState("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="member_id" value={memberId} />
      <label>
        Add department
        <select
          name="department_id"
          required
          value={departmentId}
          onChange={(event) => setDepartmentId(event.target.value)}
        >
          <option value="" disabled>
            Choose a department
          </option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
      </label>
      <ActionMessage state={state} />
      <button type="submit" disabled={pending}>
        Add department
      </button>
    </form>
  );
}

export function TitleForm({
  memberId,
  title,
  departments,
  units,
}: {
  memberId: string;
  title: Title | null;
  departments: Department[];
  units: Unit[];
}) {
  const [state, formAction, pending] = useActionState(saveTitleAction, initialState);
  const [values, setValues] = useState({
    name: title?.name ?? "",
    level: title?.level ?? "other",
    departmentId: title?.department_id ?? "",
    unitId: title?.unit_id ?? "",
    startsOn: title?.starts_on ?? "",
    endsOn: title?.ends_on ?? "",
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="member_id" value={memberId} />
      {title ? (
        <input type="hidden" name="title_id" value={title.id} />
      ) : (
        <h3>Add title</h3>
      )}
      <label>
        Title
        <input
          name="name"
          maxLength={160}
          value={values.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
          required
        />
      </label>
      <label>
        Level
        <select
          name="level"
          value={values.level}
          onChange={(event) =>
            setValues({ ...values, level: event.target.value as typeof values.level })
          }
        >
          <option value="leader">Leader</option>
          <option value="assistant">Assistant</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label>
        Department
        <select
          name="department_id"
          value={values.departmentId}
          onChange={(event) =>
            setValues({ ...values, departmentId: event.target.value })
          }
        >
          <option value="">None</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Unit
        <select
          name="unit_id"
          value={values.unitId}
          onChange={(event) => setValues({ ...values, unitId: event.target.value })}
        >
          <option value="">None</option>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Starts on
        <input
          name="starts_on"
          type="date"
          value={values.startsOn}
          onChange={(event) =>
            setValues({ ...values, startsOn: event.target.value })
          }
          required
        />
      </label>
      <label>
        Ends on
        <input
          name="ends_on"
          type="date"
          value={values.endsOn}
          onChange={(event) => setValues({ ...values, endsOn: event.target.value })}
        />
      </label>
      <ActionMessage state={state} />
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : title ? "Save title" : "Add title"}
      </button>
    </form>
  );
}

export function SpecialDateForm({
  memberId,
  specialDate,
}: {
  memberId: string;
  specialDate: SpecialDate | null;
}) {
  const [state, formAction, pending] = useActionState(
    saveSpecialDateAction,
    initialState
  );
  const [values, setValues] = useState({
    kind: specialDate?.kind ?? "other",
    label: specialDate?.label ?? "",
    date: specialDate?.date ?? "",
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="member_id" value={memberId} />
      {specialDate ? (
        <input
          type="hidden"
          name="special_date_id"
          value={specialDate.id}
        />
      ) : (
        <h3>Add special date</h3>
      )}
      <label>
        Kind
        <select
          name="kind"
          value={values.kind}
          onChange={(event) =>
            setValues({ ...values, kind: event.target.value as typeof values.kind })
          }
        >
          <option value="wedding_anniversary">Wedding anniversary</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label>
        Label
        <input
          name="label"
          maxLength={160}
          value={values.label}
          onChange={(event) => setValues({ ...values, label: event.target.value })}
          required
        />
      </label>
      <label>
        Date
        <input
          name="date"
          type="date"
          value={values.date}
          onChange={(event) => setValues({ ...values, date: event.target.value })}
          required
        />
      </label>
      <ActionMessage state={state} />
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : specialDate ? "Save special date" : "Add special date"}
      </button>
    </form>
  );
}

export function DeleteSpecialDateForm({
  memberId,
  specialDateId,
}: {
  memberId: string;
  specialDateId: string;
}) {
  const [state, formAction, pending] = useActionState(
    deleteSpecialDateAction,
    initialState
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="member_id" value={memberId} />
      <input type="hidden" name="special_date_id" value={specialDateId} />
      <ActionMessage state={state} />
      <button
        type="submit"
        disabled={pending}
        className="border-red bg-transparent text-red"
      >
        Remove special date
      </button>
    </form>
  );
}
