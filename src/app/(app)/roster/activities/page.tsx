import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import { AddActivityForm, EditActivityForm } from "../roster-forms";

export const instant = false;

export default async function ActivitiesPage() {
  const { supabase } = await requireActiveLogin();

  const { data: activities, error } = await supabase.rpc("admin_list_activities", {
    p_include_inactive: true,
  });
  if (error?.code === "42501") redirect("/account");
  if (error) throw new Error("Could not load the duties.");

  return (
    <main>
      <h1>Duties</h1>
      <p>
        <Link href="/roster">Back to the roster</Link>
      </p>
      <p>
        These are the duties you can assign on the roster. Turning one off keeps
        past rosters but hides it from new assignments.
      </p>

      {activities.length === 0 ? (
        <p>No duties yet.</p>
      ) : (
        <ul>
          {activities.map((activity) => (
            <li key={activity.id}>
              <EditActivityForm
                id={activity.id}
                name={activity.name}
                sortOrder={activity.sort_order}
                active={activity.active}
              />
            </li>
          ))}
        </ul>
      )}

      <section>
        <h2>Add a duty</h2>
        <AddActivityForm />
      </section>
    </main>
  );
}
