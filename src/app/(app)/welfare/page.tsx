import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import type { Enums } from "@/lib/supabase/database.types";
import { CallLink } from "@/components/call-link";
import { formatDay, lagosToday } from "@/lib/dates";
import {
  ReleaseFollowUpForm,
  ResultButtons,
  TakeFollowUpForm,
} from "./welfare-forms";

export const instant = false;

const GROUP_LABELS: Record<Enums<"service_group">, string> = {
  adults: "Adults",
  teens: "Teenagers",
  children: "Children",
};

const CATEGORY_LABELS: Record<Enums<"absence_category">, string> = {
  urgent: "Urgent",
  new: "New",
  check_in: "Check in",
  slipping: "Slipping",
  long_absent: "Long absent",
};

const CATEGORY_STYLES: Record<Enums<"absence_category">, string> = {
  urgent: "bg-red-tint text-red",
  new: "bg-violet/10 text-violet",
  check_in: "bg-blue-tint text-blue",
  slipping: "bg-gold/15 text-ink",
  long_absent: "bg-control text-muted",
};

const RESULT_LABELS: Record<Enums<"follow_up_result">, string> = {
  reached: "Reached",
  no_answer: "No answer",
  travelling: "Travelling",
  sick: "Sick",
  needs_visit: "Needs a visit",
  moved_away: "Moved away",
};

type Absentee = {
  member_id: string;
  full_name: string;
  unit_name: string;
  member_status: Enums<"member_status">;
  phone: string;
  phone_owner: Enums<"phone_owner_type">;
  category: Enums<"absence_category"> | null;
  missed_in_a_row: number | null;
  attended_before: number | null;
  sundays_before: number | null;
  suggestion_rank: number | null;
  open_follow_up_id: string | null;
  open_taken_by_name: string | null;
  result: Enums<"follow_up_result"> | null;
  result_contacted_at: string | null;
  result_recorded_by_name: string | null;
};

function reasonText(person: Absentee): string {
  const missed = person.missed_in_a_row ?? 0;
  const attended = person.attended_before ?? 0;
  const before = person.sundays_before ?? 0;
  const missedPart =
    missed === 1 ? "Missed the last Sunday." : `Missed ${missed} in a row.`;
  if (before === 0) return missedPart;
  return `${missedPart} Came ${attended} of the ${before} Sundays before that.`;
}

export default async function WelfarePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { supabase, user } = await requireActiveLogin();
  const params = await searchParams;
  const unitParam = Array.isArray(params.unit) ? params.unit[0] : params.unit;

  const [{ data: units, error: unitsError }, { data: roleRows, error: roleError }] =
    await Promise.all([
      supabase.rpc("welfare_units"),
      supabase.from("login_roles").select("role").eq("login_id", user.id),
    ]);
  if (unitsError?.code === "42501") redirect("/account");
  if (unitsError || roleError) {
    throw new Error("Could not load welfare information.");
  }

  const roleSet = new Set(roleRows.map(({ role }) => role));
  const canTake = roleSet.has("welfare") || roleSet.has("super_admin");
  const today = lagosToday();

  const allowedUnitIds = new Set(units.map((unit) => unit.unit_id));
  const selectedUnit =
    unitParam && allowedUnitIds.has(unitParam) ? unitParam : null;

  const groups = [...new Set(units.map((unit) => unit.service_group))].sort(
    (a, b) => {
      const order: Enums<"service_group">[] = ["adults", "teens", "children"];
      return order.indexOf(a) - order.indexOf(b);
    }
  );

  const sections = await Promise.all(
    groups.map(async (group) => {
      const { data: latest, error: latestError } = await supabase.rpc(
        "welfare_latest_list",
        { p_service_group: group }
      );
      if (latestError) throw new Error("Could not load the latest list.");
      const list = latest[0] ?? null;

      const [absenteesResult, openResult] = await Promise.all([
        list
          ? supabase.rpc("welfare_list_absentees", {
              p_list_id: list.list_id,
              p_unit_id: selectedUnit,
            })
          : Promise.resolve({ data: [], error: null }),
        supabase.rpc("welfare_open_follow_ups", {
          p_service_group: group,
          p_unit_id: selectedUnit,
        }),
      ]);
      if (absenteesResult.error || openResult.error) {
        throw new Error("Could not load follow-up information.");
      }
      return {
        group,
        list,
        absentees: absenteesResult.data as Absentee[],
        open: openResult.data,
      };
    })
  );

  const mine = sections.flatMap(({ group, open }) =>
    open
      .filter((entry) => entry.taken_by === user.id)
      .map((entry) => ({ ...entry, group }))
  );

  return (
    <main>
      <h1 className="m-0!">Follow-up</h1>
      <p className="mt-1 text-muted">
        The names come from the last approved Sunday list.
        {canTake ? " Take a name, call, then say what happened." : ""}
      </p>

      {units.length > 1 ? (
        <form
          method="get"
          className="flex! max-w-none! flex-wrap items-end gap-3"
        >
          <label className="m-0! w-auto!">
            Unit
            <select name="unit" defaultValue={selectedUnit ?? ""}>
              <option value="">All my units</option>
              {units.map((unit) => (
                <option key={unit.unit_id} value={unit.unit_id}>
                  {unit.unit_name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="border-control! bg-transparent! text-ink!">
            Show
          </button>
        </form>
      ) : null}

      {mine.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-base!">
            Your calls ({mine.length})
          </h2>
          <ul className="m-0 grid list-none gap-4 p-0 computer:grid-cols-2">
            {mine.map((entry) => (
              <li
                key={entry.follow_up_id}
                className="rounded-xl border border-line p-4"
              >
                <Link
                  href={`/welfare/people/${entry.member_id}`}
                  className="font-medium text-ink"
                >
                  {entry.full_name}
                </Link>
                <p className="mt-0.5 mb-3 text-sm text-muted">
                  {entry.unit_name} · {GROUP_LABELS[entry.group]}
                  {entry.source_service_date
                    ? ` · list of ${formatDay(entry.source_service_date, { today })}`
                    : ""}
                  {entry.phone_owner === "parent"
                    ? " · a parent's phone"
                    : ""}
                </p>
                <CallLink
                  phone={entry.phone}
                  name={entry.full_name}
                  parent={entry.phone_owner === "parent"}
                  big
                  className="w-full"
                />
                <div className="mt-3">
                  <ResultButtons
                    followUpId={entry.follow_up_id}
                    memberId={entry.member_id}
                    revision={entry.revision}
                    currentResult={null}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <Link
                    href={`/welfare/people/${entry.member_id}`}
                    className="text-sm"
                  >
                    Notes and history
                  </Link>
                  <span className="[&_form]:m-0! [&_form]:w-auto!">
                    <ReleaseFollowUpForm
                      followUpId={entry.follow_up_id}
                      memberId={entry.member_id}
                      revision={entry.revision}
                      canRelease
                    />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {sections.map(({ group, list, absentees, open }) => {
        const suggested = absentees
          .filter((person) => person.suggestion_rank !== null)
          .sort((a, b) => (a.suggestion_rank ?? 0) - (b.suggestion_rank ?? 0));
        const contacted = absentees.filter((person) => person.result !== null);
        const longAbsent = absentees.filter(
          (person) => person.category === "long_absent"
        );
        const takenByOthers = open.filter((entry) => entry.taken_by !== user.id);

        return (
          <section key={group} className="mt-10">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line pb-2">
              <h2 className="m-0! text-base!">{GROUP_LABELS[group]}</h2>
              <span className="text-sm text-muted">
                {list
                  ? `List of ${formatDay(list.service_date, { today })}`
                  : "No approved Sunday list yet"}
              </span>
            </div>

            {list?.reopened_date ? (
              <p className="mt-3 rounded-lg bg-gold/15 p-3 text-sm">
                The list for {formatDay(list.reopened_date, { today })} was
                reopened and is waiting for approval.
              </p>
            ) : null}

            {list ? (
              <>
                {suggested.length > 0 ? (
                  <ul className="m-0 mt-4 grid list-none gap-3 p-0 computer:grid-cols-2">
                    {suggested.map((person) => (
                      <li
                        key={person.member_id}
                        className="rounded-xl border border-line p-4"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Link
                            href={`/welfare/people/${person.member_id}`}
                            className="font-medium text-ink"
                          >
                            {person.full_name}
                          </Link>
                          {person.category ? (
                            <span
                              className={`rounded px-2 py-0.5 text-xs ${
                                CATEGORY_STYLES[person.category]
                              }`}
                            >
                              {CATEGORY_LABELS[person.category]}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 mb-3 text-sm text-muted">
                          {person.unit_name} · {reasonText(person)}
                        </p>
                        <div className="flex flex-col items-stretch gap-3 tablet:flex-row tablet:items-center">
                          <CallLink
                            phone={person.phone}
                            name={person.full_name}
                            parent={person.phone_owner === "parent"}
                          />
                          {person.open_follow_up_id ? (
                            <span className="text-sm text-muted">
                              {person.open_taken_by_name ?? "Someone"} is calling
                            </span>
                          ) : canTake ? (
                            <TakeFollowUpForm
                              listId={list.list_id}
                              memberId={person.member_id}
                            />
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">
                    Nobody to suggest from this list.
                  </p>
                )}

                <Collapsible
                  title="Everyone absent"
                  count={absentees.length}
                  empty="Nobody was absent on this list."
                >
                  {absentees.map((person) => (
                    <PersonLine
                      key={person.member_id}
                      memberId={person.member_id}
                      name={person.full_name}
                      note={`${person.unit_name}${
                        person.category
                          ? ` · ${CATEGORY_LABELS[person.category]}`
                          : ""
                      }`}
                    >
                      {person.open_follow_up_id ? (
                        <span className="text-sm text-muted">
                          {person.open_taken_by_name ?? "Someone"} is calling
                        </span>
                      ) : canTake ? (
                        <TakeFollowUpForm
                          listId={list.list_id}
                          memberId={person.member_id}
                        />
                      ) : null}
                    </PersonLine>
                  ))}
                </Collapsible>

                <Collapsible
                  title="Away for a long time"
                  count={longAbsent.length}
                  empty="Nobody in this group."
                >
                  {longAbsent.map((person) => (
                    <PersonLine
                      key={person.member_id}
                      memberId={person.member_id}
                      name={person.full_name}
                      note={person.unit_name}
                    >
                      {person.open_follow_up_id ? (
                        <span className="text-sm text-muted">
                          {person.open_taken_by_name ?? "Someone"} is calling
                        </span>
                      ) : canTake ? (
                        <TakeFollowUpForm
                          listId={list.list_id}
                          memberId={person.member_id}
                        />
                      ) : null}
                    </PersonLine>
                  ))}
                </Collapsible>

                <Collapsible
                  title="Already called"
                  count={contacted.length}
                  empty="Nobody has been called from this list yet."
                >
                  {contacted.map((person) => (
                    <PersonLine
                      key={person.member_id}
                      memberId={person.member_id}
                      name={person.full_name}
                      note={`${RESULT_LABELS[person.result ?? "reached"]}${
                        person.result_contacted_at
                          ? ` on ${formatDay(
                              person.result_contacted_at.slice(0, 10),
                              { today }
                            )}`
                          : ""
                      }${
                        person.result_recorded_by_name
                          ? ` · ${person.result_recorded_by_name}`
                          : ""
                      }`}
                    />
                  ))}
                </Collapsible>
              </>
            ) : null}

            <Collapsible
              title="Taken by others"
              count={takenByOthers.length}
              empty="Nobody else is calling in this group."
            >
              {takenByOthers.map((entry) => (
                <PersonLine
                  key={entry.follow_up_id}
                  memberId={entry.member_id}
                  name={entry.full_name}
                  note={`${entry.unit_name} · ${
                    entry.taken_by_name ?? "A welfare worker"
                  } is calling`}
                />
              ))}
            </Collapsible>
          </section>
        );
      })}
    </main>
  );
}

function Collapsible({
  title,
  count,
  empty,
  children,
}: {
  title: string;
  count: number;
  empty: string;
  children?: React.ReactNode;
}) {
  return (
    <details className="mt-3 border-t border-line">
      <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
        {title}
        <span className="text-sm text-muted">{count}</span>
      </summary>
      {count === 0 ? (
        <p className="mb-3 text-muted">{empty}</p>
      ) : (
        <ul className="m-0 mb-3 list-none p-0">{children}</ul>
      )}
    </details>
  );
}

function PersonLine({
  memberId,
  name,
  note,
  children,
}: {
  memberId: string;
  name: string;
  note: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-2">
      <span>
        <Link href={`/welfare/people/${memberId}`} className="text-ink">
          {name}
        </Link>
        <span className="block text-sm text-muted">{note}</span>
      </span>
      {children}
    </li>
  );
}
