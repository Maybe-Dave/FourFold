# Notification delivery — setup

The `send-notifications` Edge Function runs the database notification generator,
then sends due email and browser-push notifications. A scheduler calls it every
few minutes. Follow these steps once, on your machine and in the Supabase
dashboard. Nothing here contains secrets, so it is safe to commit; the secret
values live only in Supabase and Vercel.

## 1. Generate the VAPID keys (for browser push)

```
npx web-push generate-vapid-keys
```

Keep the public and private key it prints. The public key is also needed by the
web app.

## 2. Set the function secrets

```
npx.cmd supabase secrets set \
  GMAIL_USER="fourfold.app.citm@gmail.com" \
  GMAIL_APP_PASSWORD="qselhszkwlsmmscu" \
  VAPID_PUBLIC_KEY="BFp3fYwcfJDBoytwiHgR6auwi_ZeShQ8lBqOI4Qk97AzydaRuXVLpLssnn99T7-7EumfwtSBP9kbaBbX6U83guQ" \
  VAPID_PRIVATE_KEY="YxE3eyDlk1xRq4-DaI33AdGbDxOMYzqfm_yOcq3-_DI" \
  VAPID_SUBJECT="mailto:fourfold.app.citm@gmail.com" \
  APP_BASE_URL="https://fourfold-mauve.vercel.app"
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to the function
automatically — do not set them.

## 3. Deploy the function

```
npx.cmd supabase functions deploy send-notifications
```

Test it once by hand (this sends real email to any due recipients):

```
curl -X POST "https://<project-ref>.supabase.co/functions/v1/send-notifications" \
  -H "Authorization: Bearer <service_role_key>"
```

## 4. Enable the scheduler extensions

In the dashboard: **Database → Extensions**, enable **pg_cron** and **pg_net**.

## 5. Schedule the run

In the dashboard **SQL editor**, run this once (fill in your values). It calls
the function every 10 minutes:

```sql
select cron.schedule(
  'fourfold-notifications',
  '*/10 * * * *',
  $$
    select net.http_post(
      url := 'https://<project-ref>.supabase.co/functions/v1/send-notifications',
      headers := jsonb_build_object(
        'Authorization', 'Bearer <service_role_key>',
        'Content-Type', 'application/json'
      ),
      body := '{}'::jsonb
    );
  $$
);
```

To change the schedule later, run `select cron.unschedule('fourfold-notifications');`
and schedule it again. The service role key is sensitive — keep this SQL out of
the repo.

## 5b. Keep the app warm

A free Vercel function goes to sleep when nobody uses it, and the next person to
open the app waits one to three seconds while it wakes. Measured from Lagos in
December 2026: a warm page answered in about 0.6 s, the first page after a sleep
took 1.0 to 1.5 s, and the first one after a new deploy took 2.8 s.

A small call every five minutes keeps it awake. It also keeps the Supabase
project itself from pausing, which the free plan does after a week of no use.
In the **SQL editor**, run this once:

```sql
select cron.schedule(
  'fourfold-keep-warm',
  '*/5 * * * *',
  $$
    select net.http_get(url := 'https://<your-app-address>/api/health');
  $$
);
```

`/api/health` needs no key and makes one small database call, so it wakes the
app and its database connection together. To stop it:
`select cron.unschedule('fourfold-keep-warm');`

## 6. Give the web app the public key

Add the VAPID public key where the app reads it:

- In Vercel project settings → Environment Variables: `NEXT_PUBLIC_VAPID_PUBLIC_KEY = <public key>`
- In local `.env.local` for development: `NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key>`

Redeploy the web app. The `/notifications` page then shows "Notify me on this
device"; without this key it hides that button.

## Notes

- Email goes through Gmail SMTP (465/TLS). Gmail limits a free account to a few
  hundred messages a day — fine for one branch. Before real use, move to a sending
  domain with SPF/DKIM/DMARC (planned for Stage 11); switching to a provider such
  as Resend is a small change in `index.ts`.
- All send times are Lagos wall-clock, set by the generator.
- Browser push needs a secure origin (the Vercel URL works; `localhost` works for
  development). iOS requires the site be added to the Home Screen first.
