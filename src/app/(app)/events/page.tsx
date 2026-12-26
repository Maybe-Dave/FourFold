import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import {
  CancelEventForm,
  CreateEventForm,
  type Option,
} from "./events-forms";

export const instant = false;

type Audience = { type: "unit" | "department"; name: string };

function formatWhen(startsAt: string, endsAt: string | null): string {
  const start = new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  }).format(new Date(startsAt));
  if (!endsAt) return `${start} (Lagos time)`;
  const end = new Intl.DateTimeFormat("en-NG", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  }).format(new Date(endsAt));
  return `${start} to ${end} (Lagos time)`;
}

function audienceLabel(forEveryone: boolean, audiences: Audience[]): string {
  if (forEveryone) return "Everyone with a login";
  if (audiences.length === 0) return "Chosen units and departments";
  return audiences.map((item) => item.name).join(", ");
}

export default async function EventsPage() {
  const { supabase, user } = await requireActiveLogin();

  const [{ data: mine, error: mineError }, { data: roleRows, error: roleError }] =
    await Promise.all([
      supabase.rpc("events_for_me"),
      supabase.from("login_roles").select("role").eq("login_id", user.id),
    ]);
  if (mineError?.code === "42501") redirect("/account");
  if (mineError || roleError) throw new Error("Could not load events.");

  const roleSet = new Set(roleRows.map(({ role }) => role));
  const canEdit = roleSet.has("editor") || roleSet.has("super_admin");

  let units: Option[] = [];
  let departments: Option[] = [];
  let managed: Array<{
    id: string;
    title: string;
    details: string | null;
    place: string | null;
    starts_at: string;
    ends_at: string | null;
    for_everyone: boolean;
    cancelled_at: string | null;
    audiences: Audience[];
  }> = [];
  if (canEdit) {
    const [unitsResult, departmentsResult, managedResult] = await Promise.all([
      supabase.from("units").select("id, name").order("name"),
      supabase.from("departments").select("id, name").eq("active", true).order("name"),
      supabase.rpc("admin_events_list", { p_include_cancelled: true }),
    ]);
    if (unitsResult.error || departmentsResult.error || managedResult.error) {
      throw new Error("Could not load the event settings.");
    }
    units = unitsResult.data.map((unit) => ({ id: unit.id, name: unit.name }));
    departments = departmentsResult.data.map((department) => ({
      id: department.id,
      name: department.name,
    }));
    managed = managedResult.data;
  }

  return (
    <main>
      <h1>Events</h1>

      <section>
        <h2 className="text-base!">Coming up</h2>
        {mine.length === 0 ? (
          <p className="text-muted">Nothing coming up for you.</p>
        ) : (
          <ul className="m-0 grid list-none gap-4 p-0 computer:grid-cols-2">
            {mine.map((event) => (
              <li
                key={event.id}
                className="rounded-xl border border-line p-4"
              >
                <p className="m-0 font-medium">{event.title}</p>
                <p className="mt-1 mb-0 text-sm">
                  {formatWhen(event.starts_at, event.ends_at)}
                </p>
                {event.place ? (
                  <p className="mt-1 mb-0 text-sm text-muted">{event.place}</p>
                ) : null}
                {event.details ? (
                  <p className="mt-2 mb-0 whitespace-pre-line">
                    {event.details}
                  </p>
                ) : null}
                <p className="mt-2 mb-0 text-sm text-muted">
                  For {audienceLabel(event.for_everyone, event.audiences)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit ? (
        <>
          <section className="mt-10">
            <details className="rounded-xl border border-line p-4">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">
                Add an event
              </summary>
              <CreateEventForm units={units} departments={departments} />
            </details>
          </section>

          <section className="mt-10">
            <h2 className="text-base!">All events</h2>
            {managed.length === 0 ? (
              <p className="text-muted">No events yet.</p>
            ) : (
              <ul className="m-0 list-none p-0">
                {managed.map((event) => (
                  <li
                    key={event.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3"
                  >
                    <span>
                      <span className="font-medium">{event.title}</span>
                      {event.cancelled_at ? (
                        <span className="ml-2 rounded bg-control px-1.5 py-0.5 text-xs text-muted">
                          Called off
                        </span>
                      ) : null}
                      <span className="block text-sm text-muted">
                        {formatWhen(event.starts_at, event.ends_at)} · for{" "}
                        {audienceLabel(event.for_everyone, event.audiences)}
                      </span>
                    </span>
                    {event.cancelled_at ? null : (
                      <CancelEventForm eventId={event.id} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
