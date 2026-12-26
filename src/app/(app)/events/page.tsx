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
        <h2>Upcoming</h2>
        {mine.length === 0 ? (
          <p>No upcoming events for you.</p>
        ) : (
          <ul>
            {mine.map((event) => (
              <li key={event.id}>
                <strong>{event.title}</strong>
                <p>{formatWhen(event.starts_at, event.ends_at)}</p>
                {event.place ? <p>{event.place}</p> : null}
                {event.details ? <p>{event.details}</p> : null}
                <p>For: {audienceLabel(event.for_everyone, event.audiences)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit ? (
        <>
          <section>
            <h2>Create an event</h2>
            <CreateEventForm units={units} departments={departments} />
          </section>

          <section>
            <h2>All events</h2>
            {managed.length === 0 ? (
              <p>No events yet.</p>
            ) : (
              <ul>
                {managed.map((event) => (
                  <li key={event.id}>
                    <strong>{event.title}</strong>
                    {event.cancelled_at ? " — cancelled" : ""}
                    <p>{formatWhen(event.starts_at, event.ends_at)}</p>
                    <p>For: {audienceLabel(event.for_everyone, event.audiences)}</p>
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
