CREATE OR REPLACE FUNCTION private.assert_active_editor()
RETURNS void
LANGUAGE plpgsql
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

CREATE OR REPLACE FUNCTION private.name_word_set(p_name text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(words.word ORDER BY words.word), ARRAY[]::text[])
    FROM (
      SELECT DISTINCT lower(split.part) AS word
        FROM regexp_split_to_table(
          regexp_replace(btrim(COALESCE(p_name, '')), '\s+', ' ', 'g'),
          ' '
        ) AS split(part)
       WHERE split.part <> ''
    ) AS words;
$$;

CREATE OR REPLACE FUNCTION private.is_likely_same_person(
  p_left_name text,
  p_left_phone text,
  p_right_name text,
  p_right_phone text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT private.name_word_set(p_left_name) = private.name_word_set(p_right_name)
      OR (
        p_left_phone = p_right_phone
        AND (
          SELECT count(*) >= 2
            FROM unnest(private.name_word_set(p_left_name)) AS left_word(word)
           WHERE left_word.word = ANY(private.name_word_set(p_right_name))
        )
      );
$$;

CREATE OR REPLACE FUNCTION private.likely_match_member_ids(
  p_branch_id uuid,
  p_full_name text,
  p_phone text
)
RETURNS uuid[]
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(
    array_agg(
      m.id
      ORDER BY
        CASE
          WHEN private.name_word_set(m.full_name) = private.name_word_set(p_full_name)
          THEN 0 ELSE 1
        END,
        m.created_at,
        m.id
    ),
    ARRAY[]::uuid[]
  )
    FROM public.members AS m
   WHERE m.branch_id = p_branch_id
     AND private.is_likely_same_person(m.full_name, m.phone, p_full_name, p_phone);
$$;

CREATE OR REPLACE FUNCTION public.submit_registration(
  p_submission_id uuid,
  p_service_group public.service_group,
  p_full_name text,
  p_phone text,
  p_gender public.gender_type,
  p_birthday date,
  p_address text,
  p_email text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch_id uuid;
  v_unit_id uuid;
  v_service_id uuid;
  v_today date;
  v_possible_match_id uuid;
  v_match_ids uuid[];
  v_count integer;
  v_phone_owner public.phone_owner_type;
BEGIN
  PERFORM pg_advisory_xact_lock(74412005);

  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role access is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.registrations AS r
     WHERE r.submission_id = p_submission_id::text
  ) THEN
    RETURN;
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

  IF EXISTS (
    SELECT 1
      FROM public.registrations AS r
     WHERE r.branch_id = v_branch_id
       AND r.status = 'pending'
       AND r.service_group = p_service_group
       AND r.phone = p_phone
       AND private.name_word_set(r.full_name) = private.name_word_set(p_full_name)
       AND (
         r.birthday IS NULL
         OR p_birthday IS NULL
         OR r.birthday = p_birthday
       )
  ) THEN
    RETURN;
  END IF;

  SELECT count(*)::integer
    INTO v_count
    FROM public.registrations AS r
   WHERE r.created_at >= clock_timestamp() - interval '10 minutes';

  IF v_count >= 100 THEN
    RAISE EXCEPTION 'Please try again shortly.'
      USING ERRCODE = 'P0001',
            DETAIL = 'registration_rate_limited';
  END IF;

  IF btrim(COALESCE(p_full_name, '')) = ''
     OR length(p_full_name) > 160
     OR p_phone !~ '^\+[1-9][0-9]{6,14}$'
     OR length(COALESCE(p_address, '')) > 500
     OR length(COALESCE(p_email, '')) > 254 THEN
    RAISE EXCEPTION 'Registration details are invalid'
      USING ERRCODE = 'check_violation';
  END IF;

  v_today := (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date;
  IF p_birthday > v_today THEN
    RAISE EXCEPTION 'Birthday cannot be in the future'
      USING ERRCODE = '22008';
  END IF;

  IF EXTRACT(ISODOW FROM v_today) = 7 THEN
    SELECT s.id
      INTO v_service_id
      FROM public.services AS s
     WHERE s.branch_id = v_branch_id
       AND s.kind = 'sunday'
       AND s.service_date = v_today
     LIMIT 1;
  END IF;

  IF p_service_group = 'teens' THEN
    SELECT u.id INTO v_unit_id
      FROM public.units AS u
     WHERE u.branch_id = v_branch_id
       AND u.name = 'Teenagers'
       AND u.service_group = 'teens'
     LIMIT 1;
    v_phone_owner := 'parent';
  ELSIF p_service_group = 'children' THEN
    SELECT u.id INTO v_unit_id
      FROM public.units AS u
     WHERE u.branch_id = v_branch_id
       AND u.name = 'Children'
       AND u.service_group = 'children'
     LIMIT 1;
    v_phone_owner := 'parent';
  ELSE
    v_unit_id := NULL;
    v_phone_owner := 'self';
  END IF;

  IF p_service_group <> 'adults' AND v_unit_id IS NULL THEN
    RAISE EXCEPTION 'The registration unit is unavailable'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  v_match_ids := private.likely_match_member_ids(
    v_branch_id,
    p_full_name,
    p_phone
  );
  v_possible_match_id := v_match_ids[1];

  INSERT INTO public.registrations (
    branch_id,
    service_group,
    full_name,
    phone,
    phone_owner,
    gender,
    birthday,
    address,
    email,
    unit_id,
    first_visit_on,
    submission_id,
    possible_match_member_id,
    service_id
  )
  VALUES (
    v_branch_id,
    p_service_group,
    btrim(p_full_name),
    p_phone,
    v_phone_owner,
    p_gender,
    p_birthday,
    NULLIF(btrim(COALESCE(p_address, '')), ''),
    NULLIF(btrim(COALESCE(p_email, '')), ''),
    v_unit_id,
    CASE WHEN EXTRACT(ISODOW FROM v_today) = 7 THEN v_today ELSE NULL END,
    p_submission_id::text,
    v_possible_match_id,
    v_service_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_registration_queue()
RETURNS TABLE (
  id uuid,
  branch_id uuid,
  service_group public.service_group,
  full_name text,
  phone text,
  phone_owner public.phone_owner_type,
  gender public.gender_type,
  birthday date,
  address text,
  email text,
  unit_id uuid,
  first_visit_on date,
  submission_id text,
  possible_match_member_id uuid,
  created_at timestamptz,
  likely_matches jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.assert_active_editor();

  RETURN QUERY
  SELECT r.id,
         r.branch_id,
         r.service_group,
         r.full_name,
         r.phone,
         r.phone_owner,
         r.gender,
         r.birthday,
         r.address,
         r.email,
         r.unit_id,
         r.first_visit_on,
         r.submission_id,
         r.possible_match_member_id,
         r.created_at,
         COALESCE(matches.items, '[]'::jsonb)
    FROM public.registrations AS r
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(
               jsonb_build_object(
                 'id', m.id,
                 'full_name', m.full_name,
                 'phone', m.phone,
                 'gender', m.gender,
                 'status', m.status,
                 'unit_id', m.unit_id
               )
               ORDER BY
                 CASE
                   WHEN private.name_word_set(m.full_name) = private.name_word_set(r.full_name)
                   THEN 0 ELSE 1
                 END,
                 m.created_at,
                 m.id
             ) AS items
        FROM unnest(
          private.likely_match_member_ids(r.branch_id, r.full_name, r.phone)
        ) AS candidate(member_id)
        JOIN public.members AS m ON m.id = candidate.member_id
    ) AS matches ON true
   WHERE r.status = 'pending'
   ORDER BY r.created_at, r.id;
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
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_registration(
  p_registration_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.assert_active_editor();

  UPDATE public.registrations
     SET status = 'rejected',
         reviewed_by = auth.uid(),
         reviewed_at = now()
   WHERE id = p_registration_id
     AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration is no longer pending'
      USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_special_date(
  p_special_date_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.assert_active_editor();

  DELETE FROM public.special_dates
   WHERE id = p_special_date_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Special date does not exist'
      USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.search_members(
  p_query text DEFAULT NULL,
  p_unit_id uuid DEFAULT NULL,
  p_department_id uuid DEFAULT NULL,
  p_title text DEFAULT NULL,
  p_status public.member_status DEFAULT NULL,
  p_page integer DEFAULT 1
)
RETURNS SETOF public.members
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_digits text := regexp_replace(COALESCE(p_query, ''), '[^0-9]', '', 'g');
  v_phone_query boolean :=
    COALESCE(p_query, '') <> ''
    AND translate(p_query, '0123456789 +()-[]', '') = '';
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_page integer := LEAST(GREATEST(COALESCE(p_page, 1), 1), 100000);
  v_title text := NULLIF(btrim(p_title), '');
BEGIN
  RETURN QUERY
  SELECT m.*
    FROM public.members AS m
   WHERE (p_unit_id IS NULL OR m.unit_id = p_unit_id)
     AND (p_status IS NULL OR m.status = p_status)
     AND (
       p_department_id IS NULL
       OR EXISTS (
         SELECT 1
           FROM public.member_departments AS md
          WHERE md.member_id = m.id
            AND md.department_id = p_department_id
       )
     )
     AND (
       v_title IS NULL
       OR EXISTS (
         SELECT 1
           FROM public.titles AS t
          WHERE t.name = v_title
            AND t.member_id = m.id
            AND t.starts_on <= v_today
            AND (t.ends_on IS NULL OR t.ends_on >= v_today)
       )
     )
     AND (
       NULLIF(btrim(p_query), '') IS NULL
       OR strpos(lower(m.full_name), lower(btrim(p_query))) > 0
       OR (
         v_phone_query
         AND length(v_digits) >= 4
         AND (
           strpos(regexp_replace(m.phone, '[^0-9]', '', 'g'), v_digits) > 0
           OR (
             left(v_digits, 1) = '0'
             AND strpos(
               regexp_replace(m.phone, '[^0-9]', '', 'g'),
               '234' || substr(v_digits, 2)
             ) > 0
           )
         )
       )
     )
   ORDER BY lower(m.full_name), m.id
   LIMIT 51
   OFFSET (v_page - 1) * 50;
END;
$$;

REVOKE ALL ON FUNCTION private.assert_active_editor() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.name_word_set(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.is_likely_same_person(text, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.likely_match_member_ids(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.submit_registration(uuid, public.service_group, text, text, public.gender_type, date, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_registration_queue() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_confirm_registration_new(uuid, text, text, public.phone_owner_type, public.gender_type, date, text, text, uuid, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_confirm_registration_existing(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_reject_registration(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_delete_special_date(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.search_members(text, uuid, uuid, text, public.member_status, integer) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.submit_registration(uuid, public.service_group, text, text, public.gender_type, date, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_registration_queue() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_confirm_registration_new(uuid, text, text, public.phone_owner_type, public.gender_type, date, text, text, uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_confirm_registration_existing(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_registration(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_special_date(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_members(text, uuid, uuid, text, public.member_status, integer) TO authenticated;
