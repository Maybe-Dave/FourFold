import { redirect } from "next/navigation";
import { requireActiveLogin } from "@/lib/auth";
import { getVapidPublicKey } from "@/lib/env";
import { MarkAllReadForm, MarkReadForm } from "./notifications-forms";
import { PushToggle } from "./push-toggle";

export const instant = false;

function formatWhen(sendAt: string): string {
  return new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  }).format(new Date(sendAt));
}

export default async function NotificationsPage() {
  const { supabase } = await requireActiveLogin();

  const { data, error } = await supabase.rpc("notifications_for_me", {
    p_limit: 100,
  });
  if (error?.code === "42501") redirect("/account");
  if (error) throw new Error("Could not load your notifications.");

  const notifications = data ?? [];
  const unread = notifications.filter((item) => item.read_at === null).length;
  const vapidPublicKey = getVapidPublicKey();

  return (
    <main>
      <h1>Notifications</h1>

      <PushToggle vapidPublicKey={vapidPublicKey} />

      <p>
        {unread === 0
          ? "You are all caught up."
          : `${unread} unread notification${unread === 1 ? "" : "s"}.`}
      </p>

      {unread > 0 ? <MarkAllReadForm /> : null}

      {notifications.length === 0 ? (
        <p>Nothing here yet.</p>
      ) : (
        <ul>
          {notifications.map((item) => (
            <li key={item.id} data-unread={item.read_at === null ? "true" : "false"}>
              <strong>{item.title}</strong>
              {item.read_at === null ? <span> (new)</span> : null}
              <p>{item.body}</p>
              <p>{formatWhen(item.send_at)} (Lagos time)</p>
              {item.link ? <a href={item.link}>Open</a> : null}
              {item.read_at === null ? <MarkReadForm id={item.id} /> : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
