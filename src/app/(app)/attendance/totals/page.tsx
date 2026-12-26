import Link from "next/link";
import { Icon } from "@/components/icons";
import { GROUP_LABELS } from "@/lib/attendance-draft";
import { requireActiveLogin } from "@/lib/auth";
import { formatDay, lagosToday } from "@/lib/dates";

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

  const today = lagosToday();
  const dates = [...new Set(totals.map((row) => row.service_date))];
  return (
    <main className="max-w-3xl">
      <Link
        href="/attendance"
        className="-mt-3 -ml-1 inline-flex min-h-11 items-center gap-1 text-muted no-underline"
      >
        <Icon name="back" className="size-5" />
        Attendance
      </Link>
      <h1>Sunday totals by unit</h1>
      <p className="text-muted">Approved lists only.</p>
      {dates.length === 0 ? <p>No Sunday list has been approved yet.</p> : null}
      {dates.map((date) => {
        const rows = totals.filter((row) => row.service_date === date);
        const groups = rows.filter((row) => row.unit_id === null);
        return (
          <section key={date}>
            <h2 className="flex justify-between">
              <span>{formatDay(date, { today })}</span>
              <span>
                {groups.reduce((sum, row) => sum + row.present_count, 0)}
              </span>
            </h2>
            <ul>
              {groups.map((group) => (
                <li key={group.service_group}>
                  <p className="my-0 flex justify-between font-semibold">
                    <span>{GROUP_LABELS[group.service_group]}</span>
                    <span>{group.present_count}</span>
                  </p>
                  {rows
                    .filter(
                      (row) =>
                        row.unit_id !== null &&
                        row.service_group === group.service_group
                    )
                    .map((row) => (
                      <p
                        key={row.unit_id}
                        className="my-0 flex justify-between text-sm text-muted"
                      >
                        <span>{row.unit_name}</span>
                        <span>{row.present_count}</span>
                      </p>
                    ))}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
