# Going live: FourFold

Everything below is built and tested with **dummy data on the development project**
(`mmbvpefzofofcarjsuwe`). This checklist is what to do once, in order, before real
church data goes into a **separate** production project. Nothing here should be
skipped — the records include home addresses and children's details.

## 1. Get approval and consent

- [ ] The church leadership has approved collecting and storing member data.
- [ ] A short consent line is added to the three registration forms (adults,
      teens, children), because the forms collect addresses and children's details.

## 2. Create the production project

- [ ] Create a **second** Supabase project for real data (the free plan allows two).
      Keep the dev project for building.
- [ ] `supabase link` to the new project, then `npm run db:push` (migrations) to
      build all 26 tables and functions on it. Do **not** run any `seed:*` command
      against it.
- [ ] Set the production environment variables (new project's URL and keys) in
      Vercel and in a local `.env.local` you keep off the repo.
- [ ] Deploy the `send-notifications` edge function to the new project and set its
      secrets there; add the cron schedule (`*/10 * * * *`) and enable `pg_cron` +
      `pg_net`.
- [ ] Add the keep-warm schedule as well, so the first person to open the app in
      the morning does not wait for a cold start. See **Keep the app warm** in
      `supabase/functions/README.md`.

## 3. Rotate every secret that was shared during the build

These were pasted into chat while building and must be replaced before real use.
**Never commit any secret value to this repo.**

- [ ] **Supabase service role key** — move the cron/edge function to an `sb_secret_`
      key, then disable the legacy API keys (reversible; it does not sign users out).
- [ ] **Gmail app password** — generate a new one and update the function secret.
- [ ] **VAPID keys** — regenerate, update the function secret and the Vercel
      `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
- [ ] **The app Gmail account password** — change it and turn on 2-factor sign-in.

## 4. Email that actually reaches people

- [ ] Use a sending domain you own (not the plain Gmail address) and set up
      **SPF, DKIM and DMARC** so mail doesn't land in spam. (A service such as
      Resend is a small change to the edge function if Gmail's limits are too low.)

## 5. Prove the backend is safe for real data

- [ ] `npm run verify` — every test from stages 1–10 passes in one run
      (lint, types, app tests, build, then the database tests).
- [ ] `npm run check:live` against the production project — reports **0** dummy
      people and **0** test logins.
- [ ] Backups: add the repository secrets `SUPABASE_DB_HOST`, `SUPABASE_DB_USER`,
      `SUPABASE_DB_PASSWORD`, `BACKUP_PASSPHRASE` (pointing at the production
      project), then enable the **Weekly backup** GitHub Action. Run it once by hand
      (`workflow_dispatch`) to confirm an encrypted artifact appears.
- [ ] Restore drill: download a backup artifact, `npm run restore -- <file.sql.enc>`
      to decrypt, load it into an empty scratch project (push migrations, then load
      the data), and `npm run restore -- --verify <file.counts.json>` — all 26
      tables match.

## 6. Load the real member list

- [ ] Fill the member-list template with the real members, export it to CSV, and
      run the importer — start with a 10-person trial and check the results before
      importing everyone. (Template and importer: see `docs/MEMBER-IMPORT.md`.)

---

Keep the `BACKUP_PASSPHRASE` somewhere safe and separate — without it a backup
cannot be restored.
