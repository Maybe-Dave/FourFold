import Link from "next/link";
import type { Enums } from "@/lib/supabase/database.types";
import { lagosToday } from "@/lib/dates";
import { requireActiveLogin } from "@/lib/auth";
import { Icon } from "@/components/icons";
import { shownPhone } from "@/lib/phone";
import { MemberFilters, SearchBox } from "./member-filters";
import { MemberSearchForm } from "./member-search-form";

const STATUS_LABELS: Record<Enums<"member_status">, string> = {
  first_timer: "First timer",
  member: "Member",
  inactive: "Inactive",
};

const STATUS_STYLES: Record<Enums<"member_status">, string> = {
  first_timer: "bg-violet/10 text-violet",
  member: "bg-blue-tint text-blue",
  inactive: "bg-control text-muted",
};

export const instant = false;

type SearchParams = {
  q?: string | string[];
  unit?: string | string[];
  department?: string | string[];
  title?: string | string[];
  status?: string | string[];
  page?: string | string[];
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MEMBER_STATUSES = ["first_timer", "member", "inactive"] as const;

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function safeUuid(value: string, label: string): string | null {
  if (!value) return null;
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`The ${label} filter is invalid.`);
  }
  return value;
}

function safeStatus(value: string): Enums<"member_status"> | null {
  if (!value) return null;
  if (!MEMBER_STATUSES.includes(value as (typeof MEMBER_STATUSES)[number])) {
    throw new Error("The member status filter is invalid.");
  }
  return value as Enums<"member_status">;
}

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { supabase, user } = await requireActiveLogin();
  const params = await searchParams;
  const query = first(params.q).trim();
  if (query.length > 160) {
    throw new Error("Member search is limited to 160 characters.");
  }
  const pageNumber = Number.parseInt(first(params.page), 10);
  const page = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;
  const unitId = safeUuid(first(params.unit), "unit");
  const departmentId = safeUuid(first(params.department), "department");
  const titleName = first(params.title).trim();
  if (titleName.length > 160) {
    throw new Error("Title filters are limited to 160 characters.");
  }
  const status = safeStatus(first(params.status));

  const [
    { data: results, error: resultsError },
    { data: units, error: unitsError },
    { data: departments, error: departmentsError },
    { data: roles, error: rolesError },
    titles,
  ] = await Promise.all([
    supabase.rpc("search_members", {
      p_query: query || null,
      p_unit_id: unitId,
      p_department_id: departmentId,
      p_title: titleName || null,
      p_status: status,
      p_page: page,
    }),
    supabase.from("units").select("id, name").order("name"),
    supabase.from("departments").select("id, name").order("name"),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
    loadCurrentTitles(supabase),
  ]);

  if (resultsError) {
    throw new Error(`Could not search members: ${resultsError.message}`);
  }
  if (unitsError) throw new Error(`Could not load units: ${unitsError.message}`);
  if (departmentsError) {
    throw new Error(`Could not load departments: ${departmentsError.message}`);
  }
  if (rolesError) throw new Error(`Could not load roles: ${rolesError.message}`);

  const unitNameById = new Map(units.map((unit) => [unit.id, unit.name]));
  const canEdit = roles.some(
    ({ role }) => role === "editor" || role === "super_admin"
  );
  const shown = results.slice(0, 50);
  const hasNext = results.length > 50;

  const activeFilters = [unitId, departmentId, titleName, status].filter(
    Boolean
  ).length;
  const found = hasNext
    ? "More than 50 people. Add a few more letters to narrow it down."
    : shown.length === 0
      ? "No one found. Check the spelling, or clear the filters."
      : shown.length === 1
        ? "1 person"
        : `${shown.length} people`;

  return (
    <main>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0!">People</h1>
        {canEdit ? (
          <Link
            href="/members/new"
            className="flex min-h-11 items-center gap-2 rounded-lg bg-ink px-4 font-medium text-page no-underline"
          >
            <Icon name="add" className="size-5" />
            Add a person
          </Link>
        ) : null}
      </div>

      <MemberSearchForm>
        <SearchBox value={query} />
        <MemberFilters active={activeFilters}>
          <label className="m-0!">
            Unit
            <select name="unit" defaultValue={unitId ?? ""}>
              <option value="">All units</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name}
                </option>
              ))}
            </select>
          </label>
          <label className="m-0!">
            Department
            <select name="department" defaultValue={departmentId ?? ""}>
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </label>
          <label className="m-0!">
            Title now
            <select name="title" defaultValue={titleName ?? ""}>
              <option value="">All titles</option>
              {titles.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label className="m-0!">
            Status
            <select name="status" defaultValue={status ?? ""}>
              <option value="">Everyone</option>
              <option value="first_timer">First timers</option>
              <option value="member">Members</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </MemberFilters>
        {query || activeFilters > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link href="/members" className="text-muted">
              Clear
            </Link>
          </div>
        ) : null}
        <noscript>
          <button type="submit" className="mt-3 w-full tablet:w-auto">
            Search
          </button>
        </noscript>
      </MemberSearchForm>

      <p aria-live="polite" className="mt-6 mb-2 text-sm text-muted">
        {found}
      </p>

      <ul className="card m-0 max-w-[52rem] list-none px-4 py-0">
        {shown.map((member) => (
          <li
            key={member.id}
            className="flex items-stretch gap-2 border-t border-line first:border-t-0"
          >
            <Link
              href={`/members/${member.id}`}
              className="flex min-h-14 flex-1 flex-col justify-center gap-0.5 py-2 no-underline"
            >
              <span className="font-medium text-ink">{member.full_name}</span>
              <span className="text-sm text-muted">
                {unitNameById.get(member.unit_id) ?? "No unit"}
                <span
                  className={`ml-2 rounded px-1.5 py-0.5 text-xs ${
                    STATUS_STYLES[member.status]
                  }`}
                >
                  {STATUS_LABELS[member.status]}
                </span>
              </span>
            </Link>
            <a
              href={`tel:${member.phone}`}
              aria-label={`Call ${member.full_name} on ${shownPhone(member.phone)}`}
              className="card my-1 flex w-12 items-center justify-center rounded-xl text-ink no-underline"
            >
              <Icon name="phone" className="size-5" />
            </a>
          </li>
        ))}
      </ul>

      {page > 1 || hasNext ? (
        <nav
          aria-label="Pages of people"
          className="mt-4 flex gap-3 border-t border-line pt-4"
        >
          {page > 1 ? (
            <a
              href={pageHref(params, page - 1)}
              className="card flex min-h-11 items-center rounded-xl px-4 no-underline"
            >
              Back
            </a>
          ) : null}
          {hasNext ? (
            <a
              href={pageHref(params, page + 1)}
              className="card flex min-h-11 items-center rounded-xl px-4 no-underline"
            >
              More people
            </a>
          ) : null}
        </nav>
      ) : null}
    </main>
  );
}

function pageHref(params: SearchParams, page: number): string {
  const search = new URLSearchParams();
  for (const key of ["q", "unit", "department", "title", "status"] as const) {
    const value = first(params[key]);
    if (value) search.set(key, value);
  }
  search.set("page", String(page));
  return `/members?${search.toString()}`;
}

async function loadCurrentTitles(
  supabase: Awaited<ReturnType<typeof requireActiveLogin>>["supabase"]
): Promise<string[]> {
  const today = lagosToday();
  const names = new Set<string>();
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("titles")
      .select("name, starts_on, ends_on")
      .order("name")
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Could not load titles: ${error.message}`);
    for (const title of data) {
      if (
        title.starts_on <= today &&
        (title.ends_on === null || title.ends_on >= today)
      ) {
        names.add(title.name);
      }
    }
    if (data.length < pageSize) break;
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}
