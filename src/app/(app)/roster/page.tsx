import Link from "next/link";
import { Icon } from "@/components/icons";
import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import type { Enums } from "@/lib/supabase/database.types";
import {
  AddRosterEntryForm,
  CopyRosterForm,
  EditRosterEntryForm,
  RemoveRosterEntryForm,
  type ActivityOption,
  type PersonOption,
} from "./roster-forms";

export const instant = false;

const KIND_LABELS: Record<Enums<"service_kind">, string> = {
  sunday: "Sunday",
  midweek: "Midweek",
  friday: "Friday",
  other: "Other",
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type RosterRow = {
  service_id: string;
  service_date: string;
  service_kind: Enums<"service_kind">;
  service_name: string;
  start_time: string | null;
  entry_id: string | null;
  activity_id: string | null;
  activity_name: string | null;
  login_id: string | null;
  login_name: string | null;
  note: string | null;
};

type Duty = {
  entryId: string;
  activityId: string;
  activityName: string;
  loginId: string;
  loginName: string;
  note: string | null;
};

type ServiceGroup = {
  serviceId: string;
  serviceDate: string;
  kind: Enums<"service_kind">;
  name: string;
  duties: Duty[];
};

function formatServiceDate(value: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Lagos",
  }).format(new Date(`${value}T12:00:00Z`));
}

function lagosYearMonth(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return { year, month };
}

function groupRows(rows: RosterRow[]): ServiceGroup[] {
  const groups: ServiceGroup[] = [];
  for (const row of rows) {
    let group = groups.find((item) => item.serviceId === row.service_id);
    if (!group) {
      group = {
        serviceId: row.service_id,
        serviceDate: row.service_date,
        kind: row.service_kind,
        name: row.service_name,
        duties: [],
      };
      groups.push(group);
    }
    if (row.entry_id && row.activity_id && row.login_id) {
      group.duties.push({
        entryId: row.entry_id,
        activityId: row.activity_id,
        activityName: row.activity_name ?? "",
        loginId: row.login_id,
        loginName: row.login_name ?? "",
        note: row.note,
      });
    }
  }
  return groups;
}

export default async function RosterPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { supabase, user } = await requireActiveLogin();
  const params = await searchParams;
  const yearParam = Array.isArray(params.year) ? params.year[0] : params.year;
  const monthParam = Array.isArray(params.month) ? params.month[0] : params.month;

  const now = lagosYearMonth();
  const parsedYear = Number.parseInt(yearParam ?? "", 10);
  const parsedMonth = Number.parseInt(monthParam ?? "", 10);
  const year = Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : now.year;
  const month = Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : now.month;

  const previousMonth = month === 1 ? 12 : month - 1;
  const previousYear = month === 1 ? year - 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const [{ data: rows, error: rowsError }, { data: roleRows, error: roleError }] =
    await Promise.all([
      supabase.rpc("roster_for_month", { p_year: year, p_month: month }),
      supabase.from("login_roles").select("role").eq("login_id", user.id),
    ]);
  if (rowsError?.code === "42501") redirect("/account");
  if (rowsError || roleError) {
    throw new Error("Could not load the roster.");
  }

  const roleSet = new Set(roleRows.map(({ role }) => role));
  const canEdit = roleSet.has("editor") || roleSet.has("super_admin");

  let activities: ActivityOption[] = [];
  let people: PersonOption[] = [];
  if (canEdit) {
    const [activitiesResult, peopleResult] = await Promise.all([
      supabase.rpc("admin_list_activities", { p_include_inactive: false }),
      supabase.from("logins").select("id, full_name").eq("active", true).order("full_name"),
    ]);
    if (activitiesResult.error || peopleResult.error) {
      throw new Error("Could not load the duties and people.");
    }
    activities = activitiesResult.data.map((activity) => ({
      id: activity.id,
      name: activity.name,
    }));
    people = peopleResult.data.map((person) => ({
      id: person.id,
      name: person.full_name,
    }));
  }

  const groups = groupRows(rows as RosterRow[]);

  return (
    <main>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0!">Roster</h1>
        {canEdit ? (
          <Link href="/roster/activities" className="text-sm">
            Manage duties
          </Link>
        ) : null}
      </div>

      <nav
        aria-label="Month"
        className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-line p-1"
      >
        <Link
          href={`/roster?year=${previousYear}&month=${previousMonth}`}
          aria-label={`${MONTH_NAMES[previousMonth - 1]} ${previousYear}`}
          className="flex size-11 items-center justify-center rounded-lg text-ink no-underline"
        >
          <Icon name="back" className="size-5" />
        </Link>
        <span className="font-medium">
          {MONTH_NAMES[month - 1]} {year}
        </span>
        <Link
          href={`/roster?year=${nextYear}&month=${nextMonth}`}
          aria-label={`${MONTH_NAMES[nextMonth - 1]} ${nextYear}`}
          className="flex size-11 items-center justify-center rounded-lg text-ink no-underline"
        >
          <Icon name="next" className="size-5" />
        </Link>
      </nav>

      {canEdit ? (
        <details className="mt-4 rounded-xl border border-line p-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">
            Copy last month
          </summary>
          <p className="text-sm text-muted">
            Fills {MONTH_NAMES[month - 1]} from{" "}
            {MONTH_NAMES[previousMonth - 1]} {previousYear}, matching each week
            to the same weekday. Duties already here are kept.
          </p>
          <CopyRosterForm
            sourceYear={previousYear}
            sourceMonth={previousMonth}
            targetYear={year}
            targetMonth={month}
            label={`Copy from ${MONTH_NAMES[previousMonth - 1]} ${previousYear}`}
          />
        </details>
      ) : null}

      {groups.length === 0 ? (
        <p className="mt-6 text-muted">
          No services this month. Add a service on the Attendance page first.
        </p>
      ) : (
        <ul className="m-0 mt-6 grid list-none gap-4 p-0 computer:grid-cols-2">
          {groups.map((group) => (
            <li
              key={group.serviceId}
              className="rounded-xl border border-line p-4"
            >
              <h2 className="mt-0! mb-0! text-base!">
                {formatServiceDate(group.serviceDate)}
              </h2>
              <p className="mt-0.5 mb-3 text-sm text-muted">
                {group.name} · {KIND_LABELS[group.kind]}
              </p>
              {group.duties.length === 0 ? (
                <p className="text-muted">No duties yet.</p>
              ) : (
                <ul className="m-0 list-none p-0">
                  {group.duties.map((duty) => (
                    <li key={duty.entryId} className="border-t border-line py-2">
                      <span className="font-medium">{duty.activityName}</span>
                      <span className="block text-sm text-muted">
                        {duty.loginName}
                        {duty.loginId === user.id ? (
                          <span className="ml-2 rounded bg-blue-tint px-1.5 py-0.5 text-xs text-blue">
                            You
                          </span>
                        ) : null}
                        {duty.note ? ` · ${duty.note}` : ""}
                      </span>
                      {canEdit ? (
                        <details className="mt-1">
                          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted">
                            Change or remove
                          </summary>
                          <EditRosterEntryForm
                            entryId={duty.entryId}
                            activityId={duty.activityId}
                            loginId={duty.loginId}
                            note={duty.note}
                            activities={activities}
                            people={people}
                          />
                          <RemoveRosterEntryForm entryId={duty.entryId} />
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {canEdit ? (
                <details className="mt-2 border-t border-line">
                  <summary className="flex min-h-11 cursor-pointer items-center font-medium">
                    Add a duty
                  </summary>
                  <AddRosterEntryForm
                    serviceId={group.serviceId}
                    activities={activities}
                    people={people}
                  />
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
