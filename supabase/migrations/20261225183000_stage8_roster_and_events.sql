-- FourFold Stage 8: Roster and events.
-- The monthly duty roster (copy weekday-to-weekday, add / change / remove a
-- duty) and church events (to everyone with a login, or to chosen units and
-- departments). Editors and super admins only.
--
-- The four tables (activities, roster_entries, events, event_audiences), their
-- RLS policies and their audit-log triggers were created in stages 2 and 4.
-- This migration adds the SECURITY DEFINER functions and the four sample duties.
-- Every write goes through a function that calls private.assert_active_editor()
-- first; the RLS policies are the backstop.

SET search_path = '';

-- ============================================================
-- Sample duties (idempotent) — real list replaces these later.
-- ============================================================

INSERT INTO public.activities (branch_id, name, sort_order)
SELECT b.id, d.name, d.sort_order
  FROM public.branches AS b
  CROSS JOIN (VALUES
    ('Opening prayer', 1),
    ('Bible reading', 2),
    ('Praise and worship', 3),
    ('Announcements', 4)
  ) AS d(name, sort_order)
ON CONFLICT (branch_id, lower(btrim(name))) DO NOTHING;

-- ============================================================
-- Activities (the duty types)
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_list_activities(
  p_include_inactive boolean DEFAULT true
)
RETURNS TABLE (
  id uuid,
  name text,
  active boolean,
  sort_order integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  RETURN QUERY
    SELECT a.id, a.name, a.active, a.sort_order
      FROM public.activities AS a
     WHERE a.branch_id = v_branch_id
       AND (p_include_inactive OR a.active)
     ORDER BY a.sort_order, pg_catalog.lower(a.name);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_save_activity(
  p_name text,
  p_sort_order integer,
  p_active boolean,
  p_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_id uuid;
  v_name text;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;
  IF v_branch_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_allowed');
  END IF;

  v_name := pg_catalog.btrim(COALESCE(p_name, ''));
  IF v_name = '' THEN
    RETURN pg_catalog.jsonb_build_object('code', 'name_required');
  END IF;

  IF p_id IS NULL THEN
    BEGIN
      INSERT INTO public.activities (branch_id, name, sort_order, active)
      VALUES (v_branch_id, v_name, COALESCE(p_sort_order, 0), COALESCE(p_active, true))
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RETURN pg_catalog.jsonb_build_object('code', 'duplicate_name');
    END;
    RETURN pg_catalog.jsonb_build_object('code', 'saved', 'id', v_id);
  END IF;

  BEGIN
    UPDATE public.activities
       SET name = v_name,
           sort_order = COALESCE(p_sort_order, 0),
           active = COALESCE(p_active, true),
           updated_at = pg_catalog.now()
     WHERE id = p_id
       AND branch_id = v_branch_id
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN pg_catalog.jsonb_build_object('code', 'duplicate_name');
  END;
  IF v_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_found');
  END IF;
  RETURN pg_catalog.jsonb_build_object('code', 'saved', 'id', v_id);
END;
$$;

-- ============================================================
-- Roster: read a month, add / change / remove a duty, copy a month
-- ============================================================

CREATE OR REPLACE FUNCTION public.roster_for_month(
  p_year integer,
  p_month integer
)
RETURNS TABLE (
  service_id uuid,
  service_date date,
  service_kind public.service_kind,
  service_name text,
  start_time time,
  entry_id uuid,
  activity_id uuid,
  activity_name text,
  login_id uuid,
  login_name text,
  note text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'Active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  RETURN QUERY
    SELECT s.id,
           s.service_date,
           s.kind,
           s.name,
           s.start_time,
           re.id,
           a.id,
           a.name,
           lo.id,
           lo.full_name,
           re.note
      FROM public.services AS s
      LEFT JOIN public.roster_entries AS re ON re.service_id = s.id
      LEFT JOIN public.activities AS a ON a.id = re.activity_id
      LEFT JOIN public.logins AS lo ON lo.id = re.login_id
     WHERE s.branch_id = v_branch_id
       AND pg_catalog.date_part('year', s.service_date) = p_year
       AND pg_catalog.date_part('month', s.service_date) = p_month
     ORDER BY s.service_date,
              s.start_time ASC NULLS LAST,
              s.id,
              a.sort_order ASC NULLS LAST,
              pg_catalog.lower(a.name) ASC NULLS LAST,
              lo.full_name ASC NULLS LAST;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_roster_entry(
  p_service_id uuid,
  p_activity_id uuid,
  p_login_id uuid,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_entry_id uuid;
  v_note text;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  IF NOT EXISTS (
       SELECT 1 FROM public.services AS s
        WHERE s.id = p_service_id AND s.branch_id = v_branch_id
     )
     OR NOT EXISTS (
       SELECT 1 FROM public.activities AS a
        WHERE a.id = p_activity_id AND a.branch_id = v_branch_id AND a.active
     )
     OR NOT EXISTS (
       SELECT 1 FROM public.logins AS lo
        WHERE lo.id = p_login_id AND lo.branch_id = v_branch_id AND lo.active
     ) THEN
    RETURN pg_catalog.jsonb_build_object('code', 'invalid_choice');
  END IF;

  v_note := NULLIF(pg_catalog.btrim(COALESCE(p_note, '')), '');

  BEGIN
    INSERT INTO public.roster_entries (service_id, activity_id, login_id, note)
    VALUES (p_service_id, p_activity_id, p_login_id, v_note)
    RETURNING id INTO v_entry_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN pg_catalog.jsonb_build_object('code', 'duplicate');
  END;
  RETURN pg_catalog.jsonb_build_object('code', 'added', 'entry_id', v_entry_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_roster_entry(
  p_entry_id uuid,
  p_activity_id uuid,
  p_login_id uuid,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_id uuid;
  v_note text;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  IF NOT EXISTS (
       SELECT 1
         FROM public.roster_entries AS re
         JOIN public.services AS s ON s.id = re.service_id
        WHERE re.id = p_entry_id
          AND s.branch_id = v_branch_id
     ) THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_found');
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM public.activities AS a
        WHERE a.id = p_activity_id AND a.branch_id = v_branch_id AND a.active
     )
     OR NOT EXISTS (
       SELECT 1 FROM public.logins AS lo
        WHERE lo.id = p_login_id AND lo.branch_id = v_branch_id AND lo.active
     ) THEN
    RETURN pg_catalog.jsonb_build_object('code', 'invalid_choice');
  END IF;

  v_note := NULLIF(pg_catalog.btrim(COALESCE(p_note, '')), '');

  BEGIN
    UPDATE public.roster_entries
       SET activity_id = p_activity_id,
           login_id = p_login_id,
           note = v_note,
           updated_at = pg_catalog.now()
     WHERE id = p_entry_id
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN pg_catalog.jsonb_build_object('code', 'duplicate');
  END;
  RETURN pg_catalog.jsonb_build_object('code', 'updated', 'entry_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_remove_roster_entry(
  p_entry_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_count integer;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  DELETE FROM public.roster_entries AS re
   USING public.services AS s
   WHERE re.service_id = s.id
     AND re.id = p_entry_id
     AND s.branch_id = v_branch_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_found');
  END IF;
  RETURN pg_catalog.jsonb_build_object('code', 'removed');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_copy_roster_month(
  p_source_year integer,
  p_source_month integer,
  p_target_year integer,
  p_target_month integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_added integer;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  IF p_source_year = p_target_year AND p_source_month = p_target_month THEN
    RETURN pg_catalog.jsonb_build_object('code', 'same_month');
  END IF;

  -- One copy at a time per branch and target month, so a double click cannot
  -- race itself. ON CONFLICT already makes a repeat a no-op.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    752010,
    pg_catalog.hashtext(v_branch_id::text || ':' || p_target_year::text || '-' || p_target_month::text)
  );

  WITH src AS (
    SELECT s.id,
           pg_catalog.date_part('isodow', s.service_date) AS dow,
           pg_catalog.row_number() OVER (
             PARTITION BY pg_catalog.date_part('isodow', s.service_date)
             ORDER BY s.service_date, s.id
           ) AS rn
      FROM public.services AS s
     WHERE s.branch_id = v_branch_id
       AND pg_catalog.date_part('year', s.service_date) = p_source_year
       AND pg_catalog.date_part('month', s.service_date) = p_source_month
  ),
  tgt AS (
    SELECT s.id,
           pg_catalog.date_part('isodow', s.service_date) AS dow,
           pg_catalog.row_number() OVER (
             PARTITION BY pg_catalog.date_part('isodow', s.service_date)
             ORDER BY s.service_date, s.id
           ) AS rn
      FROM public.services AS s
     WHERE s.branch_id = v_branch_id
       AND pg_catalog.date_part('year', s.service_date) = p_target_year
       AND pg_catalog.date_part('month', s.service_date) = p_target_month
  ),
  pairs AS (
    SELECT src.id AS src_service, tgt.id AS tgt_service
      FROM src
      JOIN tgt ON tgt.dow = src.dow AND tgt.rn = src.rn
  ),
  inserted AS (
    INSERT INTO public.roster_entries (service_id, activity_id, login_id, note)
    SELECT pairs.tgt_service, re.activity_id, re.login_id, re.note
      FROM pairs
      JOIN public.roster_entries AS re ON re.service_id = pairs.src_service
    ON CONFLICT (service_id, activity_id, login_id) DO NOTHING
    RETURNING 1
  )
  SELECT pg_catalog.count(*)::integer INTO v_added FROM inserted;

  RETURN pg_catalog.jsonb_build_object('code', 'copied', 'entries_added', v_added);
END;
$$;

-- ============================================================
-- Events: list, create, cancel, and "events for me"
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_events_list(
  p_include_cancelled boolean DEFAULT true
)
RETURNS TABLE (
  id uuid,
  title text,
  details text,
  place text,
  starts_at timestamptz,
  ends_at timestamptz,
  for_everyone boolean,
  cancelled_at timestamptz,
  audiences jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  RETURN QUERY
    SELECT e.id,
           e.title,
           e.details,
           e.place,
           e.starts_at,
           e.ends_at,
           e.for_everyone,
           e.cancelled_at,
           COALESCE((
             SELECT pg_catalog.jsonb_agg(
                      pg_catalog.jsonb_build_object(
                        'type',
                        CASE WHEN ea.unit_id IS NOT NULL THEN 'unit' ELSE 'department' END,
                        'name',
                        COALESCE(u.name, d.name)
                      )
                      ORDER BY COALESCE(u.name, d.name)
                    )
               FROM public.event_audiences AS ea
               LEFT JOIN public.units AS u ON u.id = ea.unit_id
               LEFT JOIN public.departments AS d ON d.id = ea.department_id
              WHERE ea.event_id = e.id
           ), '[]'::jsonb)
      FROM public.events AS e
     WHERE e.branch_id = v_branch_id
       AND (p_include_cancelled OR e.cancelled_at IS NULL)
     ORDER BY e.starts_at DESC, e.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.events_for_me()
RETURNS TABLE (
  id uuid,
  title text,
  details text,
  place text,
  starts_at timestamptz,
  ends_at timestamptz,
  for_everyone boolean,
  audiences jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_member_id uuid;
  v_unit_id uuid;
  v_is_editor boolean;
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'Active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT l.branch_id, l.member_id
    INTO v_branch_id, v_member_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  v_is_editor := private.has_role('editor'::public.app_role)
              OR private.has_role('super_admin'::public.app_role);

  IF v_member_id IS NOT NULL THEN
    SELECT m.unit_id INTO v_unit_id
      FROM public.members AS m
     WHERE m.id = v_member_id;
  END IF;

  RETURN QUERY
    SELECT e.id,
           e.title,
           e.details,
           e.place,
           e.starts_at,
           e.ends_at,
           e.for_everyone,
           COALESCE((
             SELECT pg_catalog.jsonb_agg(
                      pg_catalog.jsonb_build_object(
                        'type',
                        CASE WHEN ea.unit_id IS NOT NULL THEN 'unit' ELSE 'department' END,
                        'name',
                        COALESCE(u.name, d.name)
                      )
                      ORDER BY COALESCE(u.name, d.name)
                    )
               FROM public.event_audiences AS ea
               LEFT JOIN public.units AS u ON u.id = ea.unit_id
               LEFT JOIN public.departments AS d ON d.id = ea.department_id
              WHERE ea.event_id = e.id
           ), '[]'::jsonb)
      FROM public.events AS e
     WHERE e.branch_id = v_branch_id
       AND e.cancelled_at IS NULL
       AND e.starts_at >= pg_catalog.now() - pg_catalog.make_interval(days => 1)
       AND (
         v_is_editor
         OR e.for_everyone
         OR EXISTS (
           SELECT 1
             FROM public.event_audiences AS ea
            WHERE ea.event_id = e.id
              AND (
                (ea.unit_id IS NOT NULL AND ea.unit_id = v_unit_id)
                OR (ea.department_id IS NOT NULL AND ea.department_id IN (
                      SELECT md.department_id
                        FROM public.member_departments AS md
                       WHERE md.member_id = v_member_id
                    ))
              )
         )
       )
     ORDER BY e.starts_at ASC, e.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_event(
  p_title text,
  p_details text,
  p_place text,
  p_starts_at timestamp,
  p_ends_at timestamp,
  p_for_everyone boolean,
  p_unit_ids uuid[],
  p_department_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_event_id uuid;
  v_title text;
  v_starts timestamptz;
  v_ends timestamptz;
  v_unit_ids uuid[] := COALESCE(p_unit_ids, ARRAY[]::uuid[]);
  v_department_ids uuid[] := COALESCE(p_department_ids, ARRAY[]::uuid[]);
  v_for_everyone boolean := COALESCE(p_for_everyone, false);
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  v_title := pg_catalog.btrim(COALESCE(p_title, ''));
  IF v_title = '' THEN
    RETURN pg_catalog.jsonb_build_object('code', 'title_required');
  END IF;
  IF p_starts_at IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('code', 'start_required');
  END IF;

  -- The editor enters a Lagos wall-clock time; store the matching instant.
  v_starts := p_starts_at AT TIME ZONE 'Africa/Lagos';
  v_ends := CASE WHEN p_ends_at IS NULL THEN NULL ELSE p_ends_at AT TIME ZONE 'Africa/Lagos' END;
  IF v_ends IS NOT NULL AND v_ends < v_starts THEN
    RETURN pg_catalog.jsonb_build_object('code', 'ends_before_starts');
  END IF;

  IF NOT v_for_everyone
     AND pg_catalog.array_length(v_unit_ids, 1) IS NULL
     AND pg_catalog.array_length(v_department_ids, 1) IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('code', 'no_audience');
  END IF;

  -- Chosen targets must belong to this branch (departments must be active).
  IF NOT v_for_everyone THEN
    IF EXISTS (
         SELECT 1
           FROM pg_catalog.unnest(v_unit_ids) AS want(unit_id)
          WHERE NOT EXISTS (
            SELECT 1 FROM public.units AS u
             WHERE u.id = want.unit_id AND u.branch_id = v_branch_id
          )
       )
       OR EXISTS (
         SELECT 1
           FROM pg_catalog.unnest(v_department_ids) AS want(department_id)
          WHERE NOT EXISTS (
            SELECT 1 FROM public.departments AS d
             WHERE d.id = want.department_id AND d.branch_id = v_branch_id AND d.active
          )
       ) THEN
      RETURN pg_catalog.jsonb_build_object('code', 'invalid_audience');
    END IF;
  END IF;

  INSERT INTO public.events (
    branch_id, title, details, place, starts_at, ends_at, for_everyone, created_by
  )
  VALUES (
    v_branch_id,
    v_title,
    NULLIF(pg_catalog.btrim(COALESCE(p_details, '')), ''),
    NULLIF(pg_catalog.btrim(COALESCE(p_place, '')), ''),
    v_starts,
    v_ends,
    v_for_everyone,
    auth.uid()
  )
  RETURNING id INTO v_event_id;

  IF NOT v_for_everyone THEN
    INSERT INTO public.event_audiences (event_id, unit_id)
    SELECT v_event_id, want.unit_id
      FROM pg_catalog.unnest(v_unit_ids) AS want(unit_id)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.event_audiences (event_id, department_id)
    SELECT v_event_id, want.department_id
      FROM pg_catalog.unnest(v_department_ids) AS want(department_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN pg_catalog.jsonb_build_object('code', 'created', 'event_id', v_event_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_cancel_event(
  p_event_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_id uuid;
BEGIN
  PERFORM private.assert_active_editor();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  UPDATE public.events
     SET cancelled_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   WHERE id = p_event_id
     AND branch_id = v_branch_id
     AND cancelled_at IS NULL
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_found');
  END IF;
  RETURN pg_catalog.jsonb_build_object('code', 'cancelled');
END;
$$;

-- ============================================================
-- Permissions: lock down, then grant to signed-in users only.
-- The functions themselves enforce editor / active-login access.
-- ============================================================

REVOKE ALL ON FUNCTION public.admin_list_activities(boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_save_activity(text, integer, boolean, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.roster_for_month(integer, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_add_roster_entry(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_update_roster_entry(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_remove_roster_entry(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_copy_roster_month(integer, integer, integer, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_events_list(boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.events_for_me() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_create_event(text, text, text, timestamp, timestamp, boolean, uuid[], uuid[]) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_cancel_event(uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.admin_list_activities(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_activity(text, integer, boolean, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.roster_for_month(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_roster_entry(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_roster_entry(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_remove_roster_entry(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_copy_roster_month(integer, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_events_list(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.events_for_me() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_event(text, text, text, timestamp, timestamp, boolean, uuid[], uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cancel_event(uuid) TO authenticated;
