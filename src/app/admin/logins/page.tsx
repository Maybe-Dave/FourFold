import { requireSuperAdmin } from "@/lib/auth";
import { LoginManagement } from "./login-management";

export const instant = false;

export default async function AdminLoginsPage() {
  const { supabase } = await requireSuperAdmin();
  const [
    { data: logins, error: loginsError },
    { data: units, error: unitsError },
    { data: members, error: membersError },
  ] = await Promise.all([
    supabase.rpc("admin_list_logins"),
    supabase.from("units").select("id, name").order("name"),
    supabase.from("members").select("id, full_name").order("full_name"),
  ]);

  if (loginsError) {
    throw new Error(`Could not load logins: ${loginsError.message}`);
  }
  if (unitsError) {
    throw new Error(`Could not load units: ${unitsError.message}`);
  }
  if (membersError) {
    throw new Error(`Could not load members: ${membersError.message}`);
  }

  return (
    <LoginManagement
      logins={logins}
      units={units}
      members={members}
    />
  );
}
