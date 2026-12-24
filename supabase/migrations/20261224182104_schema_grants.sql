-- FourFold Stage 2: Explicit table grants.
-- anon and authenticated receive no table access until Stage 4 RLS policies are added.
-- service_role receives only what the server needs: no DELETE on members, no UPDATE/DELETE on audit_log.

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.branches,
  public.settings,
  public.units,
  public.departments,
  public.member_departments,
  public.titles,
  public.special_dates,
  public.registrations,
  public.logins,
  public.login_roles,
  public.unit_leaders,
  public.services,
  public.attendance_lists,
  public.attendance_marks,
  public.headcounts,
  public.absence_suggestions,
  public.follow_ups,
  public.follow_up_notes,
  public.activities,
  public.roster_entries,
  public.events,
  public.event_audiences,
  public.notifications,
  public.push_subscriptions
TO service_role;

-- Members are never deleted (mark inactive instead).
GRANT SELECT, INSERT, UPDATE ON TABLE public.members TO service_role;

-- Audit log is append-only.
GRANT SELECT, INSERT ON TABLE public.audit_log TO service_role;
