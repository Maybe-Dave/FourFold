import Link from "next/link";
import { Icon } from "@/components/icons";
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
      <p className="mt-0 mb-3">
        <Link href="/roster" className="flex items-center gap-1 text-muted">
          <Icon name="back" className="size-4" />
          Roster
        </Link>
      </p>
      <h1>Duties</h1>
      <p className="text-muted">
        These are the duties you can give out on the roster. Turning one off
        keeps past rosters but hides it from new ones.
      </p>

      {activities.length === 0 ? (
        <p className="text-muted">No duties yet.</p>
      ) : (
        <ul className="m-0 grid list-none gap-4 p-0 computer:grid-cols-2">
          {activities.map((activity) => (
            <li
              key={activity.id}
              className="rounded-xl border border-line p-4"
            >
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

      <details className="mt-8 rounded-xl border border-line p-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Add a duty</summary>
        <AddActivityForm />
      </details>
    </main>
  );
}
