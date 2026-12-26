import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import {
  AddDepartmentForm,
  DeleteSpecialDateForm,
  RemoveDepartmentForm,
  SpecialDateForm,
  TitleForm,
} from "../mutation-forms";
import { MemberForm } from "../member-form";

export const instant = false;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function MemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { supabase, user } = await requireActiveLogin();
  const { id } = await params;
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

  const canEdit = roles.some(
    ({ role }) => role === "editor" || role === "super_admin"
  );
  const unitName = units.find((unit) => unit.id === member.unit_id)?.name;
  const departmentNameById = new Map(
    departments.map((department) => [department.id, department.name])
  );
  const unitNameById = new Map(units.map((unit) => [unit.id, unit.name]));
  const linkedDepartmentIds = new Set(
    memberDepartmentRows.map((row) => row.department_id)
  );
  const linkedDepartments = departments.filter((department) =>
    linkedDepartmentIds.has(department.id)
  );
  const unlinkedDepartments = departments.filter(
    (department) => !linkedDepartmentIds.has(department.id)
  );

  return (
    <main>
      <p>
        <Link href="/members">Back to members</Link>
      </p>
      <h1>{member.full_name}</h1>
      <p>Phone: {member.phone}</p>
      <p>Unit: {unitName ?? "Unknown unit"}</p>
      <p>Status: {member.status}</p>
      {canEdit ? (
        <section>
          <h2>Edit member</h2>
          <MemberForm member={member} units={units} />
        </section>
      ) : (
        <>
          {member.birthday ? <p>Birthday: {member.birthday}</p> : null}
          {member.address ? <p>Address: {member.address}</p> : null}
          {member.email ? <p>Email: {member.email}</p> : null}
        </>
      )}

      <section>
        <h2>Departments</h2>
        {linkedDepartments.length ? (
          <ul>
            {linkedDepartments.map((department) => (
              <li key={department.id}>
                {department.name}
                {canEdit ? (
                  <RemoveDepartmentForm
                    memberId={member.id}
                    departmentId={department.id}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>None</p>
        )}
        {canEdit && unlinkedDepartments.length > 0 ? (
          <AddDepartmentForm
            memberId={member.id}
            departments={unlinkedDepartments}
          />
        ) : null}
      </section>

      <section>
        <h2>Titles</h2>
        {titles.map((title) =>
          canEdit ? (
            <TitleForm
              key={title.id}
              memberId={member.id}
              title={title}
              departments={departments}
              units={units}
            />
          ) : (
            <p key={title.id}>
              {title.name} ({title.level}) — {title.starts_on}
              {title.ends_on ? ` to ${title.ends_on}` : ""}
              {title.department_id
                ? ` — ${departmentNameById.get(title.department_id) ?? "Department"}`
                : ""}
              {title.unit_id
                ? ` — ${unitNameById.get(title.unit_id) ?? "Unit"}`
                : ""}
            </p>
          )
        )}
        {canEdit ? (
          <TitleForm
            memberId={member.id}
            title={null}
            departments={departments}
            units={units}
          />
        ) : null}
      </section>

      <section>
        <h2>Special dates</h2>
        {specialDates.map((specialDate) =>
          canEdit ? (
            <div key={specialDate.id}>
              <SpecialDateForm memberId={member.id} specialDate={specialDate} />
              <DeleteSpecialDateForm
                memberId={member.id}
                specialDateId={specialDate.id}
              />
            </div>
          ) : (
            <p key={specialDate.id}>
              {specialDate.label} ({specialDate.kind}) — {specialDate.date}
            </p>
          )
        )}
        {canEdit ? (
          <SpecialDateForm memberId={member.id} specialDate={null} />
        ) : null}
      </section>
    </main>
  );
}
