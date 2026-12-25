import Link from "next/link";
import { notFound } from "next/navigation";
import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import {
  FollowUpNoteForm,
  FollowUpResultForm,
  ReleaseFollowUpForm,
} from "../../welfare-forms";

export const instant = false;

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formatLagosDate(value: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "long",
    timeZone: "Africa/Lagos",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatLagosDateTime(value: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

export default async function WelfareMemberPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  if (!ID_PATTERN.test(memberId)) notFound();

  const { supabase, user } = await requireActiveLogin();
  const [{ data: member, error: memberError }, { data: sundays, error: sundaysError }, { data: followUps, error: followUpsError }, { data: roles, error: rolesError }] =
    await Promise.all([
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

  return (
    <main>
      <p><Link href="/welfare">Back to Welfare</Link></p>
      <h1>{details.full_name}</h1>
      <p>{details.unit_name} — {details.member_status.replaceAll("_", " ")}</p>
      <p>{details.phone} ({details.phone_owner})</p>

      <h2>Recent Sundays</h2>
      {sundays.length > 0 ? (
        <ul>
          {sundays.map((sunday) => (
            <li key={sunday.service_date}>
              {formatLagosDate(sunday.service_date)} — {sunday.present ? "Present" : "Absent"}
            </li>
          ))}
        </ul>
      ) : (
        <p>No approved Sunday marks.</p>
      )}

      <h2>Follow-up history</h2>
      {followUps.length > 0 ? (
        <ol>
          {followUps.map((followUp) => {
            const canAct =
              isSuperAdmin || followUp.taken_by === user.id;
            const followUpNotes = notes.filter(
              (note) => note.follow_up_id === followUp.follow_up_id
            );
            return (
              <li key={followUp.follow_up_id}>
                <p>
                  {followUp.source_service_date
                    ? `List: ${formatLagosDate(followUp.source_service_date)} — `
                    : ""}
                  Taken by {followUp.taken_by_name ?? "welfare worker"} on{" "}
                  {formatLagosDateTime(followUp.taken_at)}
                </p>
                <p>
                  {followUp.released_at
                    ? `Put back on ${formatLagosDateTime(followUp.released_at)}`
                    : followUp.result
                      ? `Result: ${followUp.result.replaceAll("_", " ")}`
                      : "Open"}
                  {followUp.contacted_at
                    ? ` — Contacted ${formatLagosDateTime(followUp.contacted_at)}`
                    : ""}
                </p>
                {followUp.result === "moved_away" ? (
                  <p>Ask an editor to mark this person inactive.</p>
                ) : null}
                {canAct ? (
                  <>
                    {!followUp.released_at ? (
                      <FollowUpResultForm
                        followUpId={followUp.follow_up_id}
                        memberId={memberId}
                        revision={followUp.revision}
                        currentResult={followUp.result}
                      />
                    ) : null}
                    <ReleaseFollowUpForm
                      followUpId={followUp.follow_up_id}
                      memberId={memberId}
                      revision={followUp.revision}
                      canRelease={!followUp.released_at && !followUp.result}
                    />
                  </>
                ) : null}
                {canReadNotes ? (
                  <>
                    <ul>
                      {followUpNotes.map((note) => (
                        <li key={note.note_id}>
                          {note.body} — {note.author_name},{" "}
                          {formatLagosDateTime(note.created_at)}
                        </li>
                      ))}
                    </ul>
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
      ) : (
        <p>No follow-up history.</p>
      )}
    </main>
  );
}
