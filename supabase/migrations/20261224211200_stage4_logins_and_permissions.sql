-- FourFold Stage 4: login management and explicit authenticated permissions.

CREATE SCHEMA private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_active_login()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.logins AS l
     WHERE l.id = (SELECT auth.uid())
       AND l.active
  );
$$;

CREATE OR REPLACE FUNCTION private.has_role(p_role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.logins AS l
      JOIN public.login_roles AS lr ON lr.login_id = l.id
     WHERE l.id = (SELECT auth.uid())
       AND l.active
       AND lr.role = p_role
  );
$$;

CREATE OR REPLACE FUNCTION private.is_unit_leader_for_member(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.logins AS l
      JOIN public.unit_leaders AS ul ON ul.login_id = l.id
      JOIN public.members AS m ON m.unit_id = ul.unit_id
     WHERE l.id = (SELECT auth.uid())
       AND l.active
       AND m.id = p_member_id
  );
$$;

CREATE OR REPLACE FUNCTION private.assert_active_super_admin()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role('super_admin'::public.app_role) THEN
    RAISE EXCEPTION 'An active super admin is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.is_active_login() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.has_role(public.app_role) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.is_unit_leader_for_member(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.assert_active_super_admin() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_active_login() TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_role(public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_unit_leader_for_member(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.lock_super_admin_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(74190231, 4);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private.prevent_last_active_super_admin_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_remaining integer;
  v_removes_super_admin_role boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'logins' THEN
    IF OLD.active AND NOT NEW.active AND EXISTS (
      SELECT 1
        FROM public.login_roles AS lr
       WHERE lr.login_id = OLD.id
         AND lr.role = 'super_admin'
    ) THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(74190231, 4);
      SELECT count(*)::integer
        INTO v_remaining
        FROM public.logins AS l
        JOIN public.login_roles AS lr ON lr.login_id = l.id
       WHERE l.active
         AND l.id <> OLD.id
         AND lr.role = 'super_admin';

      IF v_remaining = 0 THEN
        RAISE EXCEPTION 'The last active super admin cannot be switched off'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_removes_super_admin_role := true;
  ELSE
    v_removes_super_admin_role :=
      NEW.role IS DISTINCT FROM OLD.role OR NEW.login_id IS DISTINCT FROM OLD.login_id;
  END IF;

  IF OLD.role = 'super_admin' AND EXISTS (
       SELECT 1
         FROM public.logins AS l
        WHERE l.id = OLD.login_id
          AND l.active
     ) THEN
    IF v_removes_super_admin_role THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(74190231, 4);
      SELECT count(*)::integer
        INTO v_remaining
        FROM public.logins AS l
        JOIN public.login_roles AS lr ON lr.login_id = l.id
       WHERE l.active
         AND l.id <> OLD.login_id
         AND lr.role = 'super_admin';

      IF v_remaining = 0 THEN
        RAISE EXCEPTION 'The last active super admin cannot lose the super_admin role'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.prevent_login_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Logins cannot be deleted; switch the login off instead'
    USING ERRCODE = 'check_violation';
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION private.lock_super_admin_changes() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.prevent_last_active_super_admin_change() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.prevent_login_delete() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_lock_login_active_changes
  BEFORE UPDATE OF active ON public.logins
  FOR EACH STATEMENT
  EXECUTE FUNCTION private.lock_super_admin_changes();

CREATE TRIGGER trg_lock_login_role_changes
  BEFORE INSERT OR UPDATE OR DELETE ON public.login_roles
  FOR EACH STATEMENT
  EXECUTE FUNCTION private.lock_super_admin_changes();

CREATE TRIGGER trg_logins_protect_last_super_admin
  BEFORE UPDATE OF active ON public.logins
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_last_active_super_admin_change();

CREATE TRIGGER trg_login_roles_protect_last_super_admin
  BEFORE UPDATE OR DELETE ON public.login_roles
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_last_active_super_admin_change();

CREATE TRIGGER trg_logins_never_delete
  BEFORE DELETE ON public.logins
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_login_delete();

CREATE UNIQUE INDEX logins_lower_email_uidx ON public.logins (lower(email));

CREATE OR REPLACE FUNCTION public.admin_list_logins()
RETURNS TABLE (
  login_id uuid,
  branch_id uuid,
  full_name text,
  email text,
  member_id uuid,
  active boolean,
  roles public.app_role[],
  unit_ids uuid[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.assert_active_super_admin();

  RETURN QUERY
  SELECT
    l.id,
    l.branch_id,
    l.full_name,
    l.email,
    l.member_id,
    l.active,
    ARRAY(
      SELECT lr.role
        FROM public.login_roles AS lr
       WHERE lr.login_id = l.id
       ORDER BY lr.role::text
    ),
    ARRAY(
      SELECT ul.unit_id
        FROM public.unit_leaders AS ul
       WHERE ul.login_id = l.id
       ORDER BY ul.unit_id
    )
  FROM public.logins AS l
  ORDER BY lower(l.full_name), l.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_save_login(
  p_login_id uuid,
  p_branch_id uuid,
  p_full_name text,
  p_email text,
  p_member_id uuid,
  p_roles public.app_role[],
  p_unit_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.assert_active_super_admin();

  IF p_login_id IS NULL OR NULLIF(btrim(p_full_name), '') IS NULL OR NULLIF(btrim(p_email), '') IS NULL THEN
    RAISE EXCEPTION 'Login ID, name, and email are required'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO public.logins (id, branch_id, full_name, email, member_id, active)
  VALUES (p_login_id, p_branch_id, btrim(p_full_name), lower(btrim(p_email)), p_member_id, true)
  ON CONFLICT (id) DO UPDATE
    SET branch_id = EXCLUDED.branch_id,
        full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        member_id = EXCLUDED.member_id;

  DELETE FROM public.login_roles AS lr
   WHERE lr.login_id = p_login_id
     AND NOT (lr.role = ANY(COALESCE(p_roles, ARRAY[]::public.app_role[])));

  INSERT INTO public.login_roles (login_id, role)
  SELECT p_login_id, role_value
    FROM unnest(COALESCE(p_roles, ARRAY[]::public.app_role[])) AS role_value
  ON CONFLICT (login_id, role) DO NOTHING;

  DELETE FROM public.unit_leaders AS ul
   WHERE ul.login_id = p_login_id
     AND NOT (ul.unit_id = ANY(COALESCE(p_unit_ids, ARRAY[]::uuid[])));

  INSERT INTO public.unit_leaders (login_id, unit_id)
  SELECT p_login_id, unit_id_value
    FROM unnest(COALESCE(p_unit_ids, ARRAY[]::uuid[])) AS unit_id_value
  ON CONFLICT (login_id, unit_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_login_active(
  p_login_id uuid,
  p_active boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.assert_active_super_admin();

  UPDATE public.logins
     SET active = p_active
   WHERE id = p_login_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Login % does not exist', p_login_id
      USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_logins() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_save_login(uuid, uuid, text, text, uuid, public.app_role[], uuid[]) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_set_login_active(uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_logins() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_login(uuid, uuid, text, text, uuid, public.app_role[], uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_login_active(uuid, boolean) TO authenticated;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT ON TABLE
  public.branches,
  public.settings,
  public.units,
  public.departments,
  public.members,
  public.member_departments,
  public.titles,
  public.special_dates,
  public.services,
  public.attendance_lists,
  public.headcounts,
  public.activities,
  public.roster_entries,
  public.events,
  public.event_audiences
TO authenticated;

GRANT SELECT ON TABLE
  public.attendance_marks,
  public.login_roles,
  public.unit_leaders,
  public.registrations,
  public.absence_suggestions,
  public.follow_ups,
  public.follow_up_notes,
  public.audit_log,
  public.notifications,
  public.push_subscriptions
TO authenticated;

GRANT SELECT (id, full_name, member_id, active)
  ON TABLE public.logins TO authenticated;

GRANT INSERT, UPDATE ON TABLE
  public.members,
  public.special_dates,
  public.titles,
  public.activities,
  public.services,
  public.roster_entries,
  public.events
TO authenticated;

GRANT INSERT, DELETE ON TABLE
  public.member_departments,
  public.event_audiences
TO authenticated;

GRANT INSERT, UPDATE ON TABLE public.headcounts TO authenticated;

GRANT INSERT, UPDATE ON TABLE
  public.units,
  public.departments,
  public.settings
TO authenticated;

GRANT INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;

CREATE POLICY active_login_read_branches ON public.branches FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY active_login_read_settings ON public.settings FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY active_login_read_units ON public.units FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY active_login_read_departments ON public.departments FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY active_login_read_members ON public.members FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_members ON public.members FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_update_members ON public.members FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_member_departments ON public.member_departments FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_member_departments ON public.member_departments FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_delete_member_departments ON public.member_departments FOR DELETE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_titles ON public.titles FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_titles ON public.titles FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_update_titles ON public.titles FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_special_dates ON public.special_dates FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_special_dates ON public.special_dates FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_update_special_dates ON public.special_dates FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY editor_read_registrations ON public.registrations FOR SELECT TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_logins ON public.logins FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));

CREATE POLICY own_login_roles_or_admin_read ON public.login_roles FOR SELECT TO authenticated
  USING (
    (SELECT private.is_active_login())
    AND (
      login_id = (SELECT auth.uid())
      OR (SELECT private.has_role('editor'::public.app_role))
      OR (SELECT private.has_role('super_admin'::public.app_role))
    )
  );

CREATE POLICY own_unit_leaders_or_admin_read ON public.unit_leaders FOR SELECT TO authenticated
  USING (
    (SELECT private.is_active_login())
    AND (
      login_id = (SELECT auth.uid())
      OR (SELECT private.has_role('editor'::public.app_role))
      OR (SELECT private.has_role('super_admin'::public.app_role))
    )
  );

CREATE POLICY super_admin_read_audit_log ON public.audit_log FOR SELECT TO authenticated
  USING ((SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_services ON public.services FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_services ON public.services FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_update_services ON public.services FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_attendance_lists ON public.attendance_lists FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));

CREATE POLICY active_login_read_attendance_marks ON public.attendance_marks FOR SELECT TO authenticated
  USING (
    (SELECT private.is_active_login())
    AND EXISTS (
      SELECT 1
        FROM public.attendance_lists AS al
       WHERE al.id = list_id
         AND (
           al.status = 'approved'
           OR al.taker_id = (SELECT auth.uid())
           OR (SELECT private.has_role('editor'::public.app_role))
           OR (SELECT private.has_role('super_admin'::public.app_role))
         )
    )
  );

CREATE POLICY active_login_read_headcounts ON public.headcounts FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY authorized_insert_headcounts ON public.headcounts FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.has_role('attendance_taker'::public.app_role))
    OR (SELECT private.has_role('editor'::public.app_role))
    OR (SELECT private.has_role('super_admin'::public.app_role))
  );
CREATE POLICY authorized_update_headcounts ON public.headcounts FOR UPDATE TO authenticated
  USING (
    (SELECT private.has_role('attendance_taker'::public.app_role))
    OR (SELECT private.has_role('editor'::public.app_role))
    OR (SELECT private.has_role('super_admin'::public.app_role))
  )
  WITH CHECK (
    (SELECT private.has_role('attendance_taker'::public.app_role))
    OR (SELECT private.has_role('editor'::public.app_role))
    OR (SELECT private.has_role('super_admin'::public.app_role))
  );

CREATE POLICY welfare_or_unit_leader_read_absence_suggestions ON public.absence_suggestions FOR SELECT TO authenticated
  USING (
    (SELECT private.is_active_login())
    AND (
      (SELECT private.has_role('welfare'::public.app_role))
      OR (SELECT private.has_role('super_admin'::public.app_role))
      OR private.is_unit_leader_for_member(member_id)
    )
  );

CREATE POLICY welfare_or_unit_leader_read_follow_ups ON public.follow_ups FOR SELECT TO authenticated
  USING (
    (SELECT private.is_active_login())
    AND (
      (SELECT private.has_role('welfare'::public.app_role))
      OR (SELECT private.has_role('super_admin'::public.app_role))
      OR private.is_unit_leader_for_member(member_id)
    )
  );

CREATE POLICY welfare_read_follow_up_notes ON public.follow_up_notes FOR SELECT TO authenticated
  USING (
    (SELECT private.has_role('welfare'::public.app_role))
    OR (SELECT private.has_role('super_admin'::public.app_role))
  );

CREATE POLICY active_login_read_activities ON public.activities FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_activities ON public.activities FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_update_activities ON public.activities FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_roster_entries ON public.roster_entries FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_roster_entries ON public.roster_entries FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_update_roster_entries ON public.roster_entries FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_events ON public.events FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_events ON public.events FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_update_events ON public.events FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY active_login_read_event_audiences ON public.event_audiences FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()));
CREATE POLICY editor_insert_event_audiences ON public.event_audiences FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY editor_delete_event_audiences ON public.event_audiences FOR DELETE TO authenticated
  USING ((SELECT private.has_role('editor'::public.app_role)) OR (SELECT private.has_role('super_admin'::public.app_role)));

CREATE POLICY own_notifications_read ON public.notifications FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()) AND recipient_login_id = (SELECT auth.uid()));

CREATE POLICY own_push_subscriptions_read ON public.push_subscriptions FOR SELECT TO authenticated
  USING ((SELECT private.is_active_login()) AND login_id = (SELECT auth.uid()));
CREATE POLICY own_push_subscriptions_insert ON public.push_subscriptions FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.is_active_login()) AND login_id = (SELECT auth.uid()));
CREATE POLICY own_push_subscriptions_update ON public.push_subscriptions FOR UPDATE TO authenticated
  USING ((SELECT private.is_active_login()) AND login_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT private.is_active_login()) AND login_id = (SELECT auth.uid()));
CREATE POLICY own_push_subscriptions_delete ON public.push_subscriptions FOR DELETE TO authenticated
  USING ((SELECT private.is_active_login()) AND login_id = (SELECT auth.uid()));

CREATE POLICY super_admin_manage_units ON public.units FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY super_admin_update_units ON public.units FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY super_admin_manage_departments ON public.departments FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY super_admin_update_departments ON public.departments FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY super_admin_manage_settings ON public.settings FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_role('super_admin'::public.app_role)));
CREATE POLICY super_admin_update_settings ON public.settings FOR UPDATE TO authenticated
  USING ((SELECT private.has_role('super_admin'::public.app_role)))
  WITH CHECK ((SELECT private.has_role('super_admin'::public.app_role)));
