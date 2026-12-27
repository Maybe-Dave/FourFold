import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { GROUP_LABELS } from "@/lib/attendance-draft";
import { requireActiveLogin } from "@/lib/auth";
import { formatDay, lagosToday } from "@/lib/dates";
import { Bars } from "./bars";
import { TrendChart } from "./trend-chart";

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

const GROUPS = ["adults", "teens", "children"] as const;

// "7 more than the Sunday before", or nothing when there is no earlier one.
function change(now: number, before: number | undefined): string | null {
  if (before === undefined) return null;
  const difference = now - before;
  if (difference === 0) return "The same as the Sunday before";
  return `${Math.abs(difference)} ${difference > 0 ? "more" : "fewer"} than the Sunday before`;
}

function Needed({
  href,
  title,
  detail,
  main = false,
}: {
  href: string;
  title: string;
  detail: string;
  main?: boolean;
}) {
  return (
    <li className="border-0 p-0">
      <Link
        href={href}
        className={`flex min-h-16 items-center gap-3 rounded-lg px-4 py-3 no-underline ${
          main ? "bg-ink text-page" : "border border-line text-ink"
        }`}
      >
        <span className="flex-1">
          <span className={`block font-bold ${main ? "text-lg" : ""}`}>
            {title}
          </span>
          <span className="block text-sm">{detail}</span>
        </span>
        <Icon name="next" />
      </Link>
    </li>
  );
}

function Week({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="mt-4 mb-1">{title}</h3>
      {items.length === 0 ? (
        <p className="my-0 text-muted">None this week.</p>
      ) : (
        <ul className="mt-0">
          {items.map((item, index) => (
            <li key={`${item}-${index}`}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function DashboardPage() {
  const { supabase, user, login } = await requireActiveLogin();

  const [
    overviewResult,
    trendResult,
    byUnitResult,
    byDeptResult,
    weekResult,
    otherResult,
    listsResult,
    rolesResult,
  ] = await Promise.all([
    supabase.rpc("dashboard_overview"),
    supabase.rpc("dashboard_sunday_trend", { p_count: 12 }),
    supabase.rpc("dashboard_attendance_by_unit"),
    supabase.rpc("dashboard_attendance_by_department"),
    supabase.rpc("dashboard_this_week"),
    supabase.rpc("attendance_other_service_headcounts"),
    supabase.rpc("attendance_dashboard_lists"),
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
  const otherServices = otherResult.data;
  // A taker without this reading right simply has no list to show.
  const lists = listsResult.data ?? [];
  const roles = new Set(rolesResult.data.map(({ role }) => role));
  const isEditor = roles.has("editor") || roles.has("super_admin");
  const isWelfare = roles.has("welfare") || roles.has("super_admin");
  const isTaker = roles.has("attendance_taker");

  const [lastSunday, previousSunday] = overview.sundays;
  const today = lagosToday();
  const day = (date: string) => formatDay(date, { today });
  const myLists = isTaker
    ? lists.filter(
        (list) =>
          list.taker_id === user.id &&
          (list.list_status === "open" || list.list_status === "confirmed")
      )
    : [];
  const toCheck = isEditor
    ? lists.reduce((sum, list) => sum + (list.pending_registrations ?? 0), 0)
    : 0;
  const waiting = isEditor ? overview.pending_approvals : 0;

  return (
    <main className="max-w-4xl">
      <div className="hero -mx-1 rounded-2xl px-5 py-6 shadow-[var(--shadow-2)]">
        <h1 className="m-0! text-white">
          Hello, {login.full_name.split(" ")[0]}
        </h1>
        <p className="mt-1 mb-0 text-white/75">
          {formatDay(today, { long: true })}
        </p>
      </div>

      <section>
        <h2>Needs you</h2>
        {myLists.length + waiting + toCheck === 0 && !isWelfare ? (
          <p className="text-muted">Nothing needs you right now.</p>
        ) : null}
        <ul className="mt-2 grid gap-3">
          {myLists.map((list) => (
            <Needed
              key={list.list_id}
              main
              href={`/attendance/lists/${list.list_id}`}
              title={`Take the ${GROUP_LABELS[list.service_group]} list`}
              detail={day(list.service_date)}
            />
          ))}
          {waiting > 0 ? (
            <Needed
              href="/attendance"
              title={
                waiting === 1
                  ? "1 list is waiting for your approval"
                  : `${waiting} lists are waiting for your approval`
              }
              detail="Check the names, then approve"
            />
          ) : null}
          {toCheck > 0 ? (
            <Needed
              href="/admin/registrations"
              title={
                toCheck === 1
                  ? "1 new registration to check"
                  : `${toCheck} new registrations to check`
              }
              detail="Add them, or link them to a member"
            />
          ) : null}
          {isWelfare ? (
            <Needed
              href="/welfare"
              title="People to reach out to"
              detail="Suggested names after the last approved Sunday"
            />
          ) : null}
        </ul>
      </section>

      <section>
        <h2>Last Sunday</h2>
        {lastSunday ? (
          <>
            <p className="my-0 text-6xl font-bold tracking-tight">
              {lastSunday.total}
            </p>
            <p className="my-0">
              present on {day(lastSunday.service_date)}
            </p>
            {change(lastSunday.total, previousSunday?.total) ? (
              <p className="my-0 text-muted">
                {change(lastSunday.total, previousSunday?.total)}
              </p>
            ) : null}
            <ul className="mt-4 grid grid-cols-3 gap-3">
              {GROUPS.map((group) => (
                <li key={group} className="border-0 p-0">
                  <span className="block text-2xl font-bold">
                    {lastSunday[group]}
                  </span>
                  <span className="block">{GROUP_LABELS[group]}</span>
                  <span className="block text-sm text-muted">
                    {change(lastSunday[group], previousSunday?.[group]) ??
                      "No earlier Sunday"}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>No Sunday has been approved yet.</p>
        )}
      </section>

      {trend.length > 1 ? (
        <section>
          <h2>Last {trend.length} Sundays</h2>
          <TrendChart sundays={trend} />
          <details className="mt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-blue underline underline-offset-3">
              Show the numbers
            </summary>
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
                    <td>{day(row.service_date)}</td>
                    <td>{row.adults}</td>
                    <td>{row.teens}</td>
                    <td>{row.children}</td>
                    <td>{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      ) : null}

      <div className="grid gap-x-10 computer:grid-cols-2">
        <section>
          <h2>By unit, last Sunday</h2>
          <Bars
            rows={byUnitResult.data.map((row) => ({
              ...row,
              id: row.unit_id,
              name: row.unit_name,
            }))}
          />
        </section>
        <section>
          <h2>By department, last Sunday</h2>
          <Bars
            rows={byDeptResult.data.map((row) => ({
              ...row,
              id: row.department_id,
              name: row.department_name,
            }))}
          />
        </section>
      </div>

      <section>
        <h2>Church</h2>
        <ul className="mt-2">
          <li className="flex justify-between gap-3">
            <span>Members</span>
            <span className="font-bold">{overview.total_members}</span>
          </li>
          <li className="flex justify-between gap-3">
            <span>
              First-timers
              <span className="block text-sm text-muted">
                {overview.first_timers_this_month} this month
              </span>
            </span>
            <span className="font-bold">{overview.total_first_timers}</span>
          </li>
          <li className="flex justify-between gap-3">
            <span>Became members this month</span>
            <span className="font-bold">
              {overview.became_members_this_month}
            </span>
          </li>
        </ul>
      </section>

      <section>
        <h2>Other services</h2>
        {otherServices.length === 0 ? (
          <p className="text-muted">No other service has a headcount yet.</p>
        ) : (
          <ul className="mt-2">
            {otherServices.map((row) => (
              <li key={row.service_id}>
                <p className="my-0 font-semibold">{row.service_name}</p>
                <p className="my-0 text-sm text-muted">
                  {day(row.service_date)}
                </p>
                <p className="my-0">
                  {GROUPS.map(
                    (group) =>
                      `${GROUP_LABELS[group]} ${row[group] ?? "not entered"}`
                  ).join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>This week</h2>
        <Week
          title="Birthdays"
          items={week.birthdays.map(({ name, date }) => `${name} — ${day(date)}`)}
        />
        <Week
          title="Anniversaries"
          items={week.anniversaries.map(
            ({ name, label, date }) => `${name} — ${label} — ${day(date)}`
          )}
        />
        <Week
          title="Duties"
          items={week.duties.map(
            ({ activity, service, date, person }) =>
              `${activity} at ${service}, ${day(date)} — ${person}`
          )}
        />
      </section>

      <p className="mt-8 border-t border-line pt-4">
        <a
          href="/api/dashboard/export"
          className="inline-flex min-h-12 items-center"
        >
          Download as Excel
        </a>
      </p>
    </main>
  );
}
