import { notFound } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import {
  ApproveListForm,
  AttendanceSubmissionForm,
  ConfirmListForm,
  ReopenListForm,
  type AttendancePerson,
} from "../../attendance-forms";

export const instant = false;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GROUP_LABELS = {
  adults: "Adults",
  teens: "Teens",
  children: "Children",
} as const;

export default async function AttendanceListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const { supabase, user } = await requireActiveLogin();
  const [{ data: summaries, error: summaryError }, { data: roles, error: roleError }] =
    await Promise.all([
      supabase.rpc("attendance_list_summary", { p_list_id: id }),
      supabase.from("login_roles").select("role").eq("login_id", user.id),
    ]);

  if (summaryError || roleError) {
    return (
      <main>
        <h1>Attendance list</h1>
        <p role="alert">This attendance list is unavailable to your login.</p>
      </main>
    );
  }
  const summary = summaries[0];
  if (!summary) notFound();

  const approved = summary.list_status === "approved";
  const { data: rows, error: peopleError } = approved
    ? await supabase.rpc("attendance_approved_list_people", { p_list_id: id })
    : await supabase.rpc("attendance_list_people", { p_list_id: id });
  if (peopleError) {
    return (
      <main>
        <h1>Attendance list</h1>
        <p role="alert">This attendance list is unavailable to your login.</p>
      </main>
    );
  }

  const people: AttendancePerson[] = rows;
  const roleSet = new Set(roles.map(({ role }) => role));
  const canManage = roleSet.has("editor") || roleSet.has("super_admin");
  const isAssignedTaker =
    summary.taker_id === user.id && roleSet.has("attendance_taker");
  const canSubmit = !approved && (canManage || isAssignedTaker);

  return (
    <main>
      <h1>
        {summary.service_date} — {GROUP_LABELS[summary.service_group]}
      </h1>
      <p>Status: {summary.list_status}</p>
      <p>Registrations waiting for review: {summary.pending_registrations}</p>
      {summary.uploaded_late ? <p>This list was uploaded late.</p> : null}
      {summary.list_status === "open" || summary.list_status === "confirmed" ? (
        isAssignedTaker ? <ConfirmListForm listId={id} /> : null
      ) : null}
      {approved ? (
        <ul>
          {people.map((person) => (
            <li key={person.member_id}>
              {person.full_name} — {person.unit_name} — {person.member_status} —{" "}
              {person.present ? "Present" : "Absent"}
            </li>
          ))}
        </ul>
      ) : canSubmit ? (
        <AttendanceSubmissionForm
          listId={id}
          revision={summary.revision}
          people={people}
          canEdit={canManage}
        />
      ) : (
        <p>You can view this list after an editor approves it.</p>
      )}
      {!approved && summary.list_status === "submitted" && canManage ? (
        <ApproveListForm listId={id} revision={summary.revision} />
      ) : null}
      {approved && canManage ? <ReopenListForm listId={id} /> : null}
    </main>
  );
}
