import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { MemberForm } from "../../member-form";
import {
  AddDepartmentForm,
  DeleteSpecialDateForm,
  RemoveDepartmentForm,
  SpecialDateForm,
  TitleForm,
} from "../../mutation-forms";
import { loadMember } from "../load";

export const instant = false;

export default async function EditMemberPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const {
    member,
    canEdit,
    units,
    departments,
    titles,
    specialDates,
    linkedDepartments,
    unlinkedDepartments,
  } = await loadMember(id);
  if (!canEdit) notFound();

  return (
    <main>
      <p className="mt-0 mb-3">
        <Link
          href={`/members/${member.id}`}
          className="flex items-center gap-1 text-muted"
        >
          <Icon name="back" className="size-4" />
          {member.full_name}
        </Link>
      </p>
      <h1>Edit {member.full_name}</h1>

      <section>
        <h2 className="text-base!">Details</h2>
        <MemberForm member={member} units={units} />
      </section>

      <section className="mt-10">
        <h2 className="text-base!">Departments</h2>
        {linkedDepartments.length > 0 ? (
          <ul className="m-0 list-none p-0">
            {linkedDepartments.map((department) => (
              <li
                key={department.id}
                className="flex items-center justify-between gap-3 border-t border-line py-2"
              >
                {department.name}
                <RemoveDepartmentForm
                  memberId={member.id}
                  departmentId={department.id}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">None yet.</p>
        )}
        {unlinkedDepartments.length > 0 ? (
          <AddDepartmentForm
            memberId={member.id}
            departments={unlinkedDepartments}
          />
        ) : null}
      </section>

      <section className="mt-10">
        <h2 className="text-base!">Titles</h2>
        {titles.map((title) => (
          <div
            key={title.id}
            className="mb-6 rounded-xl border border-line p-4"
          >
            <TitleForm
              memberId={member.id}
              title={title}
              departments={departments}
              units={units}
            />
          </div>
        ))}
        <details className="rounded-xl border border-line p-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">
            Add a title
          </summary>
          <TitleForm
            memberId={member.id}
            title={null}
            departments={departments}
            units={units}
          />
        </details>
      </section>

      <section className="mt-10">
        <h2 className="text-base!">Special dates</h2>
        {specialDates.map((specialDate) => (
          <div
            key={specialDate.id}
            className="mb-6 rounded-xl border border-line p-4"
          >
            <SpecialDateForm memberId={member.id} specialDate={specialDate} />
            <DeleteSpecialDateForm
              memberId={member.id}
              specialDateId={specialDate.id}
            />
          </div>
        ))}
        <details className="rounded-xl border border-line p-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">
            Add a special date
          </summary>
          <SpecialDateForm memberId={member.id} specialDate={null} />
        </details>
      </section>
    </main>
  );
}
