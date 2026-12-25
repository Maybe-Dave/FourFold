# FourFold Database Schema

FourFold stores all data in PostgreSQL (managed via Supabase migrations in `supabase/migrations/`). Every table uses Row Level Security (RLS). Stage 4 grants `authenticated` only the listed table and column actions, and `anon` has no table access. Policy helpers live in the unexposed `private` schema and require an active login.

## How the tables connect

```mermaid
flowchart LR
  branches --> settings
  branches --> units
  branches --> departments
  branches --> activities
  branches --> services
  branches --> events
  branches --> members
  branches --> logins
  branches --> registrations

  units --> members
  members --> member_departments
  departments --> member_departments
  members --> titles
  members --> special_dates

  logins --> login_roles
  logins --> unit_leaders
  units --> unit_leaders

  services --> attendance_lists
  attendance_lists --> attendance_marks
  members --> attendance_marks
  services --> headcounts

  attendance_lists --> absence_suggestions
  members --> follow_ups
  absence_suggestions --> follow_ups
  follow_ups --> follow_up_notes

  services --> roster_entries
  activities --> roster_entries
  logins --> roster_entries

  events --> event_audiences
  logins --> notifications
  logins --> push_subscriptions
```

---

## Church setup

1. **`branches`** — Stores church branches (one `"Main Branch"` for now), with `active` flag. Top-level records carry `branch_id` so more branches can be added later.
2. **`settings`** — One configuration row per branch. Holds the time zone (`Africa/Lagos`) and attendance/follow-up thresholds (`regular_window`, `urgent_missed`, `max_suggestions`, `rest_days`, etc.).
3. **`units`** — Groups within a branch (`Children`, `Teenagers`, `Youth`, `Men`, `Women`). Each unit belongs to one Sunday `service_group` (`adults`, `teens`, or `children`) and can restrict gender (`Men` → male, `Women` → female).
4. **`departments`** — Serving teams within a branch (`Prayer`, `Choir`, `Ushering`, `Welfare`, `Security`). Names are unique per branch ignoring capitals.

## People

5. **`members`** — One row per person in a branch, including required E.164 phone number (`+234...`), gender, exactly one `unit_id`, lifecycle `status` (`first_timer`, `member`, `inactive`), and optional `inactive_reason` (required only when inactive). Members are never deleted.
6. **`member_departments`** — Links members to departments; a person can belong to any number of departments (including none), with each pair stored once.
7. **`titles`** — Historical labels on a member (`leader`, `assistant`, or `other`) with start and optional end dates, optionally tied to either a department or a unit (never both). Titles never grant app permissions.
8. **`special_dates`** — Stores non-birthday milestone dates for a member (`wedding_anniversary` or `other`) with a label and date. Birthdays stay directly on `members`.
9. **`registrations`** — Incoming first-timer/member submissions awaiting review (`pending`, `confirmed`, or `rejected`), linked to a branch, service group, unique `submission_id`, optional service, and optional matched/created member. Stage 5 also deduplicates pending likely-same-person submissions under a transaction lock.

## Logins

10. **`logins`** — Invited accounts that can sign in. Uses `auth.users.id` as its primary key and links to a branch and optionally a `members` row. Active logins can read other logins' names, member links, and active states. Email is withheld by column-level grants; only the checked super-admin login-list function returns it.
11. **`login_roles`** — Assigns permission roles (`super_admin`, `attendance_taker`, `editor`, `welfare`, `viewer`) to a login. One login can hold several roles, each pair once. Direct writes are denied; checked database functions manage roles.
12. **`unit_leaders`** — Links a login to a unit. This is not a role; it controls which follow-up names that login sees.
13. **`audit_log`** — Append-only history of every insert, update, and delete on 20 tracked tables, recording `table_name`, `record_id`, `action`, changed values, `changed_by` (`NULL` for system writes), and `changed_at`. Only super admins can read it. For `follow_up_notes`, note text is never stored.

## Attendance

14. **`services`** — Church services for a branch (`sunday`, `midweek`, `friday`, or `other`). Sunday services must fall on a Sunday, only one Sunday service is allowed per branch per date, and `kind` cannot change once lists or headcounts exist.
15. **`attendance_lists`** — One roll-call list per Sunday service and `service_group` (`adults`, `teens`, or `children`), tracking taker, status (`open`, `confirmed`, `submitted`, `approved`), submission timestamps, approval details, and a revision number for rejecting stale editor copies. Approved lists must have both `approved_by` and `approved_at`.
16. **`attendance_marks`** — One present/absent mark per member per Sunday attendance list, storing the `unit_id` the person belonged to that day. On insert, `unit_id` must match the member's current unit and the list's group; on update, only the recorded `unit_id` must match the list's group so historical lists stay editable after a member changes unit.
17. **`headcounts`** — Non-negative attendance totals per `service_group` for non-Sunday services (`midweek`, `friday`, `other`), with no names.

## Welfare

18. **`absence_suggestions`** — Suggested members needing follow-up from an attendance list, with category (`urgent`, `new`, `check_in`, `slipping`, `long_absent`), absence stats, and optional rank. One row per member per list.
19. **`follow_ups`** — Tracks who is following up with a member, when it was taken/released, contact time, and outcome (`reached`, `no_answer`, `travelling`, `sick`, `needs_visit`, `moved_away`). Only one open follow-up is allowed per member at a time.
20. **`follow_up_notes`** — Private notes attached to a follow-up and its author. RLS permits reads only for `welfare` and `super_admin`; unit leaders and editors cannot read them. Note text is never written to `audit_log`.

## Roster and events

21. **`activities`** — Reusable service duties per branch (`Opening prayer`, `Bible reading`, `Praise and worship`, `Announcements`) with display `sort_order`.
22. **`roster_entries`** — Assigns a login to an activity at a specific service, with an optional note. Unique per `(service_id, activity_id, login_id)` regardless of note.
23. **`events`** — Scheduled church events for a branch with time range, place, optional `for_everyone` flag, creator, and optional cancellation timestamp.
24. **`event_audiences`** — Targets a non-public event to specific units or departments; each row points to exactly one of `unit_id` or `department_id`.

## Notifications

25. **`notifications`** — Outbound and in-app messages for a login (`duty_reminder`, `special_date`, `event`, `absentees`, `pending_approval`, `taker_assignment`) with unique `dedupe_key`, delivery statuses for email and push, attempt counter, and `read_at`.
26. **`push_subscriptions`** — Browser/device web-push endpoints and keys (`p256dh`, `auth`) linked to a login, with an optional device description.

## Login and permission enforcement

- Every policy checks that `auth.uid()` has an active `public.logins` row. Disabling a login therefore blocks its next database request, even if an old session cookie remains.
- Role checks and unit-leader checks use `SECURITY DEFINER` helpers with an empty `search_path` in the private schema, avoiding policy recursion through `logins` and `login_roles`.
- Login creation, role changes, unit-alert links, and active-state changes go through checked database functions. A database trigger serializes super-admin removals and prevents deleting the last active super admin. Login rows cannot be deleted.
- The first real super admin is the bootstrap exception: `npm run admin:create` invites through Supabase Auth and inserts the login and role together over the development database connection because no real super-admin caller exists yet.
- Auth account blocking follows the database active-state update. If the Auth API step fails, the login remains database-disabled and the admin page exposes a retry action.
- Supabase Auth public sign-ups must be disabled in the hosted project settings; the app exposes no sign-up page.

## Stage 5 registration and member functions

The Stage 5 migration adds no tables. `public.submit_registration` is executable only by `service_role`; it checks repeat IDs and pending likely duplicates before applying the global 100-submissions-per-10-minute cap. The server action returns no information about whether a submission was new, repeated, or matched. Its honeypot path returns the same thank-you without calling the database.

Editors and super admins use checked database functions for registration queue reads, confirmation as a new person, linking to an existing member, rejecting, and removing a special date. The action functions check the active role again inside PostgreSQL and lock pending registrations before review. Existing-member linking can point to any member in the same branch, including inactive members, without modifying that member.

`public.search_members` is `SECURITY INVOKER`, uses safe arguments and `EXISTS` filters, and relies on Stage 4 row-level policies to return no rows for an inactive login. Search text is matched literally; phone lookup accepts digit-and-separator searches of at least four digits. Member UUIDs produced by the Stage 3 seed data are deterministic; `seed:check` and the database seed tests scope people-related totals to those IDs so made-up trial registrations do not affect them.

## Stage 6 attendance workflows

Attendance lists are submitted through `attendance_submit_list`, which serializes writes per list, records each submission ID and revision, and preserves the unit captured on existing marks. A taker may upload a saved copy after the Sunday deadline only when its device finish time was before local midnight and no later editor change supersedes it. Editors use revision checks for corrections. Approval is serialized with registration attendance updates; the shared lock is acquired before the list lock, and registration review locks the registration row before taking list locks in ascending ID order.

Only the checked headcount function writes non-Sunday totals; authenticated users have no direct headcount INSERT or UPDATE grant. Service dates become immutable after attendance lists or headcounts exist. Approved Sunday totals and approved lists can be read by any active login; unapproved rosters remain restricted to assigned takers, editors, and super admins. First-timers are promoted after the configured consecutive approved-Sunday streak, with the promotion date set to the last Sunday in that streak.

## Stage 7 welfare follow-up

Only approved Sunday marks contribute to welfare history. A missing mark is skipped, a person’s marks are combined across units, and a present mark wins when multiple lists have marks for the same Sunday. `private.recompute_absence_suggestions` reads the branch’s configured thresholds and updates one list as a set; it does not depend on a signed-in user. `absence_suggestions.is_current` distinguishes a current classification from a retained row still referenced by follow-up history.

Approving a list recomputes its suggestions and the group’s latest approved list when those are different. Reopening retires that list’s current suggestions and recomputes the latest remaining approved list. Confirming a registration recomputes approved lists whose marks it changed and the latest approved list for that group. These paths share the Stage 6 approval lock and acquire list locks in ascending ID order.

Checked `welfare_*` functions enforce active welfare/super-admin access or the caller’s current unit-leader links. Unit leaders receive only their units’ members and follow-up outcomes; the note reader and note writer are limited to welfare and super admins. Follow-up mutations set taker/author identity in PostgreSQL, serialize on the shared lock and row lock, and use revisions to reject stale concurrent actions. Notes remain append-only and their text remains excluded from audit history.

`seed:dev` recomputes the three seeded `2026-12-20` lists after inserting attendance. `seed:reset` removes notes, follow-ups, and suggestions in foreign-key order before attendance lists. `seed:check` reports each category and its ranked count for those lists.
