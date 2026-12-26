"use client";

import type { Enums } from "@/lib/supabase/database.types";
import { InviteForm } from "./invite-form";
import { LoginRow } from "./login-row";

type LoginRowData = {
  login_id: string;
  branch_id: string;
  full_name: string;
  email: string;
  member_id: string | null;
  active: boolean;
  roles: Enums<"app_role">[];
  unit_ids: string[];
};

export function LoginManagement({
  logins,
  units,
  members,
}: {
  logins: LoginRowData[];
  units: { id: string; name: string }[];
  members: { id: string; full_name: string }[];
}) {
  return (
    <main>
      <h1>Manage logins</h1>
      <InviteForm units={units} members={members} />
      <h2>Existing logins</h2>
      {logins.map((login) => (
        <LoginRow
          key={login.login_id}
          login={login}
          units={units}
          members={members}
        />
      ))}
    </main>
  );
}
