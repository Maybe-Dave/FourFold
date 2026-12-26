import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import { CallLink } from "@/components/call-link";
import { Icon } from "@/components/icons";
import { formatDay, formatLagosDateTime, lagosToday } from "@/lib/dates";
import {
  FollowUpNoteForm,
  ReleaseFollowUpForm,
  ResultButtons,
} from "../../welfare-forms";

export const instant = false;

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RESULT_LABELS: Record<string, string> = {
  reached: "Reached",
  no_answer: "No answer",
  travelling: "Travelling",
  sick: "Sick",
  needs_visit: "Needs a visit",
  moved_away: "Moved away",
};

const STATUS_LABELS: Record<string, string> = {
  first_timer: "First timer",
  member: "Member",
  inactive: "Inactive",
};

export default async function WelfareMemberPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  if (!ID_PATTERN.test(memberId)) notFound();

  const { supabase, user } = await requireActiveLogin();
  const [
    { data: member, error: memberError },
    { data: sundays, error: sundaysError },
    { data: followUps, error: followUpsError },
    { data: roles, error: rolesError },
  ] = await Promise.all([
    supabase.rpc("welfare_member_details", { p_member_id: memberId }),
    supabase.rpc("welfare_member_sundays", { p_member_id: memberId }),
    supabase.rpc("welfare_member_follow_ups", { p_member_id: memberId }),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
  ]);

  if (memberError?.code === "P0002" || (!memberError && member.length === 0)) {
    notFound();
  }
  if (memberError?.code === "42501") redirect("/account?error=forbidden");
  if (memberError || sundaysError || followUpsError || rolesError) {
    throw new Error("Could not load this welfare record.");
  }
  const details = member[0];
  if (!details) notFound();

  const canReadNotes = roles.some(
    ({ role }) => role === "welfare" || role === "super_admin"
  );
  const isSuperAdmin = roles.some(({ role }) => role === "super_admin");
  const notesResult = canReadNotes
    ? await supabase.rpc("welfare_member_notes", { p_member_id: memberId })
    : null;
  if (notesResult?.error) {
    throw new Error("Could not load private follow-up notes.");
  }
  const notes = notesResult?.data ?? [];
  const today = lagosToday();
  const recent = [...sundays].sort((a, b) =>
    a.service_date.localeCompare(b.service_date)
  );
  const came = recent.filter((sunday) => sunday.present).length;

  return (
    <main>
      <p className="mt-0 mb-3">
        <Link href="/welfare" className="flex items-center gap-1 text-muted">
          <Icon name="back" className="size-4" />
          Follow-up
        </Link>
      </p>
      <h1 className="m-0!">{details.full_name}</h1>
      <p className="mt-1 mb-4 text-muted">
        {details.unit_name} ·{" "}
        {STATUS_LABELS[details.member_status] ?? details.member_status}
        {details.phone_owner === "parent" ? " · a parent's phone" : ""}
      </p>
      <CallLink
        phone={details.phone}
        name={details.full_name}
        parent={details.phone_owner === "parent"}
        big
        className="w-full tablet:w-auto"
      />

      <section className="mt-8 rounded-xl border border-line p-4">
        <h2 className="mt-0! text-base!">Sundays</h2>
        {recent.length === 0 ? (
          <p className="m-0 text-muted">No approved Sunday marks yet.</p>
        ) : (
          <>
            <p className="m-0 font-medium">
              Came {came} of the last {recent.length}{" "}
              {recent.length === 1 ? "Sunday" : "Sundays"}
            </p>
            <div
              role="img"
              aria-label={
                came === recent.length
                  ? `Came on all of the last ${recent.length} Sundays.`
                  : `Missed ${recent
                      .filter((sunday) => !sunday.present)
                      .map((sunday) => formatDay(sunday.service_date, { today }))
                      .join(", ")}.`
              }
              className="mt-3 flex flex-wrap gap-1.5"
            >
              {recent.map((sunday) => (
                <span
                  key={sunday.service_date}
                  title={`${formatDay(sunday.service_date, { today })} — ${
                    sunday.present ? "came" : "missed"
                  }`}
                  className={`size-6 rounded ${
                    sunday.present ? "bg-blue" : "border border-line"
                  }`}
                />
              ))}
            </div>
            <p className="mt-3 mb-0 text-sm text-muted">
              {formatDay(recent[0].service_date, { today })} to{" "}
              {formatDay(recent[recent.length - 1].service_date, { today })}. A
              filled square is a Sunday they came.
            </p>
          </>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-base!">Calls</h2>
        {followUps.length === 0 ? (
          <p className="text-muted">Nobody has called this person yet.</p>
        ) : (
          <ol className="m-0 grid list-none gap-4 p-0">
            {followUps.map((followUp) => {
              const canAct = isSuperAdmin || followUp.taken_by === user.id;
              const followUpNotes = notes.filter(
                (note) => note.follow_up_id === followUp.follow_up_id
              );
              const state = followUp.released_at
                ? `Put back on ${formatLagosDateTime(followUp.released_at)}`
                : followUp.result
                  ? RESULT_LABELS[followUp.result] ?? followUp.result
                  : "Waiting for a call";
              return (
                <li
                  key={followUp.follow_up_id}
                  className="rounded-xl border border-line p-4"
                >
                  <p className="m-0 font-medium">{state}</p>
                  <p className="mt-0.5 mb-0 text-sm text-muted">
                    {followUp.taken_by_name ?? "A welfare worker"} took this
                    name on {formatLagosDateTime(followUp.taken_at)}
                    {followUp.source_service_date
                      ? ` · list of ${formatDay(followUp.source_service_date, {
                          today,
                        })}`
                      : ""}
                  </p>
                  {followUp.result === "moved_away" ? (
                    <p className="mt-3 mb-0 rounded-lg bg-gold/15 p-3 text-sm">
                      Ask an editor to mark this person inactive.
                    </p>
                  ) : null}

                  {canAct && !followUp.released_at ? (
                    <div className="mt-3">
                      <ResultButtons
                        followUpId={followUp.follow_up_id}
                        memberId={memberId}
                        revision={followUp.revision}
                        currentResult={followUp.result}
                      />
                    </div>
                  ) : null}
                  {canAct ? (
                    <ReleaseFollowUpForm
                      followUpId={followUp.follow_up_id}
                      memberId={memberId}
                      revision={followUp.revision}
                      canRelease={!followUp.released_at && !followUp.result}
                    />
                  ) : null}

                  {canReadNotes ? (
                    <>
                      {followUpNotes.length > 0 ? (
                        <ul className="m-0 mt-4 list-none p-0">
                          {followUpNotes.map((note) => (
                            <li
                              key={note.note_id}
                              className="border-t border-line py-2"
                            >
                              <span className="whitespace-pre-line">
                                {note.body}
                              </span>
                              <span className="block text-sm text-muted">
                                {note.author_name},{" "}
                                {formatLagosDateTime(note.created_at)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {!followUp.released_at ? (
                        <FollowUpNoteForm
                          followUpId={followUp.follow_up_id}
                          memberId={memberId}
                        />
                      ) : null}
                    </>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
        {canReadNotes ? (
          <p className="text-sm text-muted">
            Notes are seen only by welfare and super admins.
          </p>
        ) : null}
      </section>
    </main>
  );
}
