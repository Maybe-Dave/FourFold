import { notFound } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Both the member page and its editing page need the same person, so the
// loading lives here once.
export async function loadMember(id: string) {
  const { supabase, user } = await requireActiveLogin();
  if (!UUID_PATTERN.test(id)) notFound();

  const [
    { data: member, error: memberError },
    { data: roles, error: rolesError },
    { data: units, error: unitsError },
    { data: departments, error: departmentsError },
  ] = await Promise.all([
    supabase.from("members").select("*").eq("id", id).maybeSingle(),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
    supabase.from("units").select("id, name").order("name"),
    supabase.from("departments").select("id, name").order("name"),
  ]);
  if (memberError) throw new Error("Could not load this member.");
  if (!member) notFound();
  if (rolesError) throw new Error("Could not load your permissions.");
  if (unitsError) throw new Error("Could not load units.");
  if (departmentsError) throw new Error("Could not load departments.");

  const [
    { data: memberDepartmentRows, error: memberDepartmentsError },
    { data: titles, error: titlesError },
    { data: specialDates, error: specialDatesError },
  ] = await Promise.all([
    supabase
      .from("member_departments")
      .select("department_id")
      .eq("member_id", id),
    supabase
      .from("titles")
      .select("*")
      .eq("member_id", id)
      .order("starts_on", { ascending: false }),
    supabase
      .from("special_dates")
      .select("*")
      .eq("member_id", id)
      .order("date"),
  ]);
  if (memberDepartmentsError) {
    throw new Error("Could not load this member's departments.");
  }
  if (titlesError) throw new Error("Could not load this member's titles.");
  if (specialDatesError) {
    throw new Error("Could not load this member's special dates.");
  }

  const linkedDepartmentIds = new Set(
    memberDepartmentRows.map((row) => row.department_id)
  );

  return {
    supabase,
    member,
    units,
    departments,
    titles,
    specialDates,
    canEdit: roles.some(
      ({ role }) => role === "editor" || role === "super_admin"
    ),
    unitName: units.find((unit) => unit.id === member.unit_id)?.name,
    unitNameById: new Map(units.map((unit) => [unit.id, unit.name])),
    departmentNameById: new Map(
      departments.map((department) => [department.id, department.name])
    ),
    linkedDepartments: departments.filter((department) =>
      linkedDepartmentIds.has(department.id)
    ),
    unlinkedDepartments: departments.filter(
      (department) => !linkedDepartmentIds.has(department.id)
    ),
  };
}

// The last Sundays this person could have been marked on, newest last.
// Sundays with no approved list, or from before they joined, are left out.
export async function loadSundays(
  supabase: Awaited<ReturnType<typeof requireActiveLogin>>["supabase"],
  memberId: string,
  count = 12
): Promise<Array<{ date: string; present: boolean }>> {
  const { data: services, error: servicesError } = await supabase
    .from("services")
    .select("id, service_date")
    .eq("kind", "sunday")
    .order("service_date", { ascending: false })
    .limit(count);
  if (servicesError) throw new Error("Could not load Sundays.");
  if (services.length === 0) return [];

  const { data: lists, error: listsError } = await supabase
    .from("attendance_lists")
    .select("id, service_id, status")
    .in(
      "service_id",
      services.map((service) => service.id)
    );
  if (listsError) throw new Error("Could not load the Sunday lists.");
  const approved = lists.filter((list) => list.status === "approved");
  if (approved.length === 0) return [];

  const { data: marks, error: marksError } = await supabase
    .from("attendance_marks")
    .select("list_id, present")
    .eq("member_id", memberId)
    .in(
      "list_id",
      approved.map((list) => list.id)
    );
  if (marksError) throw new Error("Could not load this member's attendance.");

  const serviceOfList = new Map(
    approved.map((list) => [list.id, list.service_id])
  );
  const dateOfService = new Map(
    services.map((service) => [service.id, service.service_date])
  );
  const sundays: Array<{ date: string; present: boolean }> = [];
  for (const mark of marks) {
    const serviceId = serviceOfList.get(mark.list_id);
    const date = serviceId ? dateOfService.get(serviceId) : undefined;
    if (date) sundays.push({ date, present: mark.present });
  }
  return sundays.sort((a, b) => a.date.localeCompare(b.date));
}
