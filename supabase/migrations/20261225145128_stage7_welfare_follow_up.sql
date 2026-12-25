-- FourFold Stage 7: welfare suggestions and checked follow-up workflows.

ALTER TABLE public.absence_suggestions
  ADD COLUMN is_current boolean NOT NULL DEFAULT false;

ALTER TABLE public.follow_ups
  ADD COLUMN source_list_id uuid REFERENCES public.attendance_lists(id) ON DELETE RESTRICT,
  ADD COLUMN revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0);

CREATE INDEX absence_suggestions_current_list_rank_idx
  ON public.absence_suggestions (list_id, rank)
  WHERE is_current;

CREATE INDEX follow_ups_source_list_id_idx
  ON public.follow_ups (source_list_id);

CREATE OR REPLACE FUNCTION private.assert_welfare_reader(p_unit_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_welfare boolean;
  v_is_leader boolean;
BEGIN
  IF NOT private.is_active_login() THEN
    RAISE EXCEPTION 'An active login is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_is_welfare :=
    private.has_role('welfare'::public.app_role)
    OR private.has_role('super_admin'::public.app_role);
  SELECT EXISTS (
    SELECT 1
      FROM public.unit_leaders AS ul
     WHERE ul.login_id = auth.uid()
  )
    INTO v_is_leader;

  IF NOT v_is_welfare AND NOT v_is_leader THEN
    RAISE EXCEPTION 'Welfare access is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_unit_id IS NOT NULL
     AND NOT v_is_welfare
     AND NOT EXISTS (
       SELECT 1
         FROM public.unit_leaders AS ul
        WHERE ul.login_id = auth.uid()
          AND ul.unit_id = p_unit_id
     ) THEN
    RAISE EXCEPTION 'This unit is not assigned to the current login'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.assert_welfare_writer()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_login()
     OR NOT (
       private.has_role('welfare'::public.app_role)
       OR private.has_role('super_admin'::public.app_role)
     ) THEN
    RAISE EXCEPTION 'Active welfare access is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

-- One rule for "this person was contacted recently and is resting".
-- p_exclude_list_id lets ranking ignore follow-ups taken from the list being ranked.
CREATE OR REPLACE FUNCTION private.is_resting(
  p_member_id uuid,
  p_now timestamptz,
  p_rest_days integer,
  p_exclude_list_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.follow_ups AS f
     WHERE f.member_id = p_member_id
       AND f.result IS NOT NULL
       AND f.result <> 'no_answer'
       AND f.contacted_at IS NOT NULL
       AND f.contacted_at > p_now - pg_catalog.make_interval(days => p_rest_days)
       AND (
         p_exclude_list_id IS NULL
         OR f.source_list_id IS DISTINCT FROM p_exclude_list_id
       )
  );
$$;

CREATE OR REPLACE FUNCTION private.recompute_absence_suggestions(
  p_list_id uuid,
  p_now timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_processed bigint;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);
  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));

  SELECT s.branch_id
    INTO v_branch_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE al.id = p_list_id
     AND al.status = 'approved'
     AND s.kind = 'sunday';
  IF NOT FOUND THEN
    RETURN;
  END IF;

  WITH list_context AS (
    SELECT al.id AS list_id,
           al.service_group,
           s.branch_id,
           s.service_date
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE al.id = p_list_id
       AND al.status = 'approved'
       AND s.kind = 'sunday'
  ),
  settings AS (
    SELECT st.regular_window,
           st.regular_min_attended,
           st.urgent_missed,
           st.check_in_missed,
           st.slipping_window,
           st.slipping_missed,
           st.long_absent_missed,
           st.max_suggestions,
           st.rest_days,
           st.short_history_min_sundays,
           st.short_history_min_percent
      FROM public.settings AS st
      JOIN list_context AS lc ON lc.branch_id = st.branch_id
  ),
  absentees AS (
    SELECT m.id AS member_id,
           m.full_name,
           m.status
      FROM list_context AS lc
      JOIN public.attendance_marks AS current_mark
        ON current_mark.list_id = lc.list_id
       AND NOT current_mark.present
      JOIN public.members AS m ON m.id = current_mark.member_id
     WHERE m.status <> 'inactive'
  ),
  history AS (
    SELECT am.member_id,
           s.service_date,
           pg_catalog.bool_or(am.present) AS present
      FROM absentees AS a
      JOIN public.attendance_marks AS am ON am.member_id = a.member_id
      JOIN public.attendance_lists AS al
        ON al.id = am.list_id
       AND al.status = 'approved'
      JOIN public.services AS s
        ON s.id = al.service_id
       AND s.kind = 'sunday'
      JOIN list_context AS lc
        ON lc.branch_id = s.branch_id
       AND s.service_date <= lc.service_date
     GROUP BY am.member_id, s.service_date
  ),
  numbered_history AS (
    SELECT h.member_id,
           h.service_date,
           h.present,
           pg_catalog.row_number() OVER (
             PARTITION BY h.member_id
             ORDER BY h.service_date DESC
           ) AS sunday_number
      FROM history AS h
  ),
  streaks AS (
    SELECT nh.member_id,
           COALESCE(
             pg_catalog.min(nh.sunday_number) FILTER (WHERE nh.present),
             pg_catalog.max(nh.sunday_number) + 1
           ) - 1 AS missed_in_a_row
      FROM numbered_history AS nh
     GROUP BY nh.member_id
  ),
  history_stats AS (
    SELECT a.member_id,
           a.full_name,
           a.status,
           st.missed_in_a_row::integer AS missed_in_a_row,
           pg_catalog.count(nh.sunday_number) FILTER (
             WHERE nh.sunday_number > st.missed_in_a_row
               AND nh.sunday_number <= st.missed_in_a_row + cfg.regular_window
           )::integer AS sundays_before,
           pg_catalog.count(*) FILTER (
             WHERE nh.sunday_number > st.missed_in_a_row
               AND nh.sunday_number <= st.missed_in_a_row + cfg.regular_window
               AND nh.present
           )::integer AS attended_before,
           pg_catalog.count(*) FILTER (
             WHERE nh.sunday_number <= cfg.slipping_window
               AND NOT nh.present
           )::integer AS missed_in_slipping_window,
           cfg.regular_window,
           cfg.regular_min_attended,
           cfg.urgent_missed,
           cfg.check_in_missed,
           cfg.slipping_window,
           cfg.slipping_missed,
           cfg.long_absent_missed,
           cfg.max_suggestions,
           cfg.rest_days,
           cfg.short_history_min_sundays,
           cfg.short_history_min_percent
      FROM absentees AS a
      JOIN streaks AS st ON st.member_id = a.member_id
      JOIN numbered_history AS nh ON nh.member_id = a.member_id
      CROSS JOIN settings AS cfg
     GROUP BY a.member_id,
              a.full_name,
              a.status,
              st.missed_in_a_row,
              cfg.regular_window,
              cfg.regular_min_attended,
              cfg.urgent_missed,
              cfg.check_in_missed,
              cfg.slipping_window,
              cfg.slipping_missed,
              cfg.long_absent_missed,
              cfg.max_suggestions,
              cfg.rest_days,
              cfg.short_history_min_sundays,
              cfg.short_history_min_percent
  ),
  classified AS (
    SELECT hs.member_id,
           hs.full_name,
           hs.missed_in_a_row,
           hs.attended_before,
           hs.sundays_before,
           hs.max_suggestions,
           hs.rest_days,
           CASE
             WHEN hs.missed_in_a_row >= hs.long_absent_missed
               THEN 'long_absent'::public.absence_category
             WHEN hs.status = 'first_timer'
              AND hs.missed_in_a_row >= hs.check_in_missed
               THEN 'new'::public.absence_category
             WHEN (
               (
                 hs.sundays_before >= hs.regular_window
                 AND hs.attended_before >= hs.regular_min_attended
               )
               OR (
                 hs.sundays_before < hs.regular_window
                 AND hs.sundays_before >= hs.short_history_min_sundays
                 AND hs.attended_before * 100
                     >= hs.sundays_before * hs.short_history_min_percent
               )
             )
              AND hs.missed_in_a_row >= hs.urgent_missed
               THEN 'urgent'::public.absence_category
             WHEN (
               (
                 hs.sundays_before >= hs.regular_window
                 AND hs.attended_before >= hs.regular_min_attended
               )
               OR (
                 hs.sundays_before < hs.regular_window
                 AND hs.sundays_before >= hs.short_history_min_sundays
                 AND hs.attended_before * 100
                     >= hs.sundays_before * hs.short_history_min_percent
               )
             )
              AND hs.missed_in_a_row = hs.check_in_missed
               THEN 'check_in'::public.absence_category
             WHEN hs.missed_in_a_row
                    < LEAST(hs.urgent_missed, hs.slipping_missed)
              AND hs.missed_in_slipping_window >= hs.slipping_missed
               THEN 'slipping'::public.absence_category
             ELSE NULL
           END AS category
      FROM history_stats AS hs
  ),
  grouped AS (
    SELECT *
      FROM classified
     WHERE category IS NOT NULL
  ),
  rankable AS (
    SELECT g.*
      FROM grouped AS g
     WHERE g.category <> 'long_absent'
       AND NOT private.is_resting(g.member_id, p_now, g.rest_days, p_list_id)
       AND NOT EXISTS (
         SELECT 1
           FROM public.follow_ups AS f
          WHERE f.member_id = g.member_id
            AND f.source_list_id IS DISTINCT FROM p_list_id
            AND f.released_at IS NULL
            AND f.result IS NULL
       )
  ),
  ranked AS (
    SELECT r.member_id,
           pg_catalog.row_number() OVER (
             ORDER BY
               CASE r.category
                 WHEN 'urgent' THEN 1
                 WHEN 'new' THEN 2
                 WHEN 'check_in' THEN 3
                 WHEN 'slipping' THEN 4
                 ELSE 5
               END,
               r.attended_before::numeric
                 / NULLIF(r.sundays_before, 0) DESC NULLS LAST,
               r.attended_before DESC,
               pg_catalog.lower(r.full_name),
               r.member_id
           ) AS rank_number
      FROM rankable AS r
  ),
  suggestion_rows AS (
    SELECT g.member_id,
           g.category,
           g.missed_in_a_row,
           g.attended_before,
           g.sundays_before,
           CASE
             WHEN g.category <> 'long_absent'
              AND r.rank_number <= g.max_suggestions
               THEN r.rank_number::integer
             ELSE NULL
           END AS suggestion_rank
      FROM grouped AS g
      LEFT JOIN ranked AS r ON r.member_id = g.member_id
  ),
  upserted AS (
    INSERT INTO public.absence_suggestions AS existing (
      list_id,
      member_id,
      category,
      missed_in_a_row,
      attended_before,
      sundays_before,
      rank,
      is_current
    )
    SELECT p_list_id,
           sr.member_id,
           sr.category,
           sr.missed_in_a_row,
           sr.attended_before,
           sr.sundays_before,
           sr.suggestion_rank,
           true
      FROM suggestion_rows AS sr
    ON CONFLICT (list_id, member_id) DO UPDATE
      SET category = EXCLUDED.category,
          missed_in_a_row = EXCLUDED.missed_in_a_row,
          attended_before = EXCLUDED.attended_before,
          sundays_before = EXCLUDED.sundays_before,
          rank = EXCLUDED.rank,
          is_current = true
      WHERE (
        existing.category,
        existing.missed_in_a_row,
        existing.attended_before,
        existing.sundays_before,
        existing.rank,
        existing.is_current
      ) IS DISTINCT FROM (
        EXCLUDED.category,
        EXCLUDED.missed_in_a_row,
        EXCLUDED.attended_before,
        EXCLUDED.sundays_before,
        EXCLUDED.rank,
        EXCLUDED.is_current
      )
    RETURNING id
  ),
  retired AS (
    UPDATE public.absence_suggestions AS old_suggestion
       SET is_current = false,
           rank = NULL
     WHERE old_suggestion.list_id = p_list_id
       AND old_suggestion.is_current
       AND NOT EXISTS (
         SELECT 1
           FROM suggestion_rows AS sr
          WHERE sr.member_id = old_suggestion.member_id
       )
       AND EXISTS (
         SELECT 1
           FROM public.follow_ups AS f
          WHERE f.suggestion_id = old_suggestion.id
       )
    RETURNING old_suggestion.id
  ),
  removed AS (
    DELETE FROM public.absence_suggestions AS old_suggestion
     WHERE old_suggestion.list_id = p_list_id
       AND NOT EXISTS (
         SELECT 1
           FROM suggestion_rows AS sr
          WHERE sr.member_id = old_suggestion.member_id
       )
       AND NOT EXISTS (
         SELECT 1
           FROM public.follow_ups AS f
          WHERE f.suggestion_id = old_suggestion.id
       )
    RETURNING old_suggestion.id
  )
  SELECT pg_catalog.count(*) INTO v_processed
    FROM upserted;
END;
$$;

CREATE OR REPLACE FUNCTION private.retire_absence_suggestions(p_list_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);
  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));

  UPDATE public.absence_suggestions AS s
     SET is_current = false,
         rank = NULL
   WHERE s.list_id = p_list_id
     AND s.is_current
     AND EXISTS (
       SELECT 1
         FROM public.follow_ups AS f
        WHERE f.suggestion_id = s.id
     );

  DELETE FROM public.absence_suggestions AS s
   WHERE s.list_id = p_list_id
     AND NOT EXISTS (
       SELECT 1
         FROM public.follow_ups AS f
        WHERE f.suggestion_id = s.id
     );
END;
$$;

CREATE OR REPLACE FUNCTION private.assert_welfare_member_access(p_member_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_unit_id uuid;
  v_full_access boolean;
BEGIN
  PERFORM private.assert_welfare_reader();
  v_full_access :=
    private.has_role('welfare'::public.app_role)
    OR private.has_role('super_admin'::public.app_role);

  SELECT m.branch_id, m.unit_id
    INTO v_branch_id, v_unit_id
    FROM public.members AS m
   WHERE m.id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT v_full_access
     AND NOT EXISTS (
       SELECT 1
         FROM public.unit_leaders AS ul
        WHERE ul.login_id = auth.uid()
          AND ul.unit_id = v_unit_id
     ) THEN
    RAISE EXCEPTION 'This member is outside the current login''s units'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN v_branch_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_units()
RETURNS TABLE (
  unit_id uuid,
  unit_name text,
  service_group public.service_group
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_full_access boolean;
BEGIN
  PERFORM private.assert_welfare_reader();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;
  v_full_access :=
    private.has_role('welfare'::public.app_role)
    OR private.has_role('super_admin'::public.app_role);

  RETURN QUERY
  SELECT u.id, u.name, u.service_group
    FROM public.units AS u
   WHERE u.branch_id = v_branch_id
     AND (
       v_full_access
       OR EXISTS (
         SELECT 1
           FROM public.unit_leaders AS ul
          WHERE ul.login_id = auth.uid()
            AND ul.unit_id = u.id
       )
     )
   ORDER BY u.name;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_latest_list(
  p_service_group public.service_group
)
RETURNS TABLE (
  list_id uuid,
  service_date date,
  reopened_date date
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_latest_date date;
BEGIN
  PERFORM private.assert_welfare_reader();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  SELECT s.service_date
    INTO v_latest_date
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE s.branch_id = v_branch_id
     AND s.kind = 'sunday'
     AND al.service_group = p_service_group
     AND al.status = 'approved'
   ORDER BY s.service_date DESC, al.id DESC
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT latest_list.id,
         latest.service_date,
         (
           SELECT pg_catalog.max(reopened.service_date)
             FROM public.attendance_lists AS reopened_list
             JOIN public.services AS reopened
               ON reopened.id = reopened_list.service_id
            WHERE reopened.branch_id = v_branch_id
              AND reopened.kind = 'sunday'
              AND reopened_list.service_group = p_service_group
              AND reopened_list.status = 'submitted'
              AND reopened.service_date > v_latest_date
              AND EXISTS (
                SELECT 1
                  FROM public.audit_log AS history
                 WHERE history.table_name = 'attendance_lists'
                   AND history.record_id = reopened_list.id::text
                   AND history.action = 'UPDATE'
                   AND history.old_values ->> 'status' = 'approved'
                   AND history.new_values ->> 'status' = 'submitted'
              )
         )
    FROM public.attendance_lists AS latest_list
    JOIN public.services AS latest
      ON latest.id = latest_list.service_id
   WHERE latest.branch_id = v_branch_id
     AND latest.kind = 'sunday'
     AND latest_list.service_group = p_service_group
     AND latest_list.status = 'approved'
     AND latest.service_date = v_latest_date
   ORDER BY latest_list.id DESC
   LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_list_absentees(
  p_list_id uuid,
  p_unit_id uuid DEFAULT NULL
)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  unit_id uuid,
  unit_name text,
  member_status public.member_status,
  phone text,
  phone_owner public.phone_owner_type,
  category public.absence_category,
  missed_in_a_row integer,
  attended_before integer,
  sundays_before integer,
  suggestion_rank integer,
  open_follow_up_id uuid,
  open_taken_by uuid,
  open_taken_by_name text,
  result_follow_up_id uuid,
  result public.follow_up_result,
  result_contacted_at timestamptz,
  result_recorded_by uuid,
  result_recorded_by_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_service_group public.service_group;
  v_service_date date;
  v_latest_list_id uuid;
  v_full_access boolean;
BEGIN
  PERFORM private.assert_welfare_reader(p_unit_id);
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;
  v_full_access :=
    private.has_role('welfare'::public.app_role)
    OR private.has_role('super_admin'::public.app_role);

  SELECT al.service_group, s.service_date
    INTO v_service_group, v_service_date
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE al.id = p_list_id
     AND al.status = 'approved'
     AND s.kind = 'sunday'
     AND s.branch_id = v_branch_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The approved attendance list is unavailable'
      USING ERRCODE = 'no_data_found';
  END IF;

  SELECT al.id
    INTO v_latest_list_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE s.branch_id = v_branch_id
     AND s.kind = 'sunday'
     AND al.service_group = v_service_group
     AND al.status = 'approved'
   ORDER BY s.service_date DESC, al.id DESC
   LIMIT 1;
  IF v_latest_list_id IS DISTINCT FROM p_list_id THEN
    RAISE EXCEPTION 'The latest approved list changed'
      USING ERRCODE = 'FF409';
  END IF;

  RETURN QUERY
  SELECT m.id,
         m.full_name,
         m.unit_id,
         u.name,
         m.status,
         m.phone,
         m.phone_owner,
         suggestion.category,
         suggestion.missed_in_a_row,
         suggestion.attended_before,
         suggestion.sundays_before,
         suggestion.rank,
         open_follow_up.id,
         open_follow_up.taken_by,
         open_follow_up.taken_by_name,
         contacted.id,
         contacted.result,
         contacted.contacted_at,
         contacted.taken_by,
         contacted.taken_by_name
    FROM public.attendance_marks AS am
    JOIN public.members AS m ON m.id = am.member_id
    JOIN public.units AS u ON u.id = m.unit_id
    LEFT JOIN public.absence_suggestions AS suggestion
      ON suggestion.list_id = p_list_id
     AND suggestion.member_id = m.id
     AND suggestion.is_current
    LEFT JOIN LATERAL (
      SELECT f.id,
             f.taken_by,
             l.full_name AS taken_by_name
        FROM public.follow_ups AS f
        LEFT JOIN public.logins AS l ON l.id = f.taken_by
       WHERE f.member_id = m.id
         AND f.released_at IS NULL
         AND f.result IS NULL
       ORDER BY f.taken_at DESC, f.id
       LIMIT 1
    ) AS open_follow_up ON true
    LEFT JOIN LATERAL (
      SELECT f.id,
             f.result,
             f.contacted_at,
             f.taken_by,
             l.full_name AS taken_by_name
        FROM public.follow_ups AS f
        LEFT JOIN public.logins AS l ON l.id = f.taken_by
       WHERE f.member_id = m.id
         AND f.source_list_id = p_list_id
         AND f.result IS NOT NULL
       ORDER BY f.contacted_at DESC NULLS LAST, f.id DESC
       LIMIT 1
    ) AS contacted ON true
   WHERE am.list_id = p_list_id
     AND NOT am.present
     AND m.status <> 'inactive'
     AND m.branch_id = v_branch_id
     AND (p_unit_id IS NULL OR m.unit_id = p_unit_id)
     AND (
       v_full_access
       OR EXISTS (
         SELECT 1
           FROM public.unit_leaders AS ul
          WHERE ul.login_id = auth.uid()
            AND ul.unit_id = m.unit_id
       )
     )
   ORDER BY CASE suggestion.category
              WHEN 'urgent' THEN 1
              WHEN 'new' THEN 2
              WHEN 'check_in' THEN 3
              WHEN 'slipping' THEN 4
              WHEN 'long_absent' THEN 5
              ELSE 6
            END,
            suggestion.rank NULLS LAST,
            pg_catalog.lower(m.full_name),
            m.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_open_follow_ups(
  p_service_group public.service_group,
  p_unit_id uuid DEFAULT NULL
)
RETURNS TABLE (
  follow_up_id uuid,
  member_id uuid,
  full_name text,
  unit_id uuid,
  unit_name text,
  phone text,
  phone_owner public.phone_owner_type,
  source_list_id uuid,
  source_service_date date,
  taken_by uuid,
  taken_by_name text,
  taken_at timestamptz,
  revision bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_full_access boolean;
BEGIN
  PERFORM private.assert_welfare_reader(p_unit_id);
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;
  v_full_access :=
    private.has_role('welfare'::public.app_role)
    OR private.has_role('super_admin'::public.app_role);

  RETURN QUERY
  SELECT f.id,
         m.id,
         m.full_name,
         m.unit_id,
         u.name,
         m.phone,
         m.phone_owner,
         f.source_list_id,
         source_service.service_date,
         f.taken_by,
         taker.full_name,
         f.taken_at,
         f.revision
    FROM public.follow_ups AS f
    JOIN public.members AS m ON m.id = f.member_id
    JOIN public.units AS u ON u.id = m.unit_id
    LEFT JOIN public.logins AS taker ON taker.id = f.taken_by
    LEFT JOIN public.attendance_lists AS source_list
      ON source_list.id = f.source_list_id
    LEFT JOIN public.services AS source_service
      ON source_service.id = source_list.service_id
   WHERE f.released_at IS NULL
     AND f.result IS NULL
     AND m.branch_id = v_branch_id
     AND u.service_group = p_service_group
     AND (p_unit_id IS NULL OR m.unit_id = p_unit_id)
     AND (
       v_full_access
       OR EXISTS (
         SELECT 1
           FROM public.unit_leaders AS ul
          WHERE ul.login_id = auth.uid()
            AND ul.unit_id = m.unit_id
       )
     )
   ORDER BY f.taken_at, f.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_member_details(p_member_id uuid)
RETURNS TABLE (
  member_id uuid,
  full_name text,
  unit_id uuid,
  unit_name text,
  service_group public.service_group,
  member_status public.member_status,
  phone text,
  phone_owner public.phone_owner_type
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  v_branch_id := private.assert_welfare_member_access(p_member_id);
  RETURN QUERY
  SELECT m.id,
         m.full_name,
         m.unit_id,
         u.name,
         u.service_group,
         m.status,
         m.phone,
         m.phone_owner
    FROM public.members AS m
    JOIN public.units AS u ON u.id = m.unit_id
   WHERE m.id = p_member_id
     AND m.branch_id = v_branch_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_member_sundays(p_member_id uuid)
RETURNS TABLE (
  service_date date,
  present boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  v_branch_id := private.assert_welfare_member_access(p_member_id);
  RETURN QUERY
  SELECT recent.service_date, recent.present
    FROM (
      SELECT s.service_date,
             pg_catalog.bool_or(am.present) AS present
        FROM public.attendance_marks AS am
        JOIN public.attendance_lists AS al
          ON al.id = am.list_id
         AND al.status = 'approved'
        JOIN public.services AS s
          ON s.id = al.service_id
         AND s.kind = 'sunday'
       WHERE am.member_id = p_member_id
         AND s.branch_id = v_branch_id
         AND s.service_date <=
             (pg_catalog.clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date
       GROUP BY s.service_date
       ORDER BY s.service_date DESC
       LIMIT 12
    ) AS recent
   ORDER BY recent.service_date;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_member_follow_ups(p_member_id uuid)
RETURNS TABLE (
  follow_up_id uuid,
  source_service_date date,
  taken_by uuid,
  taken_by_name text,
  taken_at timestamptz,
  released_at timestamptz,
  result public.follow_up_result,
  contacted_at timestamptz,
  revision bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  v_branch_id := private.assert_welfare_member_access(p_member_id);
  RETURN QUERY
  SELECT f.id,
         s.service_date,
         f.taken_by,
         l.full_name,
         f.taken_at,
         f.released_at,
         f.result,
         f.contacted_at,
         f.revision
    FROM public.follow_ups AS f
    LEFT JOIN public.logins AS l ON l.id = f.taken_by
    LEFT JOIN public.attendance_lists AS al ON al.id = f.source_list_id
    LEFT JOIN public.services AS s ON s.id = al.service_id
   WHERE f.member_id = p_member_id
     AND EXISTS (
       SELECT 1
         FROM public.members AS m
        WHERE m.id = p_member_id
          AND m.branch_id = v_branch_id
     )
   ORDER BY f.taken_at DESC NULLS LAST, f.id DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_member_notes(p_member_id uuid)
RETURNS TABLE (
  note_id uuid,
  follow_up_id uuid,
  body text,
  author_id uuid,
  author_name text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  PERFORM private.assert_welfare_writer();
  SELECT m.branch_id
    INTO v_branch_id
    FROM public.members AS m
   WHERE m.id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM public.logins AS l
     WHERE l.id = auth.uid()
       AND l.branch_id = v_branch_id
       AND l.active
  ) THEN
    RAISE EXCEPTION 'Member is outside the current branch'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT n.id,
         n.follow_up_id,
         n.body,
         n.author_id,
         author.full_name,
         n.created_at
    FROM public.follow_up_notes AS n
    JOIN public.follow_ups AS f ON f.id = n.follow_up_id
    JOIN public.logins AS author ON author.id = n.author_id
   WHERE f.member_id = p_member_id
   ORDER BY n.created_at, n.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_take_follow_up(
  p_list_id uuid,
  p_member_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_list_branch_id uuid;
  v_service_group public.service_group;
  v_latest_list_id uuid;
  v_member_status public.member_status;
  v_open_follow_up_id uuid;
  v_open_taken_by_name text;
  v_suggestion_id uuid;
  v_follow_up_id uuid;
BEGIN
  PERFORM private.assert_welfare_writer();
  SELECT l.branch_id
    INTO v_branch_id
    FROM public.logins AS l
   WHERE l.id = auth.uid()
     AND l.active;

  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);
  PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(p_list_id::text));

  SELECT al.service_group, s.branch_id
    INTO v_service_group, v_list_branch_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE al.id = p_list_id
     AND al.status = 'approved'
     AND s.kind = 'sunday'
   FOR UPDATE OF al;
  IF NOT FOUND OR v_list_branch_id <> v_branch_id THEN
    RETURN pg_catalog.jsonb_build_object('code', 'changed_since_loaded');
  END IF;

  SELECT al.id
    INTO v_latest_list_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE s.branch_id = v_branch_id
     AND s.kind = 'sunday'
     AND al.service_group = v_service_group
     AND al.status = 'approved'
   ORDER BY s.service_date DESC, al.id DESC
   LIMIT 1;
  IF v_latest_list_id IS DISTINCT FROM p_list_id THEN
    RETURN pg_catalog.jsonb_build_object('code', 'changed_since_loaded');
  END IF;

  SELECT m.status
    INTO v_member_status
    FROM public.members AS m
   WHERE m.id = p_member_id
     AND m.branch_id = v_branch_id
   FOR UPDATE;
  IF NOT FOUND
     OR v_member_status = 'inactive'
     OR NOT EXISTS (
       SELECT 1
         FROM public.attendance_marks AS am
        WHERE am.list_id = p_list_id
          AND am.member_id = p_member_id
          AND NOT am.present
     ) THEN
    RETURN pg_catalog.jsonb_build_object('code', 'changed_since_loaded');
  END IF;

  SELECT f.id, taker.full_name
    INTO v_open_follow_up_id, v_open_taken_by_name
    FROM public.follow_ups AS f
    LEFT JOIN public.logins AS taker ON taker.id = f.taken_by
   WHERE f.member_id = p_member_id
     AND f.released_at IS NULL
     AND f.result IS NULL
   ORDER BY f.taken_at, f.id
   LIMIT 1
   FOR UPDATE OF f;
  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'code', 'already_taken',
      'taken_by_name', COALESCE(v_open_taken_by_name, 'another welfare worker')
    );
  END IF;

  SELECT s.id
    INTO v_suggestion_id
    FROM public.absence_suggestions AS s
   WHERE s.list_id = p_list_id
     AND s.member_id = p_member_id
     AND s.is_current;

  INSERT INTO public.follow_ups (
    member_id,
    suggestion_id,
    source_list_id,
    taken_by,
    taken_at
  )
  VALUES (
    p_member_id,
    v_suggestion_id,
    p_list_id,
    auth.uid(),
    pg_catalog.clock_timestamp()
  )
  RETURNING id INTO v_follow_up_id;

  RETURN pg_catalog.jsonb_build_object(
    'code', 'taken',
    'follow_up_id', v_follow_up_id,
    'member_id', p_member_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_release_follow_up(
  p_follow_up_id uuid,
  p_expected_revision bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_follow_up public.follow_ups%ROWTYPE;
  v_is_super_admin boolean;
BEGIN
  PERFORM private.assert_welfare_writer();
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);

  SELECT f.*
    INTO v_follow_up
    FROM public.follow_ups AS f
   WHERE f.id = p_follow_up_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_found');
  END IF;

  v_is_super_admin := private.has_role('super_admin'::public.app_role);
  IF NOT v_is_super_admin
     AND v_follow_up.taken_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the taker or a super admin can put this name back'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_expected_revision IS NULL
     OR p_expected_revision <> v_follow_up.revision
     OR v_follow_up.released_at IS NOT NULL
     OR v_follow_up.result IS NOT NULL THEN
    RAISE EXCEPTION 'This follow-up changed or is already closed'
      USING ERRCODE = 'FF409';
  END IF;

  UPDATE public.follow_ups
     SET released_at = pg_catalog.clock_timestamp(),
         revision = revision + 1
   WHERE id = p_follow_up_id;

  RETURN pg_catalog.jsonb_build_object(
    'code', 'released',
    'follow_up_id', p_follow_up_id,
    'revision', v_follow_up.revision + 1
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.welfare_record_follow_up_result(
  p_follow_up_id uuid,
  p_result public.follow_up_result,
  p_expected_revision bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_follow_up public.follow_ups%ROWTYPE;
  v_is_super_admin boolean;
  v_revision bigint;
BEGIN
  PERFORM private.assert_welfare_writer();
  IF p_result IS NULL THEN
    RAISE EXCEPTION 'A follow-up result is required'
      USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);

  SELECT f.*
    INTO v_follow_up
    FROM public.follow_ups AS f
   WHERE f.id = p_follow_up_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_found');
  END IF;

  v_is_super_admin := private.has_role('super_admin'::public.app_role);
  IF NOT v_is_super_admin
     AND v_follow_up.taken_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the taker or a super admin can record this result'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_expected_revision IS NULL
     OR p_expected_revision <> v_follow_up.revision
     OR v_follow_up.released_at IS NOT NULL THEN
    RAISE EXCEPTION 'This follow-up changed or is already closed'
      USING ERRCODE = 'FF409';
  END IF;

  UPDATE public.follow_ups
     SET result = p_result,
         contacted_at = COALESCE(contacted_at, pg_catalog.clock_timestamp()),
         revision = revision + 1
   WHERE id = p_follow_up_id
  RETURNING revision INTO v_revision;

  RETURN pg_catalog.jsonb_build_object(
    'code', 'saved',
    'follow_up_id', p_follow_up_id,
    'revision', v_revision
  );
END;
$$;

-- Notes are add-only. Adding a note must not change the follow_ups row at all
-- (not revision, not updated_at), so a unit leader who can read follow_ups
-- cannot tell that a private note exists.
CREATE OR REPLACE FUNCTION public.welfare_add_follow_up_note(
  p_follow_up_id uuid,
  p_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_note_id uuid;
  v_exists boolean;
BEGIN
  PERFORM private.assert_welfare_writer();
  IF p_body IS NULL
     OR pg_catalog.length(pg_catalog.btrim(p_body)) < 1
     OR pg_catalog.length(pg_catalog.btrim(p_body)) > 1000 THEN
    RAISE EXCEPTION 'A note must contain 1 to 1000 characters'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.follow_ups AS f WHERE f.id = p_follow_up_id
  ) INTO v_exists;
  IF NOT v_exists THEN
    RETURN pg_catalog.jsonb_build_object('code', 'not_found');
  END IF;

  INSERT INTO public.follow_up_notes (follow_up_id, author_id, body)
  VALUES (p_follow_up_id, auth.uid(), pg_catalog.btrim(p_body))
  RETURNING id INTO v_note_id;

  RETURN pg_catalog.jsonb_build_object(
    'code', 'saved',
    'follow_up_id', p_follow_up_id,
    'note_id', v_note_id
  );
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

  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);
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
  v_mark_was_present boolean;
  v_mark_changed boolean;
  v_changed_approved boolean := false;
  v_latest_list_id uuid;
  v_latest_list_recomputed boolean := false;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);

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

  SELECT al.id
    INTO v_latest_list_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE s.branch_id = v_registration.branch_id
     AND s.kind = 'sunday'
     AND al.service_group = v_group
     AND al.status = 'approved'
   ORDER BY s.service_date DESC, al.id DESC
   LIMIT 1;

  FOR v_lock_id IN
    SELECT al.id
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE s.branch_id = v_registration.branch_id
       AND s.kind = 'sunday'
       AND al.service_group = v_group
       AND (
         al.status = 'approved'
         OR private.registration_belongs_to_sunday(
           v_registration.branch_id,
           v_registration.service_id,
           v_registration.first_visit_on,
           v_registration.created_at,
           s.branch_id,
           s.id,
           s.service_date
         )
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
      SELECT am.id, am.present
        INTO v_mark_id, v_mark_was_present
        FROM public.attendance_marks AS am
       WHERE am.list_id = v_list.id
         AND am.member_id = p_member_id;

      IF FOUND THEN
        v_mark_changed := NOT v_mark_was_present;
        IF v_mark_changed THEN
          UPDATE public.attendance_marks
             SET present = true
           WHERE id = v_mark_id;
        END IF;
      ELSE
        INSERT INTO public.attendance_marks (list_id, member_id, present, unit_id)
        VALUES (v_list.id, p_member_id, true, v_member.unit_id);
        v_mark_changed := true;
      END IF;

      IF v_list.status = 'approved' AND v_mark_changed THEN
        v_changed_approved := true;
        PERFORM private.recompute_absence_suggestions(
          v_list.id,
          pg_catalog.clock_timestamp()
        );
        IF v_list.id = v_latest_list_id THEN
          v_latest_list_recomputed := true;
        END IF;
      END IF;

      IF v_list.status = 'approved' THEN
        PERFORM private.promote_first_timers(
          v_registration.branch_id,
          v_group
        );
      END IF;
    END IF;
  END LOOP;

  IF v_changed_approved
     AND v_latest_list_id IS NOT NULL
     AND NOT v_latest_list_recomputed THEN
    PERFORM private.recompute_absence_suggestions(
      v_latest_list_id,
      pg_catalog.clock_timestamp()
    );
  END IF;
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
  v_service_group public.service_group;
  v_latest_list_id uuid;
  v_lock_id uuid;
BEGIN
  PERFORM private.assert_attendance_editor();
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);

  SELECT al.service_group, s.branch_id
    INTO v_service_group, v_branch_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE al.id = p_list_id;

  IF v_service_group IS NOT NULL THEN
    SELECT al.id
      INTO v_latest_list_id
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE s.branch_id = v_branch_id
       AND s.kind = 'sunday'
       AND al.service_group = v_service_group
       AND al.status = 'approved'
     ORDER BY s.service_date DESC, al.id DESC
     LIMIT 1;
  END IF;

  FOR v_lock_id IN
    SELECT lock_ids.id
      FROM (
        SELECT p_list_id AS id
        UNION
        SELECT v_latest_list_id AS id
      ) AS lock_ids
     WHERE lock_ids.id IS NOT NULL
     ORDER BY lock_ids.id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(v_lock_id::text));
  END LOOP;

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
  PERFORM private.recompute_absence_suggestions(
    p_list_id,
    pg_catalog.clock_timestamp()
  );

  SELECT al.id
    INTO v_latest_list_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE s.branch_id = v_branch_id
     AND s.kind = 'sunday'
     AND al.service_group = v_list.service_group
     AND al.status = 'approved'
   ORDER BY s.service_date DESC, al.id DESC
   LIMIT 1;
  IF v_latest_list_id IS NOT NULL
     AND v_latest_list_id IS DISTINCT FROM p_list_id THEN
    PERFORM private.recompute_absence_suggestions(
      v_latest_list_id,
      pg_catalog.clock_timestamp()
    );
  END IF;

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
  v_branch_id uuid;
  v_service_group public.service_group;
  v_latest_list_id uuid;
  v_lock_id uuid;
BEGIN
  PERFORM private.assert_attendance_editor();
  PERFORM pg_catalog.pg_advisory_xact_lock(752000, 1);

  SELECT al.service_group, s.branch_id
    INTO v_service_group, v_branch_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE al.id = p_list_id;
  IF v_service_group IS NOT NULL THEN
    SELECT al.id
      INTO v_latest_list_id
      FROM public.attendance_lists AS al
      JOIN public.services AS s ON s.id = al.service_id
     WHERE s.branch_id = v_branch_id
       AND s.kind = 'sunday'
       AND al.service_group = v_service_group
       AND al.status = 'approved'
       AND al.id <> p_list_id
     ORDER BY s.service_date DESC, al.id DESC
     LIMIT 1;
  END IF;

  FOR v_lock_id IN
    SELECT lock_ids.id
      FROM (
        SELECT p_list_id AS id
        UNION
        SELECT v_latest_list_id AS id
      ) AS lock_ids
     WHERE lock_ids.id IS NOT NULL
     ORDER BY lock_ids.id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(752001, hashtext(v_lock_id::text));
  END LOOP;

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

  PERFORM private.retire_absence_suggestions(p_list_id);
  SELECT al.id
    INTO v_latest_list_id
    FROM public.attendance_lists AS al
    JOIN public.services AS s ON s.id = al.service_id
   WHERE s.branch_id = v_branch_id
     AND s.kind = 'sunday'
     AND al.service_group = v_service_group
     AND al.status = 'approved'
   ORDER BY s.service_date DESC, al.id DESC
   LIMIT 1;
  IF v_latest_list_id IS NOT NULL THEN
    PERFORM private.recompute_absence_suggestions(
      v_latest_list_id,
      pg_catalog.clock_timestamp()
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.assert_welfare_reader(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.assert_welfare_writer()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.assert_welfare_member_access(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.recompute_absence_suggestions(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.retire_absence_suggestions(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.apply_registration_attendance(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.attendance_confirm_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_approve_attendance_list(uuid, bigint)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_reopen_attendance_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_units()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_latest_list(public.service_group)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_list_absentees(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_open_follow_ups(public.service_group, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_member_details(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_member_sundays(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_member_follow_ups(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_member_notes(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_take_follow_up(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_release_follow_up(uuid, bigint)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_record_follow_up_result(
  uuid, public.follow_up_result, bigint
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.welfare_add_follow_up_note(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.attendance_confirm_list(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_approve_attendance_list(uuid, bigint)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reopen_attendance_list(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_units()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_latest_list(public.service_group)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_list_absentees(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_open_follow_ups(public.service_group, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_member_details(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_member_sundays(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_member_follow_ups(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_member_notes(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_take_follow_up(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_release_follow_up(uuid, bigint)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_record_follow_up_result(
  uuid, public.follow_up_result, bigint
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.welfare_add_follow_up_note(uuid, text)
  TO authenticated;
