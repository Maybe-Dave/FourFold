-- FourFold Stage 6: checked attendance workflows and non-Sunday headcounts.

ALTER TABLE public.attendance_lists
  ADD COLUMN revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  ADD COLUMN submitted_by uuid REFERENCES public.logins(id) ON DELETE RESTRICT,
  ADD COLUMN last_editor_change_at timestamptz;

REVOKE INSERT, UPDATE ON TABLE public.headcounts FROM authenticated;
DROP POLICY IF EXISTS authorized_insert_headcounts ON public.headcounts;
DROP POLICY IF EXISTS authorized_update_headcounts ON public.headcounts;

CREATE OR REPLACE FUNCTION private.assert_attendance_editor()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login()
     OR NOT (
       private.has_role('editor'::public.app_role)
       OR private.has_role('super_admin'::public.app_role)
     ) THEN
    RAISE EXCEPTION 'Active editor access is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.assert_attendance_writer()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login()
     OR NOT (
       private.has_role('attendance_taker'::public.app_role)
       OR private.has_role('editor'::public.app_role)
       OR private.has_role('super_admin'::public.app_role)
     ) THEN
    RAISE EXCEPTION 'Active attendance access is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.attendance_submission_decision(
  p_now timestamptz,
  p_service_date date,
  p_finished_at timestamptz,
  p_is_editor boolean,
  p_uploaded_late boolean,
  p_last_editor_change_at timestamptz
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_start timestamptz :=
    p_service_date::timestamp AT TIME ZONE 'Africa/Lagos';
  v_deadline timestamptz :=
    (p_service_date + 1)::timestamp AT TIME ZONE 'Africa/Lagos';
BEGIN
  IF p_now < v_start THEN
    RETURN 'not_started';
  END IF;

  IF p_now < v_deadline OR p_is_editor THEN
    RETURN 'allowed';
  END IF;

  IF p_finished_at >= v_start
     AND p_finished_at < v_deadline
     AND NOT p_uploaded_late
     AND p_last_editor_change_at IS NULL THEN
    RETURN 'allowed_late';
  END IF;

  RETURN 'deadline_passed';
END;
$$;

CREATE OR REPLACE FUNCTION private.registration_belongs_to_sunday(
  p_registration_branch_id uuid,
  p_registration_service_id uuid,
  p_registration_first_visit_on date,
  p_registration_created_at timestamptz,
  p_service_branch_id uuid,
  p_service_id uuid,
  p_service_date date
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT p_registration_branch_id = p_service_branch_id
     AND (
       p_registration_service_id = p_service_id
       OR p_registration_first_visit_on = p_service_date
       OR (p_registration_created_at AT TIME ZONE 'Africa/Lagos')::date = p_service_date
     );
$$;

CREATE OR REPLACE FUNCTION private.attendance_copy_is_older(
  p_copy_finished_at timestamptz,
  p_latest_finished_at timestamptz
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_latest_finished_at IS NOT NULL
     AND p_copy_finished_at < p_latest_finished_at;
$$;

CREATE OR REPLACE FUNCTION private.promote_first_timers(
  p_branch_id uuid,
  p_service_group public.service_group
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_streak_required integer;
  v_member record;
  v_service record;
  v_streak integer;
  v_became_member_on date;
BEGIN
  SELECT s.first_timer_streak
    INTO v_streak_required
    FROM public.settings AS s
   WHERE s.branch_id = p_branch_id;

  IF v_streak_required IS NULL THEN
    RETURN;
  END IF;

  FOR v_member IN
    SELECT m.id
      FROM public.members AS m
      JOIN public.units AS u ON u.id = m.unit_id
     WHERE m.branch_id = p_branch_id
       AND m.status = 'first_timer'
       AND u.service_group = p_service_group
     ORDER BY m.id
  LOOP
    v_streak := 0;
    v_became_member_on := NULL;

    FOR v_service IN
      SELECT s.service_date,
             al.status::text AS list_status,
             COALESCE(am.present, false) AS present
        FROM public.services AS s
        LEFT JOIN public.attendance_lists AS al
          ON al.service_id = s.id
         AND al.service_group = p_service_group
        LEFT JOIN public.attendance_marks AS am
          ON am.list_id = al.id
         AND am.member_id = v_member.id
       WHERE s.branch_id = p_branch_id
         AND s.kind = 'sunday'
       ORDER BY s.service_date, s.id
    LOOP
      IF v_service.list_status IS DISTINCT FROM 'approved' THEN
        v_streak := 0;
      ELSIF v_service.present THEN
        v_streak := v_streak + 1;
        IF v_streak >= v_streak_required THEN
          v_became_member_on := v_service.service_date;
          EXIT;
        END IF;
      ELSE
        v_streak := 0;
      END IF;
    END LOOP;

    IF v_became_member_on IS NOT NULL THEN
      UPDATE public.members
         SET status = 'member',
             became_member_on = v_became_member_on
       WHERE id = v_member.id
         AND status = 'first_timer';
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION private.validate_service_date_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.service_date IS DISTINCT FROM OLD.service_date
     AND (
       EXISTS (
         SELECT 1
           FROM public.attendance_lists AS al
          WHERE al.service_id = OLD.id
       )
       OR EXISTS (
         SELECT 1
           FROM public.headcounts AS h
          WHERE h.service_id = OLD.id
       )
     ) THEN
    RAISE EXCEPTION 'Cannot change a service date after attendance is recorded'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.assert_attendance_editor() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.assert_attendance_writer() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.attendance_submission_decision(timestamptz, date, timestamptz, boolean, boolean, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.registration_belongs_to_sunday(uuid, uuid, date, timestamptz, uuid, uuid, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.attendance_copy_is_older(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.promote_first_timers(uuid, public.service_group) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.validate_service_date_change() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_services_validate_date_change
  BEFORE UPDATE OF service_date ON public.services
  FOR EACH ROW
  EXECUTE FUNCTION private.validate_service_date_change();

CREATE OR REPLACE FUNCTION public.admin_prepare_sunday(p_service_date date)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_service_id uuid;
BEGIN
  PERFORM private.assert_attendance_editor();

  IF p_service_date IS NULL OR EXTRACT(ISODOW FROM p_service_date) <> 7 THEN
    RAISE EXCEPTION 'Choose a Sunday date'
      USING ERRCODE = '22023';
  END IF;

  SELECT b.id
    INTO v_branch_id
    FROM public.branches AS b
   WHERE b.name = 'Main Branch'
     AND b.active
   ORDER BY b.id
   LIMIT 1;
  IF v_branch_id IS NULL THEN
    RAISE EXCEPTION 'The active branch is unavailable'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  INSERT INTO public.services (branch_id, kind, service_date, name)
  VALUES (
    v_branch_id,
    'sunday',
    p_service_date,
    'Sunday Service (' || p_service_date::text || ')'
  )
  ON CONFLICT (branch_id, service_date) WHERE kind = 'sunday'
  DO NOTHING
  RETURNING id INTO v_service_id;

  IF v_service_id IS NULL THEN
    SELECT s.id
      INTO v_service_id
      FROM public.services AS s
     WHERE s.branch_id = v_branch_id
       AND s.kind = 'sunday'
       AND s.service_date = p_service_date;
  END IF;

  INSERT INTO public.attendance_lists (service_id, service_group)
  VALUES
    (v_service_id, 'adults'),
    (v_service_id, 'teens'),
    (v_service_id, 'children')
  ON CONFLICT (service_id, service_group) DO NOTHING;

  RETURN v_service_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_assign_attendance_taker(
  p_list_id uuid,
  p_taker_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status public.attendance_list_status;
BEGIN
  PERFORM private.assert_attendance_editor();
  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));

  IF NOT EXISTS (
    SELECT 1
      FROM public.logins AS l
      JOIN public.login_roles AS lr ON lr.login_id = l.id
     WHERE l.id = p_taker_id
       AND l.active
       AND lr.role = 'attendance_taker'
  ) THEN
    RAISE EXCEPTION 'Choose an active attendance taker'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT al.status
    INTO v_status
    FROM public.attendance_lists AS al
   WHERE al.id = p_list_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance list not found'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_status IN ('submitted', 'approved') THEN
    RAISE EXCEPTION 'A submitted list cannot be reassigned'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.attendance_lists
     SET taker_id = p_taker_id,
         assigned_at = clock_timestamp(),
         confirmed_at = NULL,
         status = 'open'
   WHERE id = p_list_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_confirm_list(p_list_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_list public.attendance_lists%ROWTYPE;
BEGIN
  IF NOT private.is_active_login()
     OR NOT private.has_role('attendance_taker'::public.app_role) THEN
    RAISE EXCEPTION 'Active attendance taker access is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));
  SELECT al.*
    INTO v_list
    FROM public.attendance_lists AS al
   WHERE al.id = p_list_id
   FOR UPDATE;
  IF NOT FOUND OR v_list.taker_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'This attendance list is not assigned to you'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_list.status NOT IN ('open', 'confirmed') THEN
    RAISE EXCEPTION 'Only an open list can be confirmed'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.attendance_lists
     SET status = 'confirmed',
         confirmed_at = clock_timestamp()
   WHERE id = p_list_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_dashboard_lists()
RETURNS TABLE (
  list_id uuid,
  service_id uuid,
  service_date date,
  service_group public.service_group,
  list_status public.attendance_list_status,
  taker_id uuid,
  taker_name text,
  assigned_at timestamptz,
  submitted_at timestamptz,
  received_at timestamptz,
  uploaded_late boolean,
  revision bigint,
  pending_registrations bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF private.has_role('editor'::public.app_role)
     OR private.has_role('super_admin'::public.app_role) THEN
    RETURN QUERY
    SELECT al.id,
           al.service_id,
           s.service_date,
           al.service_group,
           al.status,
           al.taker_id,
           l.full_name,
           al.assigned_at,
           al.submitted_at,
           al.received_at,
           al.uploaded_late,
           al.revision,
           (SELECT count(*)::bigint
              FROM public.registrations AS r
             WHERE r.service_group = al.service_group
               AND r.status = 'pending'
               AND private.registration_belongs_to_sunday(
                 r.branch_id,
                 r.service_id,
                 r.first_visit_on,
                 r.created_at,
                 s.branch_id,
                 s.id,
                 s.service_date
               )
           )
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
      LEFT JOIN public.logins AS l ON l.id = al.taker_id
     WHERE s.kind = 'sunday'
     ORDER BY (al.status = 'submitted') DESC,
              s.service_date DESC,
              al.service_group;
  ELSE
    RETURN QUERY
    SELECT al.id,
           al.service_id,
           s.service_date,
           al.service_group,
           al.status,
           al.taker_id,
           l.full_name,
           al.assigned_at,
           al.submitted_at,
           al.received_at,
           al.uploaded_late,
           al.revision,
           (SELECT count(*)::bigint
              FROM public.registrations AS r
             WHERE r.service_group = al.service_group
               AND r.status = 'pending'
               AND private.registration_belongs_to_sunday(
                 r.branch_id,
                 r.service_id,
                 r.first_visit_on,
                 r.created_at,
                 s.branch_id,
                 s.id,
                 s.service_date
               )
           )
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
      LEFT JOIN public.logins AS l ON l.id = al.taker_id
     WHERE s.kind = 'sunday'
       AND al.taker_id = auth.uid()
       AND private.has_role('attendance_taker'::public.app_role)
     ORDER BY (al.status = 'submitted') DESC,
              s.service_date DESC,
              al.service_group;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_active_takers()
RETURNS TABLE (login_id uuid, full_name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.assert_attendance_editor();

  RETURN QUERY
  SELECT l.id, l.full_name
    FROM public.logins AS l
    JOIN public.login_roles AS lr ON lr.login_id = l.id
   WHERE l.active
     AND lr.role = 'attendance_taker'
   ORDER BY lower(l.full_name), l.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_list_summary(p_list_id uuid)
RETURNS TABLE (
  list_id uuid,
  service_id uuid,
  service_date date,
  service_group public.service_group,
  list_status public.attendance_list_status,
  taker_id uuid,
  taker_name text,
  submitted_at timestamptz,
  received_at timestamptz,
  uploaded_late boolean,
  revision bigint,
  pending_registrations bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status public.attendance_list_status;
  v_taker_id uuid;
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT al.status, al.taker_id
    INTO v_status, v_taker_id
    FROM public.attendance_lists AS al
   WHERE al.id = p_list_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance list not found'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF v_status <> 'approved'
     AND (
       v_taker_id IS DISTINCT FROM auth.uid()
       OR NOT private.has_role('attendance_taker'::public.app_role)
     )
     AND NOT private.has_role('editor'::public.app_role)
     AND NOT private.has_role('super_admin'::public.app_role) THEN
    RAISE EXCEPTION 'This attendance list is not available to you'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT al.id,
         al.service_id,
         s.service_date,
         al.service_group,
         al.status,
         al.taker_id,
         l.full_name,
         al.submitted_at,
         al.received_at,
         al.uploaded_late,
         al.revision,
         (SELECT count(*)::bigint
            FROM public.registrations AS r
           WHERE r.service_group = al.service_group
             AND r.status = 'pending'
             AND private.registration_belongs_to_sunday(
               r.branch_id,
               r.service_id,
               r.first_visit_on,
               r.created_at,
               s.branch_id,
               s.id,
               s.service_date
             )
         )
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
    LEFT JOIN public.logins AS l ON l.id = al.taker_id
   WHERE al.id = p_list_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_list_people(p_list_id uuid)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  unit_id uuid,
  unit_name text,
  member_status public.member_status,
  present boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_taker_id uuid;
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT al.taker_id
    INTO v_taker_id
    FROM public.attendance_lists AS al
   WHERE al.id = p_list_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance list not found'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF (
       v_taker_id IS DISTINCT FROM auth.uid()
       OR NOT private.has_role('attendance_taker'::public.app_role)
     )
     AND NOT private.has_role('editor'::public.app_role)
     AND NOT private.has_role('super_admin'::public.app_role) THEN
    RAISE EXCEPTION 'This attendance list is not assigned to you'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH target AS (
    SELECT al.id, al.service_id, al.service_group, s.service_date, s.branch_id
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE al.id = p_list_id
  ),
  confirmed_registrations AS (
    SELECT DISTINCT COALESCE(r.created_member_id, r.possible_match_member_id) AS member_id
      FROM target AS t
      CROSS JOIN public.registrations AS r
     WHERE r.status = 'confirmed'
       AND COALESCE(r.created_member_id, r.possible_match_member_id) IS NOT NULL
       AND private.registration_belongs_to_sunday(
         r.branch_id,
         r.service_id,
         r.first_visit_on,
         r.created_at,
         t.branch_id,
         t.service_id,
         t.service_date
       )
  ),
  recent_lists AS (
    SELECT al.id, s.service_date
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
      JOIN target AS t ON t.service_group = al.service_group
     WHERE s.branch_id = (SELECT branch_id FROM target)
       AND s.kind = 'sunday'
       AND s.service_date < (SELECT service_date FROM target)
       AND al.status = 'approved'
     ORDER BY s.service_date DESC, al.id
     LIMIT 12
  ),
  recent_attendance AS (
    SELECT am.member_id,
           count(*) FILTER (WHERE am.present)::integer AS present_count
      FROM recent_lists AS rl
      JOIN public.attendance_marks AS am ON am.list_id = rl.id
     GROUP BY am.member_id
  ),
  last_attendance AS (
    SELECT am.member_id,
           max(s.service_date) FILTER (WHERE am.present) AS most_recent_present
      FROM public.attendance_marks AS am
      JOIN public.attendance_lists AS al ON al.id = am.list_id
      JOIN public.services AS s ON s.id = al.service_id
      JOIN target AS t ON t.service_group = al.service_group
     WHERE s.branch_id = (SELECT branch_id FROM target)
       AND s.kind = 'sunday'
       AND s.service_date < (SELECT service_date FROM target)
       AND al.status = 'approved'
     GROUP BY am.member_id
  )
  SELECT m.id,
         m.full_name,
         COALESCE(am.unit_id, m.unit_id),
         recorded_unit.name,
         m.status,
         COALESCE(am.present, cr.member_id IS NOT NULL)
    FROM target AS t
    JOIN public.members AS m ON m.branch_id = t.branch_id
    JOIN public.units AS current_unit ON current_unit.id = m.unit_id
    LEFT JOIN public.attendance_marks AS am
      ON am.list_id = t.id
     AND am.member_id = m.id
    JOIN public.units AS recorded_unit
      ON recorded_unit.id = COALESCE(am.unit_id, m.unit_id)
    LEFT JOIN recent_attendance AS ra ON ra.member_id = m.id
    LEFT JOIN last_attendance AS la ON la.member_id = m.id
    LEFT JOIN confirmed_registrations AS cr ON cr.member_id = m.id
   WHERE (
     (
       current_unit.service_group = t.service_group
       AND (m.first_visit_on IS NULL OR m.first_visit_on <= t.service_date)
       AND (m.status <> 'inactive' OR am.id IS NOT NULL)
     )
     OR am.id IS NOT NULL
   )
   ORDER BY COALESCE(ra.present_count, 0) DESC,
            la.most_recent_present DESC NULLS LAST,
            lower(m.full_name),
            m.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_approved_list_people(p_list_id uuid)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  unit_id uuid,
  unit_name text,
  member_status public.member_status,
  present boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.attendance_lists AS al
     WHERE al.id = p_list_id
       AND al.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Only an approved attendance list can be viewed'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH target AS (
    SELECT al.id, al.service_group, s.service_date, s.branch_id
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE al.id = p_list_id
  ),
  recent_lists AS (
    SELECT al.id, s.service_date
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
      JOIN target AS t ON t.service_group = al.service_group
     WHERE s.branch_id = (SELECT branch_id FROM target)
       AND s.kind = 'sunday'
       AND s.service_date < (SELECT service_date FROM target)
       AND al.status = 'approved'
     ORDER BY s.service_date DESC, al.id
     LIMIT 12
  ),
  recent_attendance AS (
    SELECT am.member_id,
           count(*) FILTER (WHERE am.present)::integer AS present_count
      FROM recent_lists AS rl
      JOIN public.attendance_marks AS am ON am.list_id = rl.id
     GROUP BY am.member_id
  ),
  last_attendance AS (
    SELECT am.member_id,
           max(s.service_date) FILTER (WHERE am.present) AS most_recent_present
      FROM public.attendance_marks AS am
      JOIN public.attendance_lists AS al ON al.id = am.list_id
      JOIN public.services AS s ON s.id = al.service_id
      JOIN target AS t ON t.service_group = al.service_group
     WHERE s.branch_id = (SELECT branch_id FROM target)
       AND s.kind = 'sunday'
       AND s.service_date < (SELECT service_date FROM target)
       AND al.status = 'approved'
     GROUP BY am.member_id
  )
  SELECT m.id,
         m.full_name,
         am.unit_id,
         u.name,
         m.status,
         am.present
    FROM target AS t
    JOIN public.attendance_marks AS am ON am.list_id = t.id
    JOIN public.members AS m ON m.id = am.member_id
    JOIN public.units AS u ON u.id = am.unit_id
    LEFT JOIN recent_attendance AS ra ON ra.member_id = m.id
    LEFT JOIN last_attendance AS la ON la.member_id = m.id
   ORDER BY COALESCE(ra.present_count, 0) DESC,
            la.most_recent_present DESC NULLS LAST,
            lower(m.full_name),
            m.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_submit_list(
  p_list_id uuid,
  p_submission_id uuid,
  p_member_ids uuid[],
  p_finished_at timestamptz,
  p_expected_revision bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_list public.attendance_lists%ROWTYPE;
  v_service public.services%ROWTYPE;
  v_member record;
  v_existing_mark_id uuid;
  v_ticked_ids uuid[];
  v_forced_present_ids uuid[];
  v_skipped_people jsonb;
  v_future_visit_skipped_ids uuid[];
  v_now timestamptz := clock_timestamp();
  v_finished_at timestamptz;
  v_decision text;
  v_is_editor boolean;
  v_should_be_present boolean;
BEGIN
  PERFORM private.assert_attendance_writer();

  IF p_submission_id IS NULL
     OR p_finished_at IS NULL
     OR COALESCE(cardinality(p_member_ids), 0) > 1000 THEN
    RAISE EXCEPTION 'Attendance submission is invalid'
      USING ERRCODE = '22023';
  END IF;

  v_is_editor :=
    private.has_role('editor'::public.app_role)
    OR private.has_role('super_admin'::public.app_role);
  v_ticked_ids := ARRAY(
    SELECT DISTINCT ids.member_id
      FROM unnest(COALESCE(p_member_ids, ARRAY[]::uuid[])) AS ids(member_id)
     ORDER BY ids.member_id
  );

  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));
  SELECT al.*
    INTO v_list
    FROM public.attendance_lists AS al
   WHERE al.id = p_list_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance list not found'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT v_is_editor
     AND v_list.taker_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'This attendance list is not assigned to you'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_list.last_submission_id = p_submission_id::text THEN
    RETURN jsonb_build_object(
      'code', 'already_saved',
      'revision', v_list.revision,
      'skipped_people', '[]'::jsonb,
      'present_ids', COALESCE((
        SELECT jsonb_agg(am.member_id ORDER BY am.member_id)
          FROM public.attendance_marks AS am
         WHERE am.list_id = v_list.id
           AND am.present
      ), '[]'::jsonb),
      'uploaded_late', v_list.uploaded_late
    );
  END IF;

  IF v_list.status = 'approved' THEN
    RETURN jsonb_build_object('code', 'already_approved');
  END IF;

  IF v_is_editor AND (
    p_expected_revision IS NULL
    OR p_expected_revision <> v_list.revision
  ) THEN
    RETURN jsonb_build_object(
      'code', 'changed_since_loaded',
      'revision', v_list.revision
    );
  END IF;

  IF EXISTS (
    SELECT 1
      FROM unnest(v_ticked_ids) AS input(member_id)
      LEFT JOIN public.members AS m ON m.id = input.member_id
     WHERE m.id IS NULL
  ) THEN
    RAISE EXCEPTION 'An attendance member ID does not exist'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.*
    INTO v_service
    FROM public.services AS s
   WHERE s.id = v_list.service_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sunday service not found'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM unnest(v_ticked_ids) AS input(member_id)
      JOIN public.members AS m ON m.id = input.member_id
     WHERE m.branch_id <> v_service.branch_id
  ) THEN
    RAISE EXCEPTION 'An attendance member ID is outside this branch'
      USING ERRCODE = '22023';
  END IF;

  v_finished_at := CASE
    WHEN v_is_editor THEN v_now
    ELSE LEAST(p_finished_at, v_now)
  END;

  IF NOT v_is_editor AND private.attendance_copy_is_older(
    v_finished_at,
    v_list.submitted_at
  ) THEN
    RETURN jsonb_build_object(
      'code', 'newer_copy_exists',
      'revision', v_list.revision
    );
  END IF;

  v_decision := private.attendance_submission_decision(
    v_now,
    v_service.service_date,
    v_finished_at,
    v_is_editor,
    v_list.uploaded_late,
    v_list.last_editor_change_at
  );
  IF v_decision = 'deadline_passed' THEN
    RETURN jsonb_build_object('code', 'deadline_passed');
  END IF;
  IF v_decision = 'not_started' THEN
    RETURN jsonb_build_object('code', 'not_started');
  END IF;

  SELECT COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'id', m.id,
               'name', m.full_name,
               'reason', CASE
                 WHEN m.first_visit_on > v_service.service_date THEN 'first_visit_later'
                 ELSE 'moved_group'
               END
             )
             ORDER BY m.id
           ),
           '[]'::jsonb
         ),
         COALESCE(
           array_agg(m.id ORDER BY m.id) FILTER (
             WHERE m.first_visit_on > v_service.service_date
               AND am.id IS NULL
           ),
           ARRAY[]::uuid[]
         )
    INTO v_skipped_people, v_future_visit_skipped_ids
    FROM unnest(v_ticked_ids) AS input(member_id)
    JOIN public.members AS m ON m.id = input.member_id
    JOIN public.units AS u ON u.id = m.unit_id
    LEFT JOIN public.attendance_marks AS am
      ON am.list_id = v_list.id
     AND am.member_id = m.id
   WHERE am.id IS NULL
     AND (
       m.first_visit_on > v_service.service_date
       OR u.service_group <> v_list.service_group
     );

  IF NOT v_is_editor THEN
    SELECT COALESCE(array_agg(DISTINCT confirmed.member_id), ARRAY[]::uuid[])
      INTO v_forced_present_ids
      FROM (
        SELECT COALESCE(r.created_member_id, r.possible_match_member_id) AS member_id
          FROM public.registrations AS r
         WHERE r.status = 'confirmed'
            AND private.registration_belongs_to_sunday(
              r.branch_id,
              r.service_id,
              r.first_visit_on,
              r.created_at,
              v_service.branch_id,
              v_service.id,
              v_service.service_date
           )
      ) AS confirmed
      JOIN public.members AS m ON m.id = confirmed.member_id
      JOIN public.units AS u ON u.id = m.unit_id
     WHERE m.branch_id = v_service.branch_id;
  ELSE
    v_forced_present_ids := ARRAY[]::uuid[];
  END IF;

  FOR v_member IN
    SELECT m.id,
           m.unit_id,
           u.service_group,
           m.first_visit_on,
           m.status,
           am.id AS mark_id
      FROM public.members AS m
      JOIN public.units AS u ON u.id = m.unit_id
      LEFT JOIN public.attendance_marks AS am
        ON am.list_id = v_list.id
       AND am.member_id = m.id
     WHERE m.branch_id = v_service.branch_id
       AND (
         (
           u.service_group = v_list.service_group
           AND (m.first_visit_on IS NULL OR m.first_visit_on <= v_service.service_date)
           AND (
             m.status <> 'inactive'
             OR am.id IS NOT NULL
             OR m.id = ANY(v_ticked_ids)
             OR m.id = ANY(v_forced_present_ids)
           )
         )
         OR am.id IS NOT NULL
       )
     ORDER BY m.id
  LOOP
    IF v_member.id = ANY(v_future_visit_skipped_ids) THEN
      CONTINUE;
    END IF;

    IF v_member.service_group <> v_list.service_group
       AND v_member.id = ANY(v_ticked_ids)
       AND v_member.mark_id IS NULL THEN
      CONTINUE;
    END IF;

    v_should_be_present :=
      v_member.id = ANY(v_ticked_ids)
      OR v_member.id = ANY(v_forced_present_ids);

    IF v_member.mark_id IS NULL THEN
      INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
      VALUES (v_list.id, v_member.id, v_should_be_present, v_member.unit_id);
    ELSE
      UPDATE public.attendance_marks
         SET present = v_should_be_present
       WHERE id = v_member.mark_id;
    END IF;
  END LOOP;

  UPDATE public.attendance_lists
     SET status = 'submitted',
         submitted_at = v_finished_at,
         received_at = v_now,
         submitted_by = auth.uid(),
         last_submission_id = p_submission_id::text,
         uploaded_late = uploaded_late OR v_decision = 'allowed_late',
         revision = revision + 1,
         last_editor_change_at = CASE
           WHEN v_is_editor THEN v_now
           ELSE last_editor_change_at
         END
   WHERE id = v_list.id
  RETURNING revision INTO v_list.revision;

  RETURN jsonb_build_object(
    'code', 'saved',
    'revision', v_list.revision,
    'skipped_people', v_skipped_people,
    'present_ids', COALESCE((
      SELECT jsonb_agg(am.member_id ORDER BY am.member_id)
        FROM public.attendance_marks AS am
       WHERE am.list_id = v_list.id
         AND am.present
    ), '[]'::jsonb),
    'uploaded_late', v_decision = 'allowed_late'
  );
END;
$$;

-- Lock order: the shared promotion lock (when needed), registration row,
-- per-list advisory locks in ascending list ID, attendance-list rows, then marks.
CREATE OR REPLACE FUNCTION private.apply_registration_attendance(
  p_registration_id uuid,
  p_member_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_registration public.registrations%ROWTYPE;
  v_member public.members%ROWTYPE;
  v_group public.service_group;
  v_list record;
  v_lock_id uuid;
  v_mark_id uuid;
BEGIN
  SELECT r.*
    INTO v_registration
    FROM public.registrations AS r
   WHERE r.id = p_registration_id;
  IF NOT FOUND OR v_registration.status <> 'confirmed' THEN
    RETURN;
  END IF;

  SELECT m.*
    INTO v_member
    FROM public.members AS m
   WHERE m.id = p_member_id
     AND m.branch_id = v_registration.branch_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT u.service_group
    INTO v_group
    FROM public.units AS u
   WHERE u.id = v_member.unit_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  FOR v_lock_id IN
    SELECT DISTINCT al.id
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE s.branch_id = v_registration.branch_id
       AND s.kind = 'sunday'
       AND al.service_group = v_group
       AND private.registration_belongs_to_sunday(
         v_registration.branch_id,
         v_registration.service_id,
         v_registration.first_visit_on,
         v_registration.created_at,
         s.branch_id,
         s.id,
         s.service_date
       )
     ORDER BY al.id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(v_lock_id::text));
  END LOOP;

  FOR v_list IN
    SELECT al.id, al.status, s.service_date
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE s.branch_id = v_registration.branch_id
       AND s.kind = 'sunday'
       AND al.service_group = v_group
       AND private.registration_belongs_to_sunday(
         v_registration.branch_id,
         v_registration.service_id,
         v_registration.first_visit_on,
         v_registration.created_at,
         s.branch_id,
         s.id,
         s.service_date
       )
     ORDER BY al.id
     FOR UPDATE OF al
  LOOP
    UPDATE public.attendance_lists
       SET revision = revision + 1
     WHERE id = v_list.id;

    IF v_list.status IN ('submitted', 'approved') THEN
      SELECT am.id
        INTO v_mark_id
        FROM public.attendance_marks AS am
       WHERE am.list_id = v_list.id
         AND am.member_id = p_member_id;

      IF FOUND THEN
        UPDATE public.attendance_marks
           SET present = true
         WHERE id = v_mark_id;
      ELSE
        INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
        VALUES (v_list.id, p_member_id, true, v_member.unit_id);
      END IF;

      IF v_list.status = 'approved' THEN
        PERFORM private.promote_first_timers(
          v_registration.branch_id,
          v_group
        );
      END IF;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_attendance_list(
  p_list_id uuid,
  p_expected_revision bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_list public.attendance_lists%ROWTYPE;
  v_pending bigint;
  v_branch_id uuid;
  v_service_date date;
BEGIN
  PERFORM private.assert_attendance_editor();
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);
  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));

  SELECT al.*
    INTO v_list
    FROM public.attendance_lists AS al
   WHERE al.id = p_list_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance list not found'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF p_expected_revision IS NULL
     OR p_expected_revision <> v_list.revision THEN
    RAISE EXCEPTION 'Attendance list changed since it was loaded'
      USING ERRCODE = 'FF409';
  END IF;
  IF v_list.status <> 'submitted' THEN
    RAISE EXCEPTION 'Only a submitted attendance list can be approved'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT s.branch_id, s.service_date
    INTO v_branch_id, v_service_date
    FROM public.services AS s
   WHERE s.id = v_list.service_id;
  SELECT count(*)::bigint
    INTO v_pending
    FROM public.registrations AS r
   WHERE r.service_group = v_list.service_group
     AND r.status = 'pending'
     AND private.registration_belongs_to_sunday(
       r.branch_id,
       r.service_id,
       r.first_visit_on,
       r.created_at,
       v_branch_id,
       v_list.service_id,
       v_service_date
     );

  UPDATE public.attendance_lists
     SET status = 'approved',
         approved_by = auth.uid(),
         approved_at = clock_timestamp(),
         last_editor_change_at = clock_timestamp()
   WHERE id = p_list_id;

  PERFORM private.promote_first_timers(v_branch_id, v_list.service_group);
  RETURN v_pending;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reopen_attendance_list(p_list_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status public.attendance_list_status;
BEGIN
  PERFORM private.assert_attendance_editor();
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);
  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));

  SELECT al.status
    INTO v_status
    FROM public.attendance_lists AS al
   WHERE al.id = p_list_id
   FOR UPDATE;
  IF NOT FOUND OR v_status <> 'approved' THEN
    RAISE EXCEPTION 'Only an approved attendance list can be reopened'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.attendance_lists
     SET status = 'submitted',
         approved_by = NULL,
         approved_at = NULL,
         last_editor_change_at = clock_timestamp()
   WHERE id = p_list_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_save_headcounts(
  p_service_id uuid,
  p_adults integer,
  p_teens integer,
  p_children integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_service public.services%ROWTYPE;
  v_now timestamptz := clock_timestamp();
BEGIN
  PERFORM private.assert_attendance_writer();

  IF p_adults IS NULL OR p_adults < 0
     OR p_teens IS NULL OR p_teens < 0
     OR p_children IS NULL OR p_children < 0 THEN
    RAISE EXCEPTION 'Headcounts must be zero or greater'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT s.*
    INTO v_service
    FROM public.services AS s
   WHERE s.id = p_service_id
   FOR UPDATE;
  IF NOT FOUND OR v_service.kind = 'sunday' THEN
    RAISE EXCEPTION 'Choose a non-Sunday service'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (
    (v_service.service_date + COALESCE(v_service.start_time, time '00:00'))
      AT TIME ZONE 'Africa/Lagos'
  ) > v_now THEN
    RAISE EXCEPTION 'Headcounts cannot be entered before the service'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.headcounts (service_id, service_group, count, entered_by)
  VALUES
    (p_service_id, 'adults', p_adults, auth.uid()),
    (p_service_id, 'teens', p_teens, auth.uid()),
    (p_service_id, 'children', p_children, auth.uid())
  ON CONFLICT (service_id, service_group)
  DO UPDATE SET count = EXCLUDED.count,
                entered_by = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_other_service_headcounts()
RETURNS TABLE (
  service_id uuid,
  service_date date,
  service_kind public.service_kind,
  service_name text,
  adults integer,
  teens integer,
  children integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT s.id,
         s.service_date,
         s.kind,
         s.name,
         max(h.count) FILTER (WHERE h.service_group = 'adults'),
         max(h.count) FILTER (WHERE h.service_group = 'teens'),
         max(h.count) FILTER (WHERE h.service_group = 'children')
    FROM public.services AS s
    LEFT JOIN public.headcounts AS h ON h.service_id = s.id
   WHERE s.kind <> 'sunday'
   GROUP BY s.id
   ORDER BY s.service_date DESC, s.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.attendance_approved_sunday_totals()
RETURNS TABLE (
  service_date date,
  service_group public.service_group,
  unit_id uuid,
  unit_name text,
  present_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT totals.service_date,
         totals.service_group,
         totals.unit_id,
         totals.unit_name,
         totals.present_count
    FROM (
      SELECT s.service_date,
             al.service_group,
             NULL::uuid AS unit_id,
             NULL::text AS unit_name,
             count(*) FILTER (WHERE am.present)::bigint AS present_count
        FROM public.attendance_lists AS al
        JOIN public.services AS s ON s.id = al.service_id
        LEFT JOIN public.attendance_marks AS am ON am.list_id = al.id
       WHERE s.kind = 'sunday'
         AND al.status = 'approved'
       GROUP BY s.service_date, al.service_group

      UNION ALL

      SELECT s.service_date,
             al.service_group,
             am.unit_id,
             u.name,
             count(*) FILTER (WHERE am.present)::bigint AS present_count
        FROM public.attendance_lists AS al
        JOIN public.services AS s ON s.id = al.service_id
        JOIN public.attendance_marks AS am ON am.list_id = al.id
        JOIN public.units AS u ON u.id = am.unit_id
       WHERE s.kind = 'sunday'
         AND al.status = 'approved'
       GROUP BY s.service_date, al.service_group, am.unit_id, u.name
    ) AS totals
   ORDER BY totals.service_date DESC,
            totals.service_group,
            totals.unit_id NULLS FIRST,
            totals.unit_name;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_confirm_registration_new(
  p_registration_id uuid,
  p_full_name text,
  p_phone text,
  p_phone_owner public.phone_owner_type,
  p_gender public.gender_type,
  p_birthday date,
  p_address text,
  p_email text,
  p_unit_id uuid,
  p_first_visit_on date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_registration public.registrations%ROWTYPE;
  v_member_id uuid;
  v_unit_name text;
  v_required_gender public.gender_type;
  v_unit_group public.service_group;
  v_today date := (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  PERFORM private.assert_active_editor();
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);

  SELECT r.*
    INTO v_registration
    FROM public.registrations AS r
   WHERE r.id = p_registration_id
   FOR UPDATE;

  IF NOT FOUND OR v_registration.status <> 'pending' THEN
    RAISE EXCEPTION 'Registration is no longer pending'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF btrim(COALESCE(p_full_name, '')) = ''
     OR length(p_full_name) > 160
     OR p_phone !~ '^\+[1-9][0-9]{6,14}$'
     OR length(COALESCE(p_address, '')) > 500
     OR length(COALESCE(p_email, '')) > 254 THEN
    RAISE EXCEPTION 'Member details are invalid'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_birthday > v_today OR p_first_visit_on > v_today THEN
    RAISE EXCEPTION 'Dates cannot be in the future'
      USING ERRCODE = '22008';
  END IF;

  SELECT u.name, u.service_group, u.required_gender
    INTO v_unit_name, v_unit_group, v_required_gender
    FROM public.units AS u
   WHERE u.id = p_unit_id
     AND u.branch_id = v_registration.branch_id;

  IF NOT FOUND
     OR v_unit_group <> v_registration.service_group
     OR (
       v_registration.service_group = 'adults'
       AND v_unit_name NOT IN ('Youth', 'Men', 'Women')
     )
     OR (
       v_registration.service_group = 'teens'
       AND v_unit_name <> 'Teenagers'
     )
     OR (
       v_registration.service_group = 'children'
       AND v_unit_name <> 'Children'
     )
     OR (
       v_required_gender IS NOT NULL
       AND v_required_gender <> p_gender
     ) THEN
    RAISE EXCEPTION 'The selected unit does not fit this member'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.members (
    branch_id,
    full_name,
    phone,
    phone_owner,
    gender,
    birthday,
    address,
    email,
    unit_id,
    status,
    first_visit_on
  )
  VALUES (
    v_registration.branch_id,
    btrim(p_full_name),
    p_phone,
    p_phone_owner,
    p_gender,
    p_birthday,
    NULLIF(btrim(COALESCE(p_address, '')), ''),
    NULLIF(btrim(COALESCE(p_email, '')), ''),
    p_unit_id,
    'first_timer',
    p_first_visit_on
  )
  RETURNING id INTO v_member_id;

  UPDATE public.registrations
     SET full_name = btrim(p_full_name),
         phone = p_phone,
         phone_owner = p_phone_owner,
         gender = p_gender,
         birthday = p_birthday,
         address = NULLIF(btrim(COALESCE(p_address, '')), ''),
         email = NULLIF(btrim(COALESCE(p_email, '')), ''),
         unit_id = p_unit_id,
         first_visit_on = p_first_visit_on,
         possible_match_member_id = NULL,
         created_member_id = v_member_id,
         status = 'confirmed',
         reviewed_by = auth.uid(),
         reviewed_at = now()
   WHERE id = p_registration_id;

  PERFORM private.apply_registration_attendance(p_registration_id, v_member_id);
  RETURN v_member_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_confirm_registration_existing(
  p_registration_id uuid,
  p_member_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_registration public.registrations%ROWTYPE;
BEGIN
  PERFORM private.assert_active_editor();
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);

  SELECT r.*
    INTO v_registration
    FROM public.registrations AS r
   WHERE r.id = p_registration_id
   FOR UPDATE;

  IF NOT FOUND OR v_registration.status <> 'pending' THEN
    RAISE EXCEPTION 'Registration is no longer pending'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.members AS m
     WHERE m.id = p_member_id
       AND m.branch_id = v_registration.branch_id
  ) THEN
    RAISE EXCEPTION 'The selected member does not exist in this branch'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  UPDATE public.registrations
     SET possible_match_member_id = p_member_id,
         created_member_id = NULL,
         status = 'confirmed',
         reviewed_by = auth.uid(),
         reviewed_at = now()
   WHERE id = p_registration_id;

  PERFORM private.apply_registration_attendance(p_registration_id, p_member_id);
END;
$$;

REVOKE ALL ON FUNCTION private.apply_registration_attendance(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_prepare_sunday(date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_assign_attendance_taker(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_confirm_list(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_dashboard_lists() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_active_takers() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_list_summary(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_list_people(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_approved_list_people(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_submit_list(uuid, uuid, uuid[], timestamptz, bigint) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_approve_attendance_list(uuid, bigint) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_reopen_attendance_list(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_save_headcounts(uuid, integer, integer, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_other_service_headcounts() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.attendance_approved_sunday_totals() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_confirm_registration_new(uuid, text, text, public.phone_owner_type, public.gender_type, date, text, text, uuid, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_confirm_registration_existing(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.admin_prepare_sunday(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_attendance_taker(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_confirm_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_dashboard_lists() TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_active_takers() TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_list_summary(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_list_people(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_approved_list_people(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_submit_list(uuid, uuid, uuid[], timestamptz, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_attendance_list(uuid, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reopen_attendance_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_save_headcounts(uuid, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_other_service_headcounts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_approved_sunday_totals() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_confirm_registration_new(uuid, text, text, public.phone_owner_type, public.gender_type, date, text, text, uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_confirm_registration_existing(uuid, uuid) TO authenticated;
