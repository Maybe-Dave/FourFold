-- Stage 11: importing the church's real member list.
--
-- One SECURITY DEFINER function inserts a single member with their unit and any
-- departments, validating as it goes. The importer script calls it once per row
-- so a bad row is reported without stopping the rest. Existing triggers still
-- enforce the phone format and the unit's gender rule.
--
-- Guard mirrors notifications_generate: an end user must be a super admin, while
-- a trusted service/CLI context (auth.uid() null, e.g. the import script running
-- as the database user) is allowed, since loading members is an admin batch job.

CREATE OR REPLACE FUNCTION public.members_import_row(
  p_full_name text,
  p_phone text,
  p_gender public.gender_type,
  p_unit text,
  p_birthday date DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_phone_owner public.phone_owner_type DEFAULT 'self',
  p_departments text[] DEFAULT '{}'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_branch uuid;
  v_unit uuid;
  v_member uuid;
  v_dept_name text;
  v_dept uuid;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT (SELECT private.has_role('super_admin')) THEN
    RAISE EXCEPTION 'Only a super admin may import members'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Branch: the acting super admin's, or the single branch for a service run.
  IF (SELECT auth.uid()) IS NOT NULL THEN
    SELECT l.branch_id INTO v_branch
      FROM public.logins l
     WHERE l.id = (SELECT auth.uid()) AND l.active;
    IF v_branch IS NULL THEN
      RAISE EXCEPTION 'No active branch for the current login';
    END IF;
  ELSE
    SELECT b.id INTO STRICT v_branch FROM public.branches b;
  END IF;

  SELECT u.id INTO v_unit
    FROM public.units u
   WHERE u.branch_id = v_branch
     AND lower(btrim(u.name)) = lower(btrim(p_unit));
  IF v_unit IS NULL THEN
    RAISE EXCEPTION 'Unknown unit %', p_unit USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO public.members (
    branch_id, full_name, phone, phone_owner, gender, birthday,
    address, email, unit_id, status, became_member_on
  )
  VALUES (
    v_branch, btrim(p_full_name), btrim(p_phone), p_phone_owner, p_gender, p_birthday,
    nullif(btrim(coalesce(p_address, '')), ''), nullif(btrim(coalesce(p_email, '')), ''),
    v_unit, 'member', pg_catalog.now()::date
  )
  RETURNING id INTO v_member;

  FOREACH v_dept_name IN ARRAY coalesce(p_departments, '{}') LOOP
    IF btrim(v_dept_name) = '' THEN
      CONTINUE;
    END IF;
    SELECT d.id INTO v_dept
      FROM public.departments d
     WHERE d.branch_id = v_branch
       AND d.active
       AND lower(btrim(d.name)) = lower(btrim(v_dept_name));
    IF v_dept IS NULL THEN
      RAISE EXCEPTION 'Unknown or inactive department %', v_dept_name
        USING ERRCODE = 'no_data_found';
    END IF;
    INSERT INTO public.member_departments (member_id, department_id)
    VALUES (v_member, v_dept)
    ON CONFLICT (member_id, department_id) DO NOTHING;
  END LOOP;

  RETURN v_member;
END;
$$;

REVOKE ALL ON FUNCTION public.members_import_row(
  text, text, public.gender_type, text, date, text, text,
  public.phone_owner_type, text[]
) FROM PUBLIC, anon, authenticated, service_role;

-- Super admins call it from the app; the service role runs the import script.
GRANT EXECUTE ON FUNCTION public.members_import_row(
  text, text, public.gender_type, text, date, text, text,
  public.phone_owner_type, text[]
) TO authenticated, service_role;
