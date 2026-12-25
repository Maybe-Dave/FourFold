import Link from "next/link";
import { requireActiveLogin } from "@/lib/auth";
import {
  AssignTakerForm,
  PrepareSundayForm,
} from "./attendance-forms";

export const instant = false;

const GROUP_LABELS = {
  adults: "Adults",
  teens: "Teens",
  children: "Children",
} as const;

export default async function AttendancePage() {
  const { supabase, user } = await requireActiveLogin();
  const [{ data: lists, error: listsError }, { data: roleRows, error: roleError }] =
    await Promise.all([
      supabase.rpc("attendance_dashboard_lists"),
      supabase.from("login_roles").select("role").eq("login_id", user.id),
    ]);

  if (listsError || roleError) {
    return (
      <main>
        <h1>Attendance</h1>
        <p role="alert">Could not load attendance. Please refresh and try again.</p>
      </main>
    );
  }

  const roles = new Set(roleRows.map(({ role }) => role));
  const canManage = roles.has("editor") || roles.has("super_admin");
  const takersResult = canManage
    ? await supabase.rpc("attendance_active_takers")
    : { data: [], error: null };
  if (takersResult.error) {
    return (
      <main>
        <h1>Attendance</h1>
        <p role="alert">Could not load attendance takers. Please refresh and try again.</p>
      </main>
    );
  }

  return (
    <main>
      <h1>Attendance</h1>
      <p>
        <Link href="/attendance/services">Services and headcounts</Link>
      </p>
      {canManage ? (
        <section>
          <h2>Prepare a Sunday</h2>
          <PrepareSundayForm />
        </section>
      ) : null}
      {lists.length === 0 ? <p>No attendance lists are assigned to you.</p> : null}
      <ul>
        {lists.map((list) => (
          <li key={list.list_id}>
            <h2>
              <Link href={`/attendance/lists/${list.list_id}`}>
                {list.service_date} — {GROUP_LABELS[list.service_group]}
              </Link>
            </h2>
            <p>Status: {list.list_status}</p>
            {list.taker_name ? <p>Taker: {list.taker_name}</p> : <p>No taker assigned.</p>}
            {list.uploaded_late ? <p>Uploaded late</p> : null}
            <p>Pending registrations: {list.pending_registrations}</p>
            {canManage && list.list_status !== "submitted" && list.list_status !== "approved" ? (
              <AssignTakerForm
                listId={list.list_id}
                currentTakerId={list.taker_id}
                takers={takersResult.data}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
