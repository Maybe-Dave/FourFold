import Link from "next/link";
import { Icon } from "@/components/icons";
import { requireActiveLogin } from "@/lib/auth";
import { formatDay, lagosToday } from "@/lib/dates";
import { HeadcountForm } from "../../attendance-forms";
import { hasServiceStarted } from "../../service-time";

export const instant = false;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SERVICE_LABELS = {
  sunday: "Sunday",
  friday: "Friday",
  midweek: "Midweek",
  other: "Other",
} as const;

export default async function OtherServicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { supabase, user } = await requireActiveLogin();
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return (
      <main>
        <h1>Service not found</h1>
        <p>
          <Link href="/attendance">Back to Attendance</Link>
        </p>
      </main>
    );
  }

  const [
    { data: service, error: serviceError },
    { data: serviceCounts, error: countsError },
    { data: roles, error: rolesError },
  ] = await Promise.all([
    supabase
      .from("services")
      .select("id,service_date,kind,name,start_time")
      .eq("id", id)
      .maybeSingle(),
    supabase.rpc("attendance_other_service_headcounts"),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
  ]);
  if (serviceError) {
    return (
      <main>
        <h1>Other service</h1>
        <p role="alert">Could not load this service. Please refresh and try again.</p>
        <p>
          <Link href="/attendance">Back to Attendance</Link>
        </p>
      </main>
    );
  }
  if (!service || service.kind === "sunday") {
    return (
      <main>
        <h1>Service not found</h1>
        <p>
          <Link href="/attendance">Back to Attendance</Link>
        </p>
      </main>
    );
  }
  if (countsError || rolesError) {
    return (
      <main>
        <h1>{service.name}</h1>
        <p role="alert">Could not load service attendance. Please refresh and try again.</p>
        <p>
          <Link href="/attendance">Back to Attendance</Link>
        </p>
      </main>
    );
  }

  const roleSet = new Set(roles.map(({ role }) => role));
  const canSave =
    roleSet.has("attendance_taker") ||
    roleSet.has("editor") ||
    roleSet.has("super_admin");
  const started = hasServiceStarted(
    service.service_date,
    service.start_time,
    new Date()
  );
  const counts = serviceCounts.find((row) => row.service_id === service.id);
  const adults = counts?.adults ?? null;
  const teens = counts?.teens ?? null;
  const children = counts?.children ?? null;
  const total = (adults ?? 0) + (teens ?? 0) + (children ?? 0);
  return (
    <main>
      <Link
        href="/attendance"
        className="-mt-3 -ml-1 inline-flex min-h-11 items-center gap-1 text-muted no-underline"
      >
        <Icon name="back" className="size-5" />
        Attendance
      </Link>
      <h1 className="mb-0">{service.name}</h1>
      <p className="mt-0.5 text-muted">
        {formatDay(service.service_date, { long: true, today: lagosToday() })}
        {service.start_time ? `, ${service.start_time.slice(0, 5)}` : ""}
        {" · "}
        {SERVICE_LABELS[service.kind]}
      </p>
      {!started ? (
        <p className="mt-6">
          This service has not started yet. Come back once it starts to enter
          the headcount.
        </p>
      ) : canSave ? (
        <HeadcountForm
          service={{ service_id: service.id, adults, teens, children }}
        />
      ) : (
        <>
          <p className="mt-6 text-6xl font-bold tracking-tight">{total}</p>
          <p>people in total</p>
          <ul className="mt-4 max-w-md">
            <li>Adults: {adults ?? "Not entered"}</li>
            <li>Teens: {teens ?? "Not entered"}</li>
            <li>Children: {children ?? "Not entered"}</li>
          </ul>
        </>
      )}
    </main>
  );
}
