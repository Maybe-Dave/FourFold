<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Church App rules

- The app is called FourFold. Use that name wherever people see it.
- Work on one stage at a time. Do not build ahead.
- Show a plan and wait for approval before changing files.
- Time zone is Africa/Lagos. Store times in UTC, and work out "today", "Sunday" and "midnight" in Africa/Lagos.
- One branch now, but top-level records carry a branch_id so more branches can be added later.
- Units: Children, Teenagers, Youth, Men (CFM), Women (FWI). Each person has exactly one unit, changed by hand, never by age. Men must be male and Women must be female.
- Departments: Prayer, Choir, Ushering, Welfare, Security. A person can have any number, including none.
- Titles are labels with start and end dates. A title never gives any permission.
- Roles: super_admin, attendance_taker, editor, welfare, viewer. One login can hold several.
- Unit leader is not a role. It is a link between a login and a unit, and it decides whose follow-up names that login sees.
- Only invited people log in. Every login can read member records, including phone and address.
- There are three Sunday lists: adults (Youth, Men and Women), teens and children. Marks are present or absent only.
- Services other than Sunday store headcounts for adults, teens and children, with no names.
- Numbers count only after an editor approves the list.
- Never delete a person. Mark them inactive and keep their history.
- Private follow-up notes are readable only by welfare and super admins.
- Permissions are enforced in the database with row level security on every table, and tested. Hiding a button is not a permission.
- Grant database access explicitly. Do not rely on default grants.
- Use the secret key only on the server, and only where the logged-in user's own access cannot do the job. Say why in a comment.
- Record who changed what and when for every change to people, attendance, logins, roles and rosters.
- All database changes are migration files. Never edit a migration that has already been applied; add a new one.
- Always use --remote for Supabase database commands, for example npx supabase db push --remote. Never use supabase start or anything that needs Docker.
- Use only made-up people in dummy data. Use example.com for made-up emails.
- Never put a key, password or real person's details in code, tests, logs or Git.
- Never remove, skip or weaken a test to make it pass.
- Before saying a stage is done, run npm run check and report the real output, including failures.
