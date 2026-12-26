# FourFold

FourFold is a church management web app built with Next.js (App Router, TypeScript) and Supabase.

> **Current status:** Stage 4 is committed. Stage 5 adds public registration, editor review, member management, and registration QR codes. Its migration is awaiting review and has not been applied.

## Prerequisites

- **Node.js** 22.12+ (or 24+ LTS)
- **npm** (comes with Node.js)
- A hosted **Supabase** project (Docker is **not** required)

> **Windows PowerShell note:** If PowerShell says `npm.ps1 cannot be loaded because running scripts is disabled`, run `npm.cmd` and `npx.cmd` instead of `npm` and `npx` (or run commands in Command Prompt / Git Bash).

## 1. Install dependencies

From the project root:

```bash
npm install
```

## 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your values from the Supabase Dashboard (**Settings → API Keys**):

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

Fill in these values in `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL` — your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — your Supabase **publishable** key (`sb_publishable_...`)
- `SUPABASE_SECRET_KEY` — your Supabase **secret** key (`sb_secret_...`)
- `NEXT_PUBLIC_SITE_URL` — the public FourFold site origin used for registration QR codes

Never commit `.env.local` to Git and never share your secret key. `.env.local` is ignored by Git automatically.

## 3. Link Supabase and apply migrations

All database changes live as SQL files in `supabase/migrations/` and are applied with the Supabase CLI (installed as a dev dependency). Never edit the database by hand in the dashboard.

1. Log in to Supabase:

   ```bash
   npx supabase login
   ```

2. Link this folder to your hosted Supabase project (replace `<your-project-ref>` with the ID from your Supabase dashboard URL):

   ```bash
   npx supabase link --project-ref <your-project-ref>
   ```

   Enter your database password when prompted.

3. Apply all pending migrations to your remote hosted database:

   ```bash
   npx supabase db push --remote
   ```

   This version of the Supabase CLI targets a local Docker database by default. Always pass `--remote` for Supabase database commands (for example `npx supabase db push --remote`). Never run `supabase start` or anything that requires Docker.

To create a new migration later, run:

```bash
npx supabase migration new short_description
```

Never edit a migration file that has already been applied; always add a new one.

## 4. Run the app locally

```bash
npm run dev
```

Open:

- [http://localhost:3000](http://localhost:3000) — shows `FourFold` and `Backend in progress`
- [http://localhost:3000/api/health](http://localhost:3000/api/health) — calls `public.health_check()` in Supabase and returns:

  ```json
  { "app": "ok", "database": "ok", "time": "2026-..." }
  ```

  If the database check fails, it returns HTTP `503` with `"database": "error"` and no internal details (the failure reason is logged on the server terminal only).

## 5. Run all checks

Run lint, type checking, tests, and a production build in order (stops at the first failure):

```bash
npm run check
```

Individual commands:

- `npm run lint` — run ESLint
- `npm run typecheck` — generate Next.js route types and run TypeScript checking (`tsc --noEmit`)
- `npm run test` — run Vitest once
- `npm run build` — build the production app
- `npm run seed:passwords` — set the local development password for the 15 dummy logins
- `npm run test:db` — run the database integration and permission tests against the development project
- `npm run test:logins` — verify dummy logins and that hosted public sign-up is disabled
- `npm run admin:create` — invite the first real super admin after Stage 4 migrations are applied
- `npm run db:types` — regenerate public database types from the linked remote project after its migrations are applied

Set `TEST_LOGIN_PASSWORD` in `.env.local` before running `seed:passwords` or `test:logins`. It must be at least 16 characters and is never printed. `admin:create`, seed scripts, and these checks are development-project-only.

In the hosted Supabase Auth settings, disable public sign-ups. The app has no public sign-up page, and `npm run test:logins` also verifies that the Auth API rejects sign-up requests.

The public registration form is at `/register`, where the person chooses adult, teen, or child. `/register/adults`, `/register/teens`, and `/register/children` open the same form with that choice made. Editors and super admins review submissions at `/admin/registrations`, print its QR code at `/admin/qr`, and manage member records at `/members`.
