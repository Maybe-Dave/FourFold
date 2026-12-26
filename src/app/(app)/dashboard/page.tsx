import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";

export const instant = false;

type Sunday = {
  service_date: string;
  adults: number;
  teens: number;
  children: number;
  total: number;
};

type Overview = {
  as_of: string;
  total_members: number;
  total_first_timers: number;
  first_timers_this_month: number;
  became_members_this_month: number;
  pending_approvals: number;
  sundays: Sunday[];
};

type ThisWeek = {
  birthdays: Array<{ name: string; date: string }>;
  anniversaries: Array<{ name: string; label: string; date: string }>;
  duties: Array<{ activity: string; service: string; date: string; person: string }>;
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(`${value}T00:00:00Z`));
}

export default async function DashboardPage() {
  const { supabase, user } = await requireActiveLogin();

  const [
    overviewResult,
    trendResult,
    byUnitResult,
    byDeptResult,
    weekResult,
    otherResult,
    rolesResult,
  ] = await Promise.all([
    supabase.rpc("dashboard_overview"),
    supabase.rpc("dashboard_sunday_trend", { p_count: 12 }),
    supabase.rpc("dashboard_attendance_by_unit"),
    supabase.rpc("dashboard_attendance_by_department"),
    supabase.rpc("dashboard_this_week"),
    supabase.rpc("attendance_other_service_headcounts"),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
  ]);

  if (overviewResult.error?.code === "42501") redirect("/account");
  if (
    overviewResult.error ||
    trendResult.error ||
    byUnitResult.error ||
    byDeptResult.error ||
    weekResult.error ||
    otherResult.error ||
    rolesResult.error
  ) {
    throw new Error("Could not load the dashboard.");
  }

  const overview = overviewResult.data as unknown as Overview;
  const week = weekResult.data as unknown as ThisWeek;
  const trend = trendResult.data;
  const byUnit = byUnitResult.data;
  const byDept = byDeptResult.data;
  const otherServices = otherResult.data;
  const roles = new Set(rolesResult.data.map(({ role }) => role));
  const isEditor = roles.has("editor") || roles.has("super_admin");
  const isWelfare = roles.has("welfare") || roles.has("super_admin");

  const [lastSunday, previousSunday] = overview.sundays;

  return (
    <main>
      <h1>Dashboard</h1>
      <p>
        <a href="/api/dashboard/export">Download as Excel</a>
      </p>

      <section>
        <h2>At a glance</h2>
        <ul>
          <li>Members: {overview.total_members}</li>
          <li>
            First-timers: {overview.total_first_timers} ({overview.first_timers_this_month} this
            month)
          </li>
          <li>New members this month: {overview.became_members_this_month}</li>
          {isEditor ? <li>Lists awaiting approval: {overview.pending_approvals}</li> : null}
        </ul>
      </section>

      <section>
        <h2>Last Sunday</h2>
        {lastSunday ? (
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>Adults</th>
                <th>Teens</th>
                <th>Children</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{formatDate(lastSunday.service_date)}</td>
                <td>{lastSunday.adults}</td>
                <td>{lastSunday.teens}</td>
                <td>{lastSunday.children}</td>
                <td>{lastSunday.total}</td>
              </tr>
              {previousSunday ? (
                <tr>
                  <td>{formatDate(previousSunday.service_date)} (before)</td>
                  <td>{previousSunday.adults}</td>
                  <td>{previousSunday.teens}</td>
                  <td>{previousSunday.children}</td>
                  <td>{previousSunday.total}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        ) : (
          <p>No approved Sunday yet.</p>
        )}
      </section>

      <section>
        <h2>Last 12 Sundays</h2>
        <table>
          <thead>
            <tr>
              <th>Sunday</th>
              <th>Adults</th>
              <th>Teens</th>
              <th>Children</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {trend.map((row) => (
              <tr key={row.service_date}>
                <td>{formatDate(row.service_date)}</td>
                <td>{row.adults}</td>
                <td>{row.teens}</td>
                <td>{row.children}</td>
                <td>{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>By unit (last Sunday)</h2>
        <table>
          <thead>
            <tr>
              <th>Unit</th>
              <th>Present</th>
              <th>Members</th>
              <th>%</th>
            </tr>
          </thead>
          <tbody>
            {byUnit.map((row) => (
              <tr key={row.unit_id}>
                <td>{row.unit_name}</td>
                <td>{row.present}</td>
                <td>{row.members}</td>
                <td>{row.percent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>By department (last Sunday)</h2>
        <table>
          <thead>
            <tr>
              <th>Department</th>
              <th>Present</th>
              <th>Members</th>
              <th>%</th>
            </tr>
          </thead>
          <tbody>
            {byDept.map((row) => (
              <tr key={row.department_id}>
                <td>{row.department_name}</td>
                <td>{row.present}</td>
                <td>{row.members}</td>
                <td>{row.percent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Other services</h2>
        {otherServices.length === 0 ? (
          <p>No other services recorded.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>Adults</th>
                <th>Teens</th>
                <th>Children</th>
              </tr>
            </thead>
            <tbody>
              {otherServices.map((row) => (
                <tr key={row.service_id}>
                  <td>
                    {row.service_name} — {formatDate(row.service_date)}
                  </td>
                  <td>{row.adults ?? 0}</td>
                  <td>{row.teens ?? 0}</td>
                  <td>{row.children ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>This week</h2>
        <h3>Birthdays</h3>
        {week.birthdays.length === 0 ? (
          <p>None this week.</p>
        ) : (
          <ul>
            {week.birthdays.map((b, index) => (
              <li key={`${b.name}-${index}`}>
                {b.name} — {formatDate(b.date)}
              </li>
            ))}
          </ul>
        )}
        <h3>Anniversaries</h3>
        {week.anniversaries.length === 0 ? (
          <p>None this week.</p>
        ) : (
          <ul>
            {week.anniversaries.map((a, index) => (
              <li key={`${a.name}-${index}`}>
                {a.name} — {a.label} — {formatDate(a.date)}
              </li>
            ))}
          </ul>
        )}
        <h3>Duties</h3>
        {week.duties.length === 0 ? (
          <p>None this week.</p>
        ) : (
          <ul>
            {week.duties.map((d, index) => (
              <li key={`${d.activity}-${index}`}>
                {d.activity} at {d.service} ({formatDate(d.date)}) — {d.person}
              </li>
            ))}
          </ul>
        )}
      </section>

      {isWelfare ? (
        <section>
          <h2>Follow-ups</h2>
          <p>
            <a href="/welfare">People to reach out to →</a>
          </p>
        </section>
      ) : null}
    </main>
  );
}
