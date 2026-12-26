import Link from "next/link";
import { Icon } from "@/components/icons";
import { formatDate, formatDay, lagosToday } from "@/lib/dates";
import { shownPhone } from "@/lib/phone";
import { loadMember, loadSundays } from "./load";

export const instant = false;

const STATUS_LABELS = {
  first_timer: "First timer",
  member: "Member",
  inactive: "Inactive",
} as const;

const STATUS_STYLES = {
  first_timer: "bg-violet/10 text-violet",
  member: "bg-blue-tint text-blue",
  inactive: "bg-control text-muted",
} as const;

const REASONS = {
  moved_away: "Moved away",
  passed_away: "Passed away",
  other: "Other",
} as const;

export default async function MemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const {
    supabase,
    member,
    canEdit,
    unitName,
    linkedDepartments,
    titles,
    specialDates,
    departmentNameById,
    unitNameById,
  } = await loadMember(id);
  const sundays = await loadSundays(supabase, member.id);
  const today = lagosToday();
  const came = sundays.filter((sunday) => sunday.present).length;
  const missed = sundays
    .filter((sunday) => !sunday.present)
    .map((sunday) => formatDay(sunday.date, { today }));

  return (
    <main>
      <p className="mt-0 mb-3">
        <Link href="/members" className="flex items-center gap-1 text-muted">
          <Icon name="back" className="size-4" />
          People
        </Link>
      </p>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="m-0!">{member.full_name}</h1>
        <span
          className={`rounded px-2 py-0.5 text-sm ${STATUS_STYLES[member.status]}`}
        >
          {STATUS_LABELS[member.status]}
        </span>
      </div>
      <p className="mt-1 mb-4 text-muted">
        {unitName ?? "No unit"}
        {linkedDepartments.length > 0
          ? ` · ${linkedDepartments.map((department) => department.name).join(", ")}`
          : ""}
      </p>

      <div className="flex flex-col gap-3 tablet:flex-row">
        <a
          href={`tel:${member.phone}`}
          className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-ink px-4 font-medium text-page no-underline"
        >
          <Icon name="phone" className="size-5" />
          Call {shownPhone(member.phone)}
        </a>
        {canEdit ? (
          <Link
            href={`/members/${member.id}/edit`}
            className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-control px-4 font-medium text-ink no-underline"
          >
            <Icon name="pencil" className="size-5" />
            Edit
          </Link>
        ) : null}
      </div>
      {member.phone_owner === "parent" ? (
        <p className="mt-2 mb-0 text-sm text-muted">
          This is a parent or guardian&apos;s phone.
        </p>
      ) : null}

      <section className="mt-8 rounded-xl border border-line p-4">
        <h2 className="mt-0! text-base!">Sundays</h2>
        {sundays.length === 0 ? (
          <p className="m-0 text-muted">
            No approved Sunday list covers this person yet.
          </p>
        ) : (
          <>
            <p className="m-0 font-medium">
              Came {came} of the last {sundays.length}{" "}
              {sundays.length === 1 ? "Sunday" : "Sundays"}
            </p>
            <div
              role="img"
              aria-label={
                missed.length === 0
                  ? `Came on all of the last ${sundays.length} Sundays.`
                  : `Missed ${missed.join(", ")}.`
              }
              className="mt-3 flex flex-wrap gap-1.5"
            >
              {sundays.map((sunday) => (
                <span
                  key={sunday.date}
                  title={`${formatDay(sunday.date, { today })} — ${
                    sunday.present ? "came" : "missed"
                  }`}
                  className={`size-6 rounded ${
                    sunday.present ? "bg-blue" : "border border-line"
                  }`}
                />
              ))}
            </div>
            <p className="mt-3 mb-0 text-sm text-muted">
              {formatDay(sundays[0].date, { today })} to{" "}
              {formatDay(sundays[sundays.length - 1].date, { today })}. A filled
              square is a Sunday they came.
            </p>
          </>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-base!">Details</h2>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <Detail label="Phone">{shownPhone(member.phone)}</Detail>
          <Detail label="Gender">
            {member.gender === "female" ? "Female" : "Male"}
          </Detail>
          {member.birthday ? (
            <Detail label="Birthday">
              {formatDate(member.birthday)}
            </Detail>
          ) : null}
          {member.address ? (
            <Detail label="Address">{member.address}</Detail>
          ) : null}
          {member.email ? <Detail label="Email">{member.email}</Detail> : null}
          {member.first_visit_on ? (
            <Detail label="First visit">
              {formatDate(member.first_visit_on)}
            </Detail>
          ) : null}
          {member.became_member_on ? (
            <Detail label="Became a member">
              {formatDate(member.became_member_on)}
            </Detail>
          ) : null}
          {member.status === "inactive" && member.inactive_reason ? (
            <Detail label="Reason">{REASONS[member.inactive_reason]}</Detail>
          ) : null}
        </dl>
      </section>

      {titles.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-base!">Titles</h2>
          <ul className="m-0 list-none p-0">
            {titles.map((title) => {
              const where = title.department_id
                ? departmentNameById.get(title.department_id)
                : title.unit_id
                  ? unitNameById.get(title.unit_id)
                  : null;
              const current =
                title.starts_on <= today &&
                (title.ends_on === null || title.ends_on >= today);
              return (
                <li key={title.id} className="border-t border-line py-2">
                  <span className="font-medium">{title.name}</span>
                  {where ? <span className="text-muted"> · {where}</span> : null}
                  <span className="block text-sm text-muted">
                    {current ? "Now" : "Past"} · from{" "}
                    {formatDate(title.starts_on)}
                    {title.ends_on ? ` to ${formatDate(title.ends_on)}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {specialDates.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-base!">Special dates</h2>
          <ul className="m-0 list-none p-0">
            {specialDates.map((specialDate) => (
              <li key={specialDate.id} className="border-t border-line py-2">
                <span className="font-medium">{specialDate.label}</span>
                <span className="block text-sm text-muted">
                  {formatDate(specialDate.date)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 break-words whitespace-pre-line">{children}</dd>
    </>
  );
}
