// FourFold notification delivery worker (Supabase Edge Function, Deno).
//
// On each invocation it:
//   1. runs the database generator (fills the outbox from current state),
//   2. sends due email notifications through the app's Gmail account (SMTP),
//   3. sends due browser-push notifications to each device via Web Push,
//   4. records the outcome of every send back on the notification row.
//
// A scheduler (pg_cron + pg_net) calls this every few minutes. Set the secrets
// listed in supabase/functions/README.md before deploying.
//
// This file runs on Deno, not on the Next.js/Node build, so it is excluded from
// the project's tsc and ESLint (see tsconfig.json and eslint.config.mjs).

import { createClient } from "npm:@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import webpush from "npm:web-push@3.6.7";

type DueRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  recipient_login_id: string;
  email: string;
  full_name: string;
  send_at: string;
};

type PushTarget = { endpoint: string; p256dh: string; auth: string };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GMAIL_USER = Deno.env.get("GMAIL_USER") ?? "";
const GMAIL_APP_PASSWORD = Deno.env.get("GMAIL_APP_PASSWORD") ?? "";
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com";
const BATCH = 50;

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

function appUrl(link: string | null): string {
  const base = (Deno.env.get("APP_BASE_URL") ?? "").replace(/\/$/, "");
  if (!link) return base || "";
  return base ? `${base}${link}` : link;
}

async function markDelivered(
  id: string,
  channel: "email" | "push",
  status: "sent" | "failed" | "skipped",
  error?: string
): Promise<void> {
  await supabase.rpc("notifications_mark_delivered", {
    p_id: id,
    p_channel: channel,
    p_status: status,
    p_error: error ?? null,
  });
}

async function sendEmails(): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  const { data, error } = await supabase.rpc("notifications_due", {
    p_channel: "email",
    p_limit: BATCH,
  });
  if (error) throw new Error(`notifications_due(email): ${error.message}`);
  const allRows = (data ?? []) as DueRow[];
  if (allRows.length === 0) return { sent, failed };

  // While the data is still dummy, every member has an @example.com address.
  // Sending to those just produces bounces, which can get the Gmail account
  // rate-limited, so skip them. Set SEND_TO_EXAMPLE_ADDRESSES=true to override.
  const allowExample = (Deno.env.get("SEND_TO_EXAMPLE_ADDRESSES") ?? "") === "true";
  const rows: DueRow[] = [];
  for (const row of allRows) {
    if (!allowExample && row.email.toLowerCase().endsWith("@example.com")) {
      await markDelivered(row.id, "email", "skipped", "dummy address");
    } else {
      rows.push(row);
    }
  }
  if (rows.length === 0) return { sent, failed };

  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    for (const row of rows) await markDelivered(row.id, "email", "skipped", "email not configured");
    return { sent, failed };
  }

  const client = new SMTPClient({
    connection: {
      hostname: "smtp.gmail.com",
      port: 465,
      tls: true,
      auth: { username: GMAIL_USER, password: GMAIL_APP_PASSWORD },
    },
  });

  try {
    for (const row of rows) {
      try {
        const link = appUrl(row.link);
        await client.send({
          from: `FourFold <${GMAIL_USER}>`,
          to: row.email,
          subject: row.title,
          content: `${row.body}\n\n${link}`,
          html:
            `<p>${escapeHtml(row.body)}</p>` +
            (link ? `<p><a href="${escapeHtml(link)}">Open FourFold</a></p>` : ""),
        });
        await markDelivered(row.id, "email", "sent");
        sent += 1;
      } catch (sendError) {
        await markDelivered(row.id, "email", "failed", String(sendError));
        failed += 1;
      }
    }
  } finally {
    await client.close();
  }
  return { sent, failed };
}

async function sendPush(): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  const { data, error } = await supabase.rpc("notifications_due", {
    p_channel: "push",
    p_limit: BATCH,
  });
  if (error) throw new Error(`notifications_due(push): ${error.message}`);
  const rows = (data ?? []) as DueRow[];
  if (rows.length === 0) return { sent, failed };

  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    for (const row of rows) await markDelivered(row.id, "push", "skipped", "push not configured");
    return { sent, failed };
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  for (const row of rows) {
    const { data: targets, error: targetError } = await supabase.rpc(
      "notifications_push_targets",
      { p_login_id: row.recipient_login_id }
    );
    if (targetError) {
      await markDelivered(row.id, "push", "failed", targetError.message);
      failed += 1;
      continue;
    }
    const subs = (targets ?? []) as PushTarget[];
    if (subs.length === 0) {
      await markDelivered(row.id, "push", "skipped", "no device");
      continue;
    }
    const payload = JSON.stringify({
      title: row.title,
      body: row.body,
      link: appUrl(row.link),
      tag: row.kind,
    });
    let anyOk = false;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        );
        anyOk = true;
      } catch (pushError) {
        // A 404/410 means the subscription is gone; drop it.
        const status = (pushError as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        }
      }
    }
    await markDelivered(row.id, "push", anyOk ? "sent" : "failed");
    if (anyOk) sent += 1;
    else failed += 1;
  }
  return { sent, failed };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

Deno.serve(async () => {
  try {
    const { error: generateError } = await supabase.rpc("notifications_generate");
    if (generateError) throw new Error(`notifications_generate: ${generateError.message}`);

    const email = await sendEmails();
    const push = await sendPush();

    return new Response(
      JSON.stringify({ ok: true, email, push }),
      { headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ ok: false, error: String(error) }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
