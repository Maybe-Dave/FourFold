import Link from "next/link";
import type { Enums } from "@/lib/supabase/database.types";
import { lagosToday } from "@/lib/dates";
import { requireActiveLogin } from "@/lib/auth";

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

  return (
    <main>
      <h1>Members</h1>
      {canEdit ? <p><Link href="/members/new">Add a person</Link></p> : null}
      <form method="get">
        <label>
          Search name or phone
          <input name="q" maxLength={160} defaultValue={query} />
        </label>
        <label>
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
        <label>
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
        <label>
          Current title
          <select name="title" defaultValue={titleName ?? ""}>
            <option value="">All current titles</option>
            {titles.map((title) => (
              <option key={title} value={title}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select name="status" defaultValue={status ?? ""}>
            <option value="">All statuses</option>
            <option value="first_timer">First timer</option>
            <option value="member">Member</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <button type="submit">Search</button>
      </form>

      <ul>
        {shown.map((member) => (
          <li key={member.id}>
            <Link href={`/members/${member.id}`}>{member.full_name}</Link>
            {" — "}
            {member.phone}
            {" — "}
            {unitNameById.get(member.unit_id) ?? "Unknown unit"}
            {" — "}
            {member.status}
            {canEdit ? <> — <Link href={`/members/${member.id}`}>Edit</Link></> : null}
          </li>
        ))}
      </ul>

      <nav aria-label="Member search pages">
        {page > 1 ? (
          <a href={pageHref(params, page - 1)}>Previous page</a>
        ) : null}
        {hasNext ? (
          <a href={pageHref(params, page + 1)}>Next page</a>
        ) : null}
      </nav>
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
