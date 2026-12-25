import { redirect } from "next/navigation";
import Link from "next/link";
import { signOutAction } from "@/app/auth-actions";
import { requireActiveLogin } from "@/lib/auth";

export const instant = false;

export default async function AccountPage() {
  const { supabase, user, login } = await requireActiveLogin();
  const { data: roles, error: rolesError } = await supabase
    .from("login_roles")
    .select("role")
    .eq("login_id", user.id)
    .order("role");

  if (rolesError) {
    throw new Error(`Could not load your roles: ${rolesError.message}`);
  }

  const { data: leaderLinks, error: leaderError } = await supabase
    .from("unit_leaders")
    .select("unit_id")
    .eq("login_id", user.id);

  if (leaderError) {
    throw new Error(`Could not load your unit links: ${leaderError.message}`);
  }

  const unitIds = (leaderLinks ?? []).map((link) => link.unit_id);
  const { data: units, error: unitsError } =
    unitIds.length > 0
      ? await supabase.from("units").select("id, name").in("id", unitIds)
      : { data: [], error: null };

  if (unitsError) {
    throw new Error(`Could not load your units: ${unitsError.message}`);
  }

  if (!login.active) {
    redirect("/login");
  }
  const canOpenWelfare =
    unitIds.length > 0 ||
    roles.some(
      ({ role }) => role === "welfare" || role === "super_admin"
    );

  return (
    <main>
      <h1>Your FourFold account</h1>
      <p>{login.full_name}</p>
      {canOpenWelfare ? <p><Link href="/welfare">Welfare follow-up</Link></p> : null}
      <h2>Roles</h2>
      {roles && roles.length > 0 ? (
        <ul>
          {roles.map(({ role }) => (
            <li key={role}>{role}</li>
          ))}
        </ul>
      ) : (
        <p>No roles assigned.</p>
      )}
      <h2>Units</h2>
      {units && units.length > 0 ? (
        <ul>
          {units.map((unit) => (
            <li key={unit.id}>{unit.name}</li>
          ))}
        </ul>
      ) : (
        <p>No unit alert links.</p>
      )}
      <form action={signOutAction}>
        <button type="submit">Sign out</button>
      </form>
    </main>
  );
}
