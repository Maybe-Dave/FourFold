"use client";

import { startTransition, useActionState } from "react";
import type { Enums } from "@/lib/supabase/database.types";
import {
  inviteLoginAction,
  type AdminActionState,
} from "./actions";

const initialState: AdminActionState = { message: "", status: "" };

export function InviteForm({
  units,
  members,
}: {
  units: { id: string; name: string }[];
  members: { id: string; full_name: string }[];
}) {
  const [state, formAction, pending] = useActionState(
    inviteLoginAction,
    initialState
  );

  return (
    <section>
      <h2>Invite a login</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          startTransition(() => formAction(formData));
        }}
      >
        <label>
          Name
          <input name="full_name" required />
        </label>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Linked member
          <select name="member_id" defaultValue="">
            <option value="">No linked member</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.full_name}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>Roles</legend>
          {(
            [
              "super_admin",
              "attendance_taker",
              "editor",
              "welfare",
              "viewer",
            ] as const satisfies readonly Enums<"app_role">[]
          ).map((role) => (
            <label key={role}>
              <input type="checkbox" name="roles" value={role} />
              {role}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Units whose alerts they receive</legend>
          {units.map((unit) => (
            <label key={unit.id}>
              <input type="checkbox" name="unit_ids" value={unit.id} />
              {unit.name}
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={pending}>
          Send invitation
        </button>
        {state.message ? (
          <p role={state.status === "error" ? "alert" : "status"}>
            {state.message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
