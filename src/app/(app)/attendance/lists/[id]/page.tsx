import { notFound } from "next/navigation";
import Link from "next/link";
import type { ServerList } from "@/lib/attendance-draft";
import { requireActiveLogin } from "@/lib/auth";
import { formatLagosDateTime } from "@/lib/dates";
import { compareWithLastSunday } from "../../comparison";
import { ListScreen } from "./list-screen";

export const instant = false;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function ListProblem({ message }: { message: string }) {
  return (
    <main>
      <h1>Attendance list</h1>
      <p role="alert">{message}</p>
      <p>
        <Link href="/attendance">Back to Attendance</Link>
      </p>
    </main>
  );
}

export default async function AttendanceListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const { supabase, user } = await requireActiveLogin();
  const [
    { data: summaries, error: summaryError },
    { data: roles, error: roleError },
  ] = await Promise.all([
    supabase.rpc("attendance_list_summary", { p_list_id: id }),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
  ]);
  if (summaryError || roleError) {
    return <ListProblem message="Your login cannot open this list." />;
  }
  const summary = summaries[0];
  if (!summary) notFound();

  const roleSet = new Set(roles.map(({ role }) => role));
  const canManage = roleSet.has("editor") || roleSet.has("super_admin");
  const isAssignedTaker =
    summary.taker_id === user.id && roleSet.has("attendance_taker");
  const approved = summary.list_status === "approved";

  const [service, people, totals] = await Promise.all([
    supabase
      .from("services")
      .select("name")
      .eq("id", summary.service_id)
      .maybeSingle(),
    supabase.rpc(
      approved ? "attendance_approved_list_people" : "attendance_list_people",
      { p_list_id: id }
    ),
    canManage
      ? supabase.rpc("attendance_approved_sunday_totals")
      : { data: [], error: null },
  ]);
  if (service.error || !service.data || people.error) {
    return (
      <ListProblem message="Could not load this list. Please refresh and try again." />
    );
  }

  const presentIds = people.data
    .filter(({ present }) => present)
    .map(({ member_id }) => member_id);
  const server: ServerList = {
    listId: id,
    loginId: user.id,
    serviceName: service.data.name,
    serviceDate: summary.service_date,
    group: summary.service_group,
    status: summary.list_status,
    revision: summary.revision,
    isEditor: canManage,
    people: people.data.map((person) => ({
      id: person.member_id,
      name: person.full_name,
      unit: person.unit_name,
      firstTimer: person.member_status === "first_timer",
    })),
    presentIds,
  };

  const details: string[] = [];
  if (canManage) {
    const taker = summary.taker_name
      ? `Taker: ${summary.taker_name}`
      : "No taker assigned";
    details.push(
      summary.submitted_at
        ? `${taker}. Sent ${formatLagosDateTime(summary.submitted_at)}${summary.uploaded_late ? ", uploaded late" : ""}.`
        : `${taker}.`
    );
    if (summary.pending_registrations > 0) {
      details.push(
        `${summary.pending_registrations} new ${summary.pending_registrations === 1 ? "registration" : "registrations"} still to check.`
      );
    }
  }

  return (
    <ListScreen
      server={server}
      canSubmit={!approved && (canManage || isAssignedTaker)}
      isAssignedTaker={isAssignedTaker}
      details={details}
      comparison={
        summary.list_status === "submitted" || approved
          ? compareWithLastSunday(
              totals.data ?? [],
              summary.service_group,
              summary.service_date,
              presentIds.length
            )
          : undefined
      }
    />
  );
}
