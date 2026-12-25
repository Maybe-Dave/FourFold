-- Stage 9: notifications engine
--
-- The notifications outbox table, its indexes, RLS and the own-row read policy
-- were all created in Stage 2 (schema) and Stage 4 (policies). This migration
-- adds the logic that fills the outbox and the functions the app and the
-- delivery worker use to read and update it.
--
-- Design: one idempotent generator, public.notifications_generate(), does every
-- kind of enqueue as a set-based INSERT ... ON CONFLICT (dedupe_key) DO NOTHING.
-- A scheduler calls it every few minutes; running it again is always safe. Each
-- row carries send_at (when it is due) and an email_status/push_status pair; a
-- separate delivery worker (Stage 9b) picks due rows and sends them. The in-app
-- feed shows a login its own rows whose send_at has passed.

-- ---------------------------------------------------------------------------
-- Generator: fills the outbox from current state. Idempotent via dedupe_key.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notifications_generate(p_now timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now   timestamptz := p_now;
  v_today date        := (p_now AT TIME ZONE 'Africa/Lagos')::date;
  v_total integer     := 0;
  v_n     integer;
BEGIN
  -- Only an end user who is a super admin may trigger a run by hand. The
  -- scheduler / delivery worker calls with the service role, which has no
  -- auth.uid(), and is always allowed.
  IF (SELECT auth.uid()) IS NOT NULL AND NOT (SELECT private.has_role('super_admin')) THEN
    RAISE EXCEPTION 'Only a super admin may run the notification generator.'
      USING ERRCODE = '42501';
  END IF;

  -- (a) Pending approvals -> every active editor and super admin, for each
  --     attendance list that has been submitted and is waiting for approval.
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT l.id,
         'pending_approval',
         'Approval needed',
         pg_catalog.format('The %s list for %s (%s) is waiting for approval.',
                al.service_group, s.name, to_char(s.service_date, 'FMDay, DD Mon YYYY')),
         '/attendance',
         coalesce(al.submitted_at, v_now),
         pg_catalog.format('pending_approval:%s:%s', al.id, l.id)
    FROM public.attendance_lists al
    JOIN public.services s ON s.id = al.service_id
    JOIN public.logins l   ON l.branch_id = s.branch_id AND l.active
   WHERE al.status = 'submitted'
     AND EXISTS (SELECT 1 FROM public.login_roles lr
                  WHERE lr.login_id = l.id AND lr.role IN ('editor', 'super_admin'))
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- (b) Taker assignment -> the assigned taker, for an upcoming list that is
  --     not yet approved.
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT al.taker_id,
         'taker_assignment',
         'You are assigned',
         pg_catalog.format('You are the attendance taker for the %s %s on %s.',
                al.service_group, s.name, to_char(s.service_date, 'FMDay, DD Mon YYYY')),
         '/attendance',
         coalesce(al.assigned_at, v_now),
         pg_catalog.format('taker_assignment:%s:%s', al.id, al.taker_id)
    FROM public.attendance_lists al
    JOIN public.services s ON s.id = al.service_id
    JOIN public.logins l   ON l.id = al.taker_id AND l.active
   WHERE al.taker_id IS NOT NULL
     AND al.status IN ('open', 'confirmed')
     AND s.service_date >= v_today
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- (c) Absentees -> welfare, for each approved Sunday list. Due alert_delay_hours
  --     after approval.
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT l.id,
         'absentees',
         pg_catalog.format('Absentees — %s, %s', al.service_group, to_char(s.service_date, 'FMDay DD Mon')),
         pg_catalog.format('%s people were absent from the %s list on %s. See welfare follow-ups.',
                (SELECT count(*) FROM public.attendance_marks m
                  WHERE m.list_id = al.id AND NOT m.present),
                al.service_group, to_char(s.service_date, 'FMDay, DD Mon YYYY')),
         '/welfare',
         al.approved_at + make_interval(hours => st.alert_delay_hours),
         pg_catalog.format('absentees:%s:welfare:%s', al.id, l.id)
    FROM public.attendance_lists al
    JOIN public.services s  ON s.id = al.service_id AND s.kind = 'sunday'
    JOIN public.settings st ON st.branch_id = s.branch_id
    JOIN public.logins l    ON l.branch_id = s.branch_id AND l.active
   WHERE al.status = 'approved' AND al.approved_at IS NOT NULL
     AND al.approved_at >= v_now - interval '10 days'
     AND EXISTS (SELECT 1 FROM public.login_roles lr
                  WHERE lr.login_id = l.id AND lr.role = 'welfare')
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- (c2) Absentees -> the leaders of each unit that had an absent member in an
  --      approved Sunday list.
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT ll.id,
         'absentees',
         pg_catalog.format('Absentees in %s', u.name),
         pg_catalog.format('%s member(s) of %s were absent on %s.',
                (SELECT count(*) FROM public.attendance_marks m
                   JOIN public.members mem ON mem.id = m.member_id
                  WHERE m.list_id = al.id AND NOT m.present AND mem.unit_id = u.id),
                u.name, to_char(s.service_date, 'FMDay, DD Mon YYYY')),
         NULL,
         al.approved_at + make_interval(hours => st.alert_delay_hours),
         pg_catalog.format('absentees:%s:unit:%s:%s', al.id, u.id, ll.id)
    FROM public.attendance_lists al
    JOIN public.services s      ON s.id = al.service_id AND s.kind = 'sunday'
    JOIN public.settings st     ON st.branch_id = s.branch_id
    JOIN public.units u         ON u.branch_id = s.branch_id
    JOIN public.unit_leaders ul ON ul.unit_id = u.id
    JOIN public.logins ll       ON ll.id = ul.login_id AND ll.active
   WHERE al.status = 'approved' AND al.approved_at IS NOT NULL
     AND al.approved_at >= v_now - interval '10 days'
     AND EXISTS (SELECT 1 FROM public.attendance_marks m
                   JOIN public.members mem ON mem.id = m.member_id
                  WHERE m.list_id = al.id AND NOT m.present AND mem.unit_id = u.id)
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- (d) Events -> the audience of each upcoming, not-cancelled event.
  --     Announce (for events created recently) and a reminder the day before.
  WITH aud AS (
    SELECT e.id AS event_id, e.title, e.place, e.starts_at, e.created_at, l.id AS login_id
      FROM public.events e
      JOIN public.logins l ON l.branch_id = e.branch_id AND l.active
     WHERE e.cancelled_at IS NULL
       AND e.starts_at >= v_now
       AND (
         e.for_everyone
         OR EXISTS (
           SELECT 1
             FROM public.event_audiences ea
             JOIN public.members mem ON mem.id = l.member_id
             LEFT JOIN public.member_departments md ON md.member_id = mem.id
            WHERE ea.event_id = e.id
              AND ( (ea.unit_id IS NOT NULL AND ea.unit_id = mem.unit_id)
                 OR (ea.department_id IS NOT NULL AND ea.department_id = md.department_id) )
         )
       )
  )
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT aud.login_id,
         'event',
         pg_catalog.format('New event: %s', aud.title),
         pg_catalog.format('%s on %s%s.', aud.title,
                to_char(aud.starts_at AT TIME ZONE 'Africa/Lagos', 'FMDay, DD Mon YYYY at FMHH12:MI am'),
                coalesce(' — ' || aud.place, '')),
         '/events',
         aud.created_at,
         pg_catalog.format('event_announce:%s:%s', aud.event_id, aud.login_id)
    FROM aud
   WHERE aud.created_at >= v_now - interval '14 days'
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  WITH aud AS (
    SELECT e.id AS event_id, e.title, e.place, e.starts_at, l.id AS login_id
      FROM public.events e
      JOIN public.logins l ON l.branch_id = e.branch_id AND l.active
     WHERE e.cancelled_at IS NULL
       AND e.starts_at >= v_now
       AND (
         e.for_everyone
         OR EXISTS (
           SELECT 1
             FROM public.event_audiences ea
             JOIN public.members mem ON mem.id = l.member_id
             LEFT JOIN public.member_departments md ON md.member_id = mem.id
            WHERE ea.event_id = e.id
              AND ( (ea.unit_id IS NOT NULL AND ea.unit_id = mem.unit_id)
                 OR (ea.department_id IS NOT NULL AND ea.department_id = md.department_id) )
         )
       )
  )
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT aud.login_id,
         'event',
         pg_catalog.format('Tomorrow: %s', aud.title),
         pg_catalog.format('%s is on %s%s.', aud.title,
                to_char(aud.starts_at AT TIME ZONE 'Africa/Lagos', 'FMDay, DD Mon YYYY at FMHH12:MI am'),
                coalesce(' — ' || aud.place, '')),
         '/events',
         aud.starts_at - interval '1 day',
         pg_catalog.format('event_reminder:%s:%s', aud.event_id, aud.login_id)
    FROM aud
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- (d2) Cancel still-pending event notifications for events that were cancelled.
  UPDATE public.notifications n
     SET email_status = CASE WHEN n.email_status = 'pending' THEN 'cancelled'::public.delivery_status ELSE n.email_status END,
         push_status  = CASE WHEN n.push_status  = 'pending' THEN 'cancelled'::public.delivery_status ELSE n.push_status END
    FROM public.events e
   WHERE e.cancelled_at IS NOT NULL
     AND n.kind = 'event'
     AND (n.email_status = 'pending' OR n.push_status = 'pending')
     AND ( n.dedupe_key = pg_catalog.format('event_announce:%s:%s', e.id, n.recipient_login_id)
        OR n.dedupe_key = pg_catalog.format('event_reminder:%s:%s', e.id, n.recipient_login_id) );

  -- (e) Duty reminders -> the rostered login, three days before and that morning
  --     (07:00 Lagos), for services in the next month.
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT re.login_id,
         'duty_reminder',
         'Duty reminder',
         pg_catalog.format('You have %s at the %s on %s.', a.name, s.name,
                to_char(s.service_date, 'FMDay, DD Mon YYYY')),
         '/roster',
         ((s.service_date - 3) + time '07:00') AT TIME ZONE 'Africa/Lagos',
         pg_catalog.format('duty3:%s', re.id)
    FROM public.roster_entries re
    JOIN public.services s   ON s.id = re.service_id
    JOIN public.activities a ON a.id = re.activity_id
    JOIN public.logins l     ON l.id = re.login_id AND l.active
   WHERE s.service_date >= v_today AND s.service_date <= v_today + 31
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT re.login_id,
         'duty_reminder',
         'Duty today',
         pg_catalog.format('You have %s at the %s today.', a.name, s.name),
         '/roster',
         (s.service_date + time '07:00') AT TIME ZONE 'Africa/Lagos',
         pg_catalog.format('dutyAM:%s', re.id)
    FROM public.roster_entries re
    JOIN public.services s   ON s.id = re.service_id
    JOIN public.activities a ON a.id = re.activity_id
    JOIN public.logins l     ON l.id = re.login_id AND l.active
   WHERE s.service_date >= v_today AND s.service_date <= v_today + 31
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- (f) Birthdays -> welfare and the member's unit leaders, 07:00 Lagos today.
  WITH bdays AS (
    SELECT mem.id AS member_id, mem.full_name, mem.unit_id, mem.branch_id
      FROM public.members mem
     WHERE mem.status <> 'inactive' AND mem.birthday IS NOT NULL
       AND pg_catalog.date_part('month', mem.birthday) = pg_catalog.date_part('month', v_today)
       AND pg_catalog.date_part('day',   mem.birthday) = pg_catalog.date_part('day',   v_today)
  ),
  recips AS (
    SELECT b.member_id, b.full_name, b.unit_id, l.id AS login_id
      FROM bdays b
      JOIN public.logins l ON l.branch_id = b.branch_id AND l.active
     WHERE EXISTS (SELECT 1 FROM public.login_roles lr
                    WHERE lr.login_id = l.id AND lr.role = 'welfare')
    UNION
    SELECT b.member_id, b.full_name, b.unit_id, l.id
      FROM bdays b
      JOIN public.unit_leaders ul ON ul.unit_id = b.unit_id
      JOIN public.logins l        ON l.id = ul.login_id AND l.active
  )
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT recips.login_id,
         'special_date',
         pg_catalog.format('Birthday today: %s', recips.full_name),
         pg_catalog.format('%s has a birthday today.', recips.full_name),
         NULL,
         (v_today + time '07:00') AT TIME ZONE 'Africa/Lagos',
         pg_catalog.format('bday:%s:%s:%s', recips.member_id, to_char(v_today, 'YYYY'), recips.login_id)
    FROM recips
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  -- (f2) Anniversaries and other special dates -> welfare and the member's
  --      unit leaders, 07:00 Lagos today.
  WITH sdays AS (
    SELECT sd.id AS special_date_id, sd.label, mem.id AS member_id, mem.full_name,
           mem.unit_id, mem.branch_id
      FROM public.special_dates sd
      JOIN public.members mem ON mem.id = sd.member_id
     WHERE mem.status <> 'inactive'
       AND pg_catalog.date_part('month', sd.date) = pg_catalog.date_part('month', v_today)
       AND pg_catalog.date_part('day',   sd.date) = pg_catalog.date_part('day',   v_today)
  ),
  recips AS (
    SELECT sd.special_date_id, sd.label, sd.full_name, l.id AS login_id
      FROM sdays sd
      JOIN public.logins l ON l.branch_id = sd.branch_id AND l.active
     WHERE EXISTS (SELECT 1 FROM public.login_roles lr
                    WHERE lr.login_id = l.id AND lr.role = 'welfare')
    UNION
    SELECT sd.special_date_id, sd.label, sd.full_name, l.id
      FROM sdays sd
      JOIN public.unit_leaders ul ON ul.unit_id = sd.unit_id
      JOIN public.logins l        ON l.id = ul.login_id AND l.active
  )
  INSERT INTO public.notifications
    (recipient_login_id, kind, title, body, link, send_at, dedupe_key)
  SELECT recips.login_id,
         'special_date',
         pg_catalog.format('%s today: %s', recips.label, recips.full_name),
         pg_catalog.format('%s — %s today.', recips.full_name, recips.label),
         NULL,
         (v_today + time '07:00') AT TIME ZONE 'Africa/Lagos',
         pg_catalog.format('anniv:%s:%s:%s', recips.special_date_id, to_char(v_today, 'YYYY'), recips.login_id)
    FROM recips
  ON CONFLICT (dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;

  RETURN jsonb_build_object('code', 'ok', 'enqueued', v_total, 'at', v_now);
END;
$$;

-- ---------------------------------------------------------------------------
-- In-app feed: a login reads and clears its own notifications.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notifications_for_me(p_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid,
  kind public.notification_kind,
  title text,
  body text,
  link text,
  send_at timestamptz,
  read_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT n.id, n.kind, n.title, n.body, n.link, n.send_at, n.read_at
    FROM public.notifications n
   WHERE n.recipient_login_id = (SELECT auth.uid())
     AND (SELECT private.is_active_login())
     AND n.send_at <= now()
   ORDER BY n.send_at DESC, n.id DESC
   LIMIT greatest(1, least(coalesce(p_limit, 50), 200));
$$;

CREATE OR REPLACE FUNCTION public.notifications_unread_count()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*)::integer
    FROM public.notifications n
   WHERE n.recipient_login_id = (SELECT auth.uid())
     AND (SELECT private.is_active_login())
     AND n.read_at IS NULL
     AND n.send_at <= now();
$$;

CREATE OR REPLACE FUNCTION public.notifications_mark_read(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (SELECT private.is_active_login()) THEN
    RAISE EXCEPTION 'You are not an active login.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.notifications
     SET read_at = coalesce(read_at, now())
   WHERE id = p_id
     AND recipient_login_id = (SELECT auth.uid());
  RETURN jsonb_build_object('code', 'ok');
END;
$$;

CREATE OR REPLACE FUNCTION public.notifications_mark_all_read()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (SELECT private.is_active_login()) THEN
    RAISE EXCEPTION 'You are not an active login.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.notifications
     SET read_at = now()
   WHERE recipient_login_id = (SELECT auth.uid())
     AND read_at IS NULL
     AND send_at <= now();
  RETURN jsonb_build_object('code', 'ok');
END;
$$;

-- ---------------------------------------------------------------------------
-- Delivery worker (service role only): read due rows and record the outcome.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notifications_due(p_channel text, p_limit integer DEFAULT 100)
RETURNS TABLE (
  id uuid,
  kind public.notification_kind,
  title text,
  body text,
  link text,
  recipient_login_id uuid,
  email text,
  full_name text,
  send_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT n.id, n.kind, n.title, n.body, n.link, n.recipient_login_id,
         l.email, l.full_name, n.send_at
    FROM public.notifications n
    JOIN public.logins l ON l.id = n.recipient_login_id AND l.active
   WHERE n.send_at <= now()
     AND ( (p_channel = 'email' AND n.email_status = 'pending')
        OR (p_channel = 'push'  AND n.push_status  = 'pending') )
   ORDER BY n.send_at
   LIMIT greatest(1, least(coalesce(p_limit, 100), 500));
$$;

CREATE OR REPLACE FUNCTION public.notifications_push_targets(p_login_id uuid)
RETURNS TABLE (endpoint text, p256dh text, auth text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT ps.endpoint, ps.p256dh, ps.auth
    FROM public.push_subscriptions ps
   WHERE ps.login_id = p_login_id;
$$;

CREATE OR REPLACE FUNCTION public.notifications_mark_delivered(
  p_id uuid,
  p_channel text,
  p_status public.delivery_status,
  p_error text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Service-role / scheduler context only (no end-user uid).
  IF (SELECT auth.uid()) IS NOT NULL THEN
    RAISE EXCEPTION 'Only the delivery worker may mark notifications delivered.'
      USING ERRCODE = '42501';
  END IF;
  IF p_channel NOT IN ('email', 'push') THEN
    RAISE EXCEPTION 'Unknown channel %.', p_channel USING ERRCODE = '22023';
  END IF;
  UPDATE public.notifications n
     SET email_status = CASE WHEN p_channel = 'email' THEN p_status ELSE n.email_status END,
         push_status  = CASE WHEN p_channel = 'push'  THEN p_status ELSE n.push_status  END,
         attempts = n.attempts + 1
   WHERE n.id = p_id;
  RETURN jsonb_build_object('code', 'ok');
END;
$$;

-- ---------------------------------------------------------------------------
-- Grants. Automatic grants are off, so each function is revoked from every role
-- and then granted narrowly.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.notifications_generate(timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notifications_for_me(integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notifications_unread_count() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notifications_mark_read(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notifications_mark_all_read() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notifications_due(text, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notifications_push_targets(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notifications_mark_delivered(uuid, text, public.delivery_status, text) FROM PUBLIC, anon, authenticated, service_role;

-- The scheduler runs the generator as the service role; a super admin may also
-- trigger a run by hand (guarded inside the function).
GRANT EXECUTE ON FUNCTION public.notifications_generate(timestamptz) TO authenticated, service_role;

-- Any active login reads and clears its own notifications.
GRANT EXECUTE ON FUNCTION public.notifications_for_me(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notifications_unread_count() TO authenticated;
GRANT EXECUTE ON FUNCTION public.notifications_mark_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notifications_mark_all_read() TO authenticated;

-- The delivery worker reads due rows and records outcomes as the service role.
GRANT EXECUTE ON FUNCTION public.notifications_due(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.notifications_push_targets(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.notifications_mark_delivered(uuid, text, public.delivery_status, text) TO service_role;
