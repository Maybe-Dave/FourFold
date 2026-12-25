"use client";

import { startTransition, useActionState } from "react";
import type { Enums } from "@/lib/supabase/database.types";
import {
  resendInviteAction,
  retryAuthSyncAction,
  setLoginActiveAction,
  updateLoginAction,
  type AdminActionState,
} from "./actions";

type LoginRowData = {
  login_id: string;
  full_name: string;
  email: string;
  member_id: string | null;
  active: boolean;
  roles: Enums<"app_role">[];
  unit_ids: string[];
};

const initialState: AdminActionState = { message: "", status: "" };
const roleOptions = [
  "super_admin",
  "attendance_taker",
  "editor",
  "welfare",
  "viewer",
] as const satisfies readonly Enums<"app_role">[];

export function LoginRow({
  login,
  units,
  members,
}: {
  login: LoginRowData;
  units: { id: string; name: string }[];
  members: { id: string; full_name: string }[];
}) {
  const [updateState, updateAction, updating] = useActionState(
    updateLoginAction,
    initialState
  );
  const [activeState, activeAction, changingActive] = useActionState(
    setLoginActiveAction,
    initialState
  );
  const [retryState, retryAction, retrying] = useActionState(
    retryAuthSyncAction,
    initialState
  );
  const [inviteState, inviteAction, inviting] = useActionState(
    resendInviteAction,
    initialState
  );

  return (
    <section>
      <h2>{login.full_name}</h2>
      <p>{login.email}</p>
      <p>{login.active ? "Active" : "Switched off"}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          startTransition(() => updateAction(formData));
        }}
      >
        <input type="hidden" name="login_id" value={login.login_id} />
        <label>
          Linked member
          <select name="member_id" defaultValue={login.member_id ?? ""}>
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
          {roleOptions.map((role) => (
            <label key={role}>
              <input
                type="checkbox"
                name="roles"
                value={role}
                defaultChecked={login.roles.includes(role)}
              />
              {role}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Units whose alerts they receive</legend>
          {units.map((unit) => (
            <label key={unit.id}>
              <input
                type="checkbox"
                name="unit_ids"
                value={unit.id}
                defaultChecked={login.unit_ids.includes(unit.id)}
              />
              {unit.name}
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={updating}>
          Save login
        </button>
        {updateState.message ? (
          <p role={updateState.status === "error" ? "alert" : "status"}>
            {updateState.message}
          </p>
        ) : null}
      </form>
      <form action={activeAction}>
        <input type="hidden" name="login_id" value={login.login_id} />
        <input
          type="hidden"
          name="active"
          value={login.active ? "false" : "true"}
        />
        <button type="submit" disabled={changingActive}>
          {login.active ? "Switch off" : "Switch on"}
        </button>
        {activeState.message ? (
          <p role={activeState.status === "error" ? "alert" : "status"}>
            {activeState.message}
          </p>
        ) : null}
      </form>
      {activeState.status === "warning" ? (
        <form action={retryAction}>
          <input type="hidden" name="login_id" value={login.login_id} />
          <button type="submit" disabled={retrying}>
            Retry Auth update
          </button>
          {retryState.message ? (
            <p role={retryState.status === "error" ? "alert" : "status"}>
              {retryState.message}
            </p>
          ) : null}
        </form>
      ) : null}
      <form action={inviteAction}>
        <input type="hidden" name="login_id" value={login.login_id} />
        <button type="submit" disabled={inviting || !login.active}>
          Resend invite or password reset
        </button>
        {inviteState.message ? (
          <p role={inviteState.status === "error" ? "alert" : "status"}>
            {inviteState.message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
