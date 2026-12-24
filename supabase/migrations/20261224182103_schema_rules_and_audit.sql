-- FourFold Stage 2: Cross-table validation triggers and audit_log history trigger.
-- All trigger functions are SECURITY DEFINER with search_path = '' and execute revoked
-- so RLS policies added in Stage 4 can never hide rows from validation or audit logging.

-- ============================================================
-- Cross-table validation functions
-- ============================================================

CREATE OR REPLACE FUNCTION public.validate_member_unit_gender()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_required_gender public.gender_type;
  v_unit_name text;
BEGIN
  SELECT u.required_gender, u.name
    INTO v_required_gender, v_unit_name
    FROM public.units AS u
   WHERE u.id = NEW.unit_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unit % does not exist', NEW.unit_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_required_gender IS NOT NULL AND NEW.gender <> v_required_gender THEN
    RAISE EXCEPTION 'Member gender % is not allowed in unit % (requires %)',
      NEW.gender, v_unit_name, v_required_gender
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_member_unit_gender() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_members_validate_unit_gender
  BEFORE INSERT OR UPDATE OF unit_id, gender ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_member_unit_gender();

CREATE OR REPLACE FUNCTION public.validate_unit_required_gender()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.required_gender IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.members AS m
     WHERE m.unit_id = NEW.id
       AND m.gender <> NEW.required_gender
  ) THEN
    RAISE EXCEPTION 'Cannot require gender % on unit % while conflicting members exist',
      NEW.required_gender, NEW.name
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_unit_required_gender() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_units_validate_required_gender
  BEFORE UPDATE OF required_gender ON public.units
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_unit_required_gender();

CREATE OR REPLACE FUNCTION public.validate_registration_unit_gender()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_required_gender public.gender_type;
  v_unit_name text;
BEGIN
  IF NEW.unit_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT u.required_gender, u.name
    INTO v_required_gender, v_unit_name
    FROM public.units AS u
   WHERE u.id = NEW.unit_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unit % does not exist', NEW.unit_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_required_gender IS NOT NULL AND NEW.gender <> v_required_gender THEN
    RAISE EXCEPTION 'Registration gender % is not allowed in unit % (requires %)',
      NEW.gender, v_unit_name, v_required_gender
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_registration_unit_gender() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_registrations_validate_unit_gender
  BEFORE INSERT OR UPDATE OF unit_id, gender ON public.registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_registration_unit_gender();

CREATE OR REPLACE FUNCTION public.validate_service_kind_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.kind IS DISTINCT FROM OLD.kind THEN
    IF EXISTS (
      SELECT 1
        FROM public.attendance_lists AS al
       WHERE al.service_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'Cannot change kind of service % because attendance lists already exist', NEW.id
        USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.headcounts AS h
       WHERE h.service_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'Cannot change kind of service % because headcounts already exist', NEW.id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_service_kind_change() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_services_validate_kind_change
  BEFORE UPDATE OF kind ON public.services
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_service_kind_change();

CREATE OR REPLACE FUNCTION public.validate_attendance_list_service()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kind public.service_kind;
BEGIN
  SELECT s.kind
    INTO v_kind
    FROM public.services AS s
   WHERE s.id = NEW.service_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service % does not exist', NEW.service_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_kind <> 'sunday' THEN
    RAISE EXCEPTION 'Only Sunday services can have attendance lists (got %)', v_kind
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_attendance_list_service() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_attendance_lists_validate_service
  BEFORE INSERT OR UPDATE OF service_id ON public.attendance_lists
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_attendance_list_service();

CREATE OR REPLACE FUNCTION public.validate_headcount_service()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kind public.service_kind;
BEGIN
  SELECT s.kind
    INTO v_kind
    FROM public.services AS s
   WHERE s.id = NEW.service_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service % does not exist', NEW.service_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_kind = 'sunday' THEN
    RAISE EXCEPTION 'Sunday services cannot have headcounts; use attendance lists instead'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_headcount_service() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_headcounts_validate_service
  BEFORE INSERT OR UPDATE OF service_id ON public.headcounts
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_headcount_service();

CREATE OR REPLACE FUNCTION public.validate_attendance_mark_group()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_list_group public.service_group;
  v_recorded_group public.service_group;
  v_member_unit_id uuid;
BEGIN
  SELECT al.service_group
    INTO v_list_group
    FROM public.attendance_lists AS al
   WHERE al.id = NEW.list_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance list % does not exist', NEW.list_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  SELECT u.service_group
    INTO v_recorded_group
    FROM public.units AS u
   WHERE u.id = NEW.unit_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unit % does not exist', NEW.unit_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT m.unit_id
      INTO v_member_unit_id
      FROM public.members AS m
     WHERE m.id = NEW.member_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Member % does not exist', NEW.member_id
        USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF NEW.unit_id IS DISTINCT FROM v_member_unit_id THEN
      RAISE EXCEPTION 'Mark unit % does not match member current unit %',
        NEW.unit_id, v_member_unit_id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF v_recorded_group IS DISTINCT FROM v_list_group THEN
    RAISE EXCEPTION 'Unit group % does not match attendance list group %',
      v_recorded_group, v_list_group
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_attendance_mark_group() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_attendance_marks_validate_group
  BEFORE INSERT OR UPDATE OF list_id, member_id, unit_id ON public.attendance_marks
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_attendance_mark_group();

-- ============================================================
-- Audit log trigger (20 tables)
-- ============================================================

CREATE OR REPLACE FUNCTION public.record_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_old_diff jsonb := '{}'::jsonb;
  v_new_diff jsonb := '{}'::jsonb;
  v_key text;
  v_record_id text;
  v_changed_by uuid;
  v_is_private_note boolean := (TG_TABLE_NAME = 'follow_up_notes');
BEGIN
  v_changed_by := auth.uid();

  IF TG_OP = 'INSERT' THEN
    v_record_id := to_jsonb(NEW) ->> 'id';
    v_new := to_jsonb(NEW);
    IF v_is_private_note THEN
      v_new := (v_new - 'body') || jsonb_build_object('body_recorded', true);
    END IF;

    INSERT INTO public.audit_log (table_name, record_id, action, old_values, new_values, changed_by)
    VALUES (TG_TABLE_NAME, v_record_id, 'INSERT', NULL, v_new, v_changed_by);
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_record_id := to_jsonb(OLD) ->> 'id';
    v_old := to_jsonb(OLD);
    IF v_is_private_note THEN
      v_old := (v_old - 'body') || jsonb_build_object('body_redacted', true);
    END IF;

    INSERT INTO public.audit_log (table_name, record_id, action, old_values, new_values, changed_by)
    VALUES (TG_TABLE_NAME, v_record_id, 'DELETE', v_old, NULL, v_changed_by);
    RETURN OLD;
  END IF;

  -- UPDATE: store only changed keys (ignoring updated_at) and skip no-op updates.
  v_record_id := to_jsonb(NEW) ->> 'id';
  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);

  FOR v_key IN
    SELECT DISTINCT k
      FROM (
        SELECT jsonb_object_keys(v_old) AS k
        UNION
        SELECT jsonb_object_keys(v_new) AS k
      ) AS keys
     WHERE k <> 'updated_at'
  LOOP
    IF (v_old -> v_key) IS DISTINCT FROM (v_new -> v_key) THEN
      IF v_is_private_note AND v_key = 'body' THEN
        v_old_diff := v_old_diff || jsonb_build_object('body_changed', true);
        v_new_diff := v_new_diff || jsonb_build_object('body_changed', true);
      ELSE
        v_old_diff := v_old_diff || jsonb_build_object(v_key, v_old -> v_key);
        v_new_diff := v_new_diff || jsonb_build_object(v_key, v_new -> v_key);
      END IF;
    END IF;
  END LOOP;

  IF v_new_diff = '{}'::jsonb THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.audit_log (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (TG_TABLE_NAME, v_record_id, 'UPDATE', v_old_diff, v_new_diff, v_changed_by);
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_audit_log() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_audit_members AFTER INSERT OR UPDATE OR DELETE ON public.members FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_member_departments AFTER INSERT OR UPDATE OR DELETE ON public.member_departments FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_titles AFTER INSERT OR UPDATE OR DELETE ON public.titles FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_special_dates AFTER INSERT OR UPDATE OR DELETE ON public.special_dates FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_registrations AFTER INSERT OR UPDATE OR DELETE ON public.registrations FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_logins AFTER INSERT OR UPDATE OR DELETE ON public.logins FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_login_roles AFTER INSERT OR UPDATE OR DELETE ON public.login_roles FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_unit_leaders AFTER INSERT OR UPDATE OR DELETE ON public.unit_leaders FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_services AFTER INSERT OR UPDATE OR DELETE ON public.services FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_attendance_lists AFTER INSERT OR UPDATE OR DELETE ON public.attendance_lists FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_attendance_marks AFTER INSERT OR UPDATE OR DELETE ON public.attendance_marks FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_headcounts AFTER INSERT OR UPDATE OR DELETE ON public.headcounts FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_follow_ups AFTER INSERT OR UPDATE OR DELETE ON public.follow_ups FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_follow_up_notes AFTER INSERT OR UPDATE OR DELETE ON public.follow_up_notes FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_roster_entries AFTER INSERT OR UPDATE OR DELETE ON public.roster_entries FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_events AFTER INSERT OR UPDATE OR DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_event_audiences AFTER INSERT OR UPDATE OR DELETE ON public.event_audiences FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_units AFTER INSERT OR UPDATE OR DELETE ON public.units FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_departments AFTER INSERT OR UPDATE OR DELETE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER trg_audit_settings AFTER INSERT OR UPDATE OR DELETE ON public.settings FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
