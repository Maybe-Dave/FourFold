import Link from "next/link";
import { requireActiveLogin } from "@/lib/auth";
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
  const hasSavedCounts =
    adults !== null || teens !== null || children !== null;
  return (
    <main>
      <h1>{service.name}</h1>
      <p>
        {service.service_date}
        {service.start_time
          ? ` — ${service.start_time.slice(0, 5)} Lagos time`
          : ""}
        {" — "}{SERVICE_LABELS[service.kind]}
      </p>
      <p>
        Status:{" "}
        {!started
          ? "Not started yet"
          : hasSavedCounts
            ? "Headcounts entered"
            : "Not entered"}
      </p>
      <h2>What to record</h2>
      {!started ? (
        <p>This service has not started yet.</p>
      ) : canSave ? (
        <HeadcountForm
          service={{
            service_id: service.id,
            adults,
            teens,
            children,
          }}
        />
      ) : (
        <p>
          Adults: {adults ?? "Not entered"}; Teens: {teens ?? "Not entered"};
          Children: {children ?? "Not entered"}
        </p>
      )}
      <p>
        <Link href="/attendance">Back to Attendance</Link>
      </p>
    </main>
  );
}
