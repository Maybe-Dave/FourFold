import { requireActiveLogin } from "@/lib/auth";
import {
  CreateServiceForm,
  HeadcountForm,
} from "../attendance-forms";

export const instant = false;

export default async function AttendanceServicesPage() {
  const { supabase, user } = await requireActiveLogin();
  const [
    { data: services, error: servicesError },
    { data: sundayTotals, error: totalsError },
    { data: roles, error: rolesError },
  ] = await Promise.all([
    supabase.rpc("attendance_other_service_headcounts"),
    supabase.rpc("attendance_approved_sunday_totals"),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
  ]);
  if (servicesError || totalsError || rolesError) {
    return (
      <main>
        <h1>Services and headcounts</h1>
        <p role="alert">Could not load service attendance. Please refresh and try again.</p>
      </main>
    );
  }

  const roleSet = new Set(roles.map(({ role }) => role));
  const canEnterHeadcounts =
    roleSet.has("attendance_taker") ||
    roleSet.has("editor") ||
    roleSet.has("super_admin");
  const canCreateService = roleSet.has("editor") || roleSet.has("super_admin");

  return (
    <main>
      <h1>Services and headcounts</h1>
      {canCreateService ? <CreateServiceForm /> : null}
      <h2>Other services</h2>
      {services.length === 0 ? <p>No other services have been added.</p> : null}
      {services.map((service) => (
        <section key={service.service_id}>
          <h3>{service.service_name}</h3>
          <p>
            {service.service_date} — {service.service_kind}
          </p>
          {canEnterHeadcounts ? (
            <HeadcountForm service={service} />
          ) : (
            <p>
              Adults: {service.adults ?? "Not entered"}; Teens:{" "}
              {service.teens ?? "Not entered"}; Children:{" "}
              {service.children ?? "Not entered"}
            </p>
          )}
        </section>
      ))}
      <h2>Approved Sunday totals by group and unit</h2>
      <ul>
        {sundayTotals.map((row) => (
          <li
            key={`${row.service_date}:${row.service_group}:${row.unit_id ?? "group"}`}
          >
            {row.service_date} — {row.service_group} —{" "}
            {row.unit_id === null ? "Group total" : row.unit_name}:{" "}
            {row.present_count} present
          </li>
        ))}
      </ul>
    </main>
  );
}
