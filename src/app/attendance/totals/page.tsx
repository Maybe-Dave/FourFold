import Link from "next/link";
import { requireActiveLogin } from "@/lib/auth";

export const instant = false;

export default async function AttendanceTotalsPage() {
  const { supabase } = await requireActiveLogin();
  const { data: totals, error } = await supabase.rpc(
    "attendance_approved_sunday_totals"
  );
  if (error) {
    return (
      <main>
        <h1>Approved Sunday totals by unit</h1>
        <p role="alert">Could not load approved totals. Please refresh and try again.</p>
        <p>
          <Link href="/attendance">Back to Attendance</Link>
        </p>
      </main>
    );
  }

  return (
    <main>
      <h1>Approved Sunday totals by unit</h1>
      <p>
        <Link href="/attendance">Back to Attendance</Link>
      </p>
      <ul>
        {totals.map((row) => (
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
