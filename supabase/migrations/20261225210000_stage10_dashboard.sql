-- Stage 10: dashboard figures
--
-- Read-only aggregates for the dashboard. Every function requires an active
-- login and is granted to authenticated only. Attendance counts come from the
-- approved Sunday lists (present marks); other-service headcounts and the
-- pending-approval list already have functions from Stage 6, reused by the page.
-- All dates are Africa/Lagos.

-- Headline numbers plus the last two Sundays, as one JSON object.
CREATE OR REPLACE FUNCTION public.dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_month_start date := date_trunc('month', v_today::timestamp)::date;
  v_result jsonb;
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  WITH sundays AS (
    SELECT s.id, s.service_date
      FROM public.services s
     WHERE s.kind = 'sunday'
       AND EXISTS (SELECT 1 FROM public.attendance_lists al
                    WHERE al.service_id = s.id AND al.status = 'approved')
     ORDER BY s.service_date DESC
     LIMIT 2
  ),
  present AS (
    SELECT al.service_id, al.service_group, count(*) FILTER (WHERE m.present) AS n
      FROM public.attendance_lists al
      JOIN public.attendance_marks m ON m.list_id = al.id
     WHERE al.status = 'approved'
     GROUP BY al.service_id, al.service_group
  ),
  sunday_rows AS (
    SELECT su.service_date,
           coalesce(max(p.n) FILTER (WHERE p.service_group = 'adults'), 0)::int   AS adults,
           coalesce(max(p.n) FILTER (WHERE p.service_group = 'teens'), 0)::int     AS teens,
           coalesce(max(p.n) FILTER (WHERE p.service_group = 'children'), 0)::int  AS children,
           coalesce(sum(p.n), 0)::int                                             AS total
      FROM sundays su
      LEFT JOIN present p ON p.service_id = su.id
     GROUP BY su.service_date
     ORDER BY su.service_date DESC
  )
  SELECT jsonb_build_object(
    'as_of', v_today,
    'total_members', (SELECT count(*) FROM public.members WHERE status = 'member'),
    'total_first_timers', (SELECT count(*) FROM public.members WHERE status = 'first_timer'),
    'first_timers_this_month', (SELECT count(*) FROM public.members
                                  WHERE status = 'first_timer' AND first_visit_on >= v_month_start),
    'became_members_this_month', (SELECT count(*) FROM public.members
                                    WHERE became_member_on >= v_month_start),
    'pending_approvals', (SELECT count(*) FROM public.attendance_lists WHERE status = 'submitted'),
    'sundays', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'service_date', service_date,
                    'adults', adults, 'teens', teens, 'children', children, 'total', total)), '[]'::jsonb)
                  FROM sunday_rows)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

-- The last N Sundays (ascending), present split by group.
CREATE OR REPLACE FUNCTION public.dashboard_sunday_trend(p_count integer DEFAULT 12)
RETURNS TABLE (
  service_date date,
  adults integer,
  teens integer,
  children integer,
  total integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH sundays AS (
    SELECT s.id, s.service_date
      FROM public.services s
     WHERE s.kind = 'sunday'
       AND EXISTS (SELECT 1 FROM public.attendance_lists al
                    WHERE al.service_id = s.id AND al.status = 'approved')
     ORDER BY s.service_date DESC
     LIMIT greatest(1, least(coalesce(p_count, 12), 52))
  ),
  present AS (
    SELECT al.service_id, al.service_group, count(*) FILTER (WHERE m.present) AS n
      FROM public.attendance_lists al
      JOIN public.attendance_marks m ON m.list_id = al.id
     WHERE al.status = 'approved'
     GROUP BY al.service_id, al.service_group
  )
  SELECT su.service_date,
         coalesce(max(p.n) FILTER (WHERE p.service_group = 'adults'), 0)::int,
         coalesce(max(p.n) FILTER (WHERE p.service_group = 'teens'), 0)::int,
         coalesce(max(p.n) FILTER (WHERE p.service_group = 'children'), 0)::int,
         coalesce(sum(p.n), 0)::int
    FROM sundays su
    LEFT JOIN present p ON p.service_id = su.id
   GROUP BY su.service_date
   ORDER BY su.service_date;
END;
$$;

-- Attendance on the most recent approved Sunday, by unit: present count, the
-- unit's active members, and the percentage.
CREATE OR REPLACE FUNCTION public.dashboard_attendance_by_unit()
RETURNS TABLE (
  unit_id uuid,
  unit_name text,
  present integer,
  members integer,
  percent integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH latest AS (
    SELECT s.id
      FROM public.services s
     WHERE s.kind = 'sunday'
       AND EXISTS (SELECT 1 FROM public.attendance_lists al
                    WHERE al.service_id = s.id AND al.status = 'approved')
     ORDER BY s.service_date DESC
     LIMIT 1
  ),
  present_members AS (
    SELECT DISTINCT m.member_id, m.unit_id
      FROM public.attendance_marks m
      JOIN public.attendance_lists al ON al.id = m.list_id AND al.status = 'approved'
      JOIN latest ON latest.id = al.service_id
     WHERE m.present
  )
  SELECT u.id,
         u.name,
         (SELECT count(*)::int FROM present_members pm WHERE pm.unit_id = u.id),
         (SELECT count(*)::int FROM public.members mem
            WHERE mem.unit_id = u.id AND mem.status <> 'inactive'),
         CASE
           WHEN (SELECT count(*) FROM public.members mem
                   WHERE mem.unit_id = u.id AND mem.status <> 'inactive') = 0 THEN 0
           ELSE round(
             100.0 * (SELECT count(*) FROM present_members pm WHERE pm.unit_id = u.id)
             / (SELECT count(*) FROM public.members mem
                  WHERE mem.unit_id = u.id AND mem.status <> 'inactive'))::int
         END
    FROM public.units u
   ORDER BY u.name;
END;
$$;

-- Attendance on the most recent approved Sunday, by department.
CREATE OR REPLACE FUNCTION public.dashboard_attendance_by_department()
RETURNS TABLE (
  department_id uuid,
  department_name text,
  present integer,
  members integer,
  percent integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  WITH latest AS (
    SELECT s.id
      FROM public.services s
     WHERE s.kind = 'sunday'
       AND EXISTS (SELECT 1 FROM public.attendance_lists al
                    WHERE al.service_id = s.id AND al.status = 'approved')
     ORDER BY s.service_date DESC
     LIMIT 1
  ),
  present_members AS (
    SELECT DISTINCT m.member_id
      FROM public.attendance_marks m
      JOIN public.attendance_lists al ON al.id = m.list_id AND al.status = 'approved'
      JOIN latest ON latest.id = al.service_id
     WHERE m.present
  )
  SELECT d.id,
         d.name,
         (SELECT count(*)::int FROM public.member_departments md
            JOIN present_members pm ON pm.member_id = md.member_id
           WHERE md.department_id = d.id),
         (SELECT count(*)::int FROM public.member_departments md
            JOIN public.members mem ON mem.id = md.member_id AND mem.status <> 'inactive'
           WHERE md.department_id = d.id),
         CASE
           WHEN (SELECT count(*) FROM public.member_departments md
                   JOIN public.members mem ON mem.id = md.member_id AND mem.status <> 'inactive'
                  WHERE md.department_id = d.id) = 0 THEN 0
           ELSE round(
             100.0 * (SELECT count(*) FROM public.member_departments md
                        JOIN present_members pm ON pm.member_id = md.member_id
                       WHERE md.department_id = d.id)
             / (SELECT count(*) FROM public.member_departments md
                  JOIN public.members mem ON mem.id = md.member_id AND mem.status <> 'inactive'
                 WHERE md.department_id = d.id))::int
         END
    FROM public.departments d
   WHERE d.active
   ORDER BY d.name;
END;
$$;

-- Birthdays, anniversaries and duties over the next 7 days.
CREATE OR REPLACE FUNCTION public.dashboard_this_week()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_result jsonb;
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT jsonb_build_object(
    'birthdays', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('name', x.full_name, 'date', x.on_date) ORDER BY x.on_date), '[]'::jsonb)
        FROM (
          SELECT mem.full_name, (v_today + g.offset_days) AS on_date
            FROM generate_series(0, 6) AS g(offset_days)
            JOIN public.members mem
              ON mem.status <> 'inactive' AND mem.birthday IS NOT NULL
             AND date_part('month', mem.birthday) = date_part('month', (v_today + g.offset_days))
             AND date_part('day', mem.birthday) = date_part('day', (v_today + g.offset_days))
        ) x
    ),
    'anniversaries', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('name', x.full_name, 'label', x.label, 'date', x.on_date) ORDER BY x.on_date), '[]'::jsonb)
        FROM (
          SELECT mem.full_name, sd.label, (v_today + g.offset_days) AS on_date
            FROM generate_series(0, 6) AS g(offset_days)
            JOIN public.special_dates sd
              ON date_part('month', sd.date) = date_part('month', (v_today + g.offset_days))
             AND date_part('day', sd.date) = date_part('day', (v_today + g.offset_days))
            JOIN public.members mem ON mem.id = sd.member_id AND mem.status <> 'inactive'
        ) x
    ),
    'duties', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
                'activity', a.name, 'service', s.name,
                'date', s.service_date, 'person', l.full_name) ORDER BY s.service_date, a.name), '[]'::jsonb)
        FROM public.roster_entries re
        JOIN public.services s ON s.id = re.service_id
        JOIN public.activities a ON a.id = re.activity_id
        JOIN public.logins l ON l.id = re.login_id
       WHERE s.service_date >= v_today AND s.service_date <= v_today + 6
    )
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

-- Grants.
REVOKE ALL ON FUNCTION public.dashboard_overview() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dashboard_sunday_trend(integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dashboard_attendance_by_unit() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dashboard_attendance_by_department() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dashboard_this_week() FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.dashboard_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_sunday_trend(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_attendance_by_unit() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_attendance_by_department() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_this_week() TO authenticated;
