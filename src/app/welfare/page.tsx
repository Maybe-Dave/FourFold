import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import type { Enums } from "@/lib/supabase/database.types";
import { TakeFollowUpForm } from "./welfare-forms";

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

const RESULT_LABELS: Record<Enums<"follow_up_result">, string> = {
  reached: "Reached",
  no_answer: "No answer",
  travelling: "Travelling",
  sick: "Sick",
  needs_visit: "Needs a visit",
  moved_away: "Moved away",
};

function formatLagosDate(value: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "long",
    timeZone: "Africa/Lagos",
  }).format(new Date(`${value}T12:00:00Z`));
}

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

function phoneLabel(person: {
  phone: string;
  phone_owner: Enums<"phone_owner_type">;
}): string {
  return person.phone_owner === "parent"
    ? `${person.phone} (parent's phone)`
    : person.phone;
}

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

  return (
    <main>
      <h1>Welfare follow-up</h1>

      <form method="get">
        <label>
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
        <button type="submit">Filter</button>
      </form>

      {sections.map(({ group, list, absentees, open }) => {
        const suggested = absentees
          .filter((person) => person.suggestion_rank !== null)
          .sort(
            (a, b) => (a.suggestion_rank ?? 0) - (b.suggestion_rank ?? 0)
          );
        const contacted = absentees.filter((person) => person.result !== null);
        const longAbsent = absentees.filter(
          (person) => person.category === "long_absent"
        );
        const takenByMe = open.filter((entry) => entry.taken_by === user.id);
        const takenByOthers = open.filter(
          (entry) => entry.taken_by !== user.id
        );

        return (
          <section key={group}>
            <h2>{GROUP_LABELS[group]}</h2>
            {list ? (
              <>
                <p>Last approved list: {formatLagosDate(list.service_date)}</p>
                {list.reopened_date ? (
                  <p>
                    The list for {formatLagosDate(list.reopened_date)} was
                    reopened and is waiting for approval.
                  </p>
                ) : null}

                <h3>Suggested</h3>
                {suggested.length > 0 ? (
                  <ol>
                    {suggested.map((person) => (
                      <li key={person.member_id}>
                        <Link href={`/welfare/people/${person.member_id}`}>
                          {person.full_name}
                        </Link>{" "}
                        — {CATEGORY_LABELS[person.category ?? "urgent"]} —{" "}
                        {phoneLabel(person)}
                        <br />
                        {reasonText(person)}
                        {person.open_follow_up_id ? (
                          <span>
                            {" "}
                            Taken by{" "}
                            {person.open_taken_by_name ??
                              "another welfare worker"}
                            .
                          </span>
                        ) : canTake && list ? (
                          <TakeFollowUpForm
                            listId={list.list_id}
                            memberId={person.member_id}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>No suggestions for this list.</p>
                )}

                <h3>Contacted from this list</h3>
                {contacted.length > 0 ? (
                  <ul>
                    {contacted.map((person) => (
                      <li key={person.member_id}>
                        <Link href={`/welfare/people/${person.member_id}`}>
                          {person.full_name}
                        </Link>{" "}
                        — {RESULT_LABELS[person.result ?? "reached"]}
                        {person.result_contacted_at
                          ? ` on ${formatLagosDate(
                              person.result_contacted_at.slice(0, 10)
                            )}`
                          : ""}
                        {person.result_recorded_by_name
                          ? ` by ${person.result_recorded_by_name}`
                          : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Nobody has been contacted from this list yet.</p>
                )}

                <h3>Everyone absent</h3>
                {absentees.length > 0 ? (
                  <ul>
                    {absentees.map((person) => (
                      <li key={person.member_id}>
                        <Link href={`/welfare/people/${person.member_id}`}>
                          {person.full_name}
                        </Link>{" "}
                        — {person.unit_name}
                        {person.category
                          ? ` — ${CATEGORY_LABELS[person.category]}`
                          : ""}{" "}
                        — {phoneLabel(person)}
                        {person.open_follow_up_id ? (
                          <span>
                            {" "}
                            Taken by{" "}
                            {person.open_taken_by_name ??
                              "another welfare worker"}
                            .
                          </span>
                        ) : canTake && list ? (
                          <TakeFollowUpForm
                            listId={list.list_id}
                            memberId={person.member_id}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Nobody was absent on this list.</p>
                )}

                <h3>Long absent</h3>
                {longAbsent.length > 0 ? (
                  <ul>
                    {longAbsent.map((person) => (
                      <li key={person.member_id}>
                        <Link href={`/welfare/people/${person.member_id}`}>
                          {person.full_name}
                        </Link>{" "}
                        — {phoneLabel(person)}
                        {person.open_follow_up_id ? (
                          <span>
                            {" "}
                            Taken by{" "}
                            {person.open_taken_by_name ??
                              "another welfare worker"}
                            .
                          </span>
                        ) : canTake && list ? (
                          <TakeFollowUpForm
                            listId={list.list_id}
                            memberId={person.member_id}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Nobody is long absent in this group.</p>
                )}
              </>
            ) : (
              <p>No approved Sunday list yet.</p>
            )}

            <h3>Taken by me</h3>
            {takenByMe.length > 0 ? (
              <ul>
                {takenByMe.map((entry) => (
                  <li key={entry.follow_up_id}>
                    <Link href={`/welfare/people/${entry.member_id}`}>
                      {entry.full_name}
                    </Link>{" "}
                    — {entry.unit_name} — {phoneLabel(entry)}
                  </li>
                ))}
              </ul>
            ) : (
              <p>You have no open follow-ups in this group.</p>
            )}

            <h3>Taken by others</h3>
            {takenByOthers.length > 0 ? (
              <ul>
                {takenByOthers.map((entry) => (
                  <li key={entry.follow_up_id}>
                    <Link href={`/welfare/people/${entry.member_id}`}>
                      {entry.full_name}
                    </Link>{" "}
                    — Taken by {entry.taken_by_name ?? "welfare worker"}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No open follow-ups taken by others in this group.</p>
            )}
          </section>
        );
      })}
    </main>
  );
}
