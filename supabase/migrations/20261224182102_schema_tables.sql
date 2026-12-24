-- FourFold Stage 2: Core schema (26 tables), constraints, indexes, updated_at triggers, and RLS.
-- Row Level Security is enabled on every table with zero policies until Stage 4.

-- ============================================================
-- Church setup (1-4)
-- ============================================================

CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL UNIQUE REFERENCES public.branches(id) ON DELETE RESTRICT,
  timezone text NOT NULL DEFAULT 'Africa/Lagos' CHECK (btrim(timezone) <> ''),
  regular_window integer NOT NULL DEFAULT 8 CHECK (regular_window > 0),
  regular_min_attended integer NOT NULL DEFAULT 6 CHECK (regular_min_attended >= 0),
  urgent_missed integer NOT NULL DEFAULT 3 CHECK (urgent_missed > 0),
  check_in_missed integer NOT NULL DEFAULT 2 CHECK (check_in_missed > 0),
  slipping_window integer NOT NULL DEFAULT 4 CHECK (slipping_window > 0),
  slipping_missed integer NOT NULL DEFAULT 3 CHECK (slipping_missed > 0),
  long_absent_missed integer NOT NULL DEFAULT 8 CHECK (long_absent_missed > 0),
  max_suggestions integer NOT NULL DEFAULT 10 CHECK (max_suggestions > 0),
  rest_days integer NOT NULL DEFAULT 14 CHECK (rest_days >= 0),
  first_timer_streak integer NOT NULL DEFAULT 3 CHECK (first_timer_streak > 0),
  alert_delay_hours integer NOT NULL DEFAULT 24 CHECK (alert_delay_hours >= 0),
  short_history_min_sundays integer NOT NULL DEFAULT 4 CHECK (short_history_min_sundays > 0),
  short_history_min_percent integer NOT NULL DEFAULT 75 CHECK (short_history_min_percent BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (btrim(name) <> ''),
  service_group public.service_group NOT NULL,
  required_gender public.gender_type,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX units_branch_lower_name_idx
  ON public.units (branch_id, lower(btrim(name)));

CREATE TABLE public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (btrim(name) <> ''),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX departments_branch_lower_name_idx
  ON public.departments (branch_id, lower(btrim(name)));

-- ============================================================
-- People (5-8) + Services & Logins needed by registrations
-- ============================================================

CREATE TABLE public.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{6,14}$'),
  phone_owner public.phone_owner_type NOT NULL DEFAULT 'self',
  gender public.gender_type NOT NULL,
  birthday date,
  address text,
  email text,
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  status public.member_status NOT NULL DEFAULT 'first_timer',
  inactive_reason public.inactive_reason_type,
  first_visit_on date,
  became_member_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT members_inactive_reason_check CHECK (
    (status = 'inactive' AND inactive_reason IS NOT NULL)
    OR (status <> 'inactive' AND inactive_reason IS NULL)
  )
);

CREATE INDEX members_branch_id_idx ON public.members (branch_id);
CREATE INDEX members_unit_id_idx ON public.members (unit_id);
CREATE INDEX members_status_idx ON public.members (status);
CREATE INDEX members_phone_idx ON public.members (phone);
CREATE INDEX members_lower_full_name_idx ON public.members (lower(full_name));

CREATE TABLE public.member_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT member_departments_unique_pair UNIQUE (member_id, department_id)
);

CREATE INDEX member_departments_department_id_idx ON public.member_departments (department_id);

CREATE TABLE public.titles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (btrim(name) <> ''),
  level public.title_level NOT NULL DEFAULT 'other',
  department_id uuid REFERENCES public.departments(id) ON DELETE RESTRICT,
  unit_id uuid REFERENCES public.units(id) ON DELETE RESTRICT,
  starts_on date NOT NULL,
  ends_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT titles_department_or_unit_not_both CHECK (num_nonnulls(department_id, unit_id) <= 1),
  CONSTRAINT titles_ends_on_after_starts_on CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE INDEX titles_member_id_idx ON public.titles (member_id);
CREATE INDEX titles_department_id_idx ON public.titles (department_id);
CREATE INDEX titles_unit_id_idx ON public.titles (unit_id);

CREATE TABLE public.special_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  kind public.special_date_kind NOT NULL,
  label text NOT NULL CHECK (btrim(label) <> ''),
  date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX special_dates_member_id_idx ON public.special_dates (member_id);
CREATE INDEX special_dates_date_idx ON public.special_dates (date);

CREATE TABLE public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  kind public.service_kind NOT NULL,
  service_date date NOT NULL,
  start_time time,
  name text NOT NULL CHECK (btrim(name) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT services_sunday_must_be_sunday CHECK (
    kind <> 'sunday' OR EXTRACT(ISODOW FROM service_date) = 7
  )
);

CREATE UNIQUE INDEX services_unique_sunday_per_branch_date_idx
  ON public.services (branch_id, service_date)
  WHERE kind = 'sunday';
CREATE INDEX services_branch_id_idx ON public.services (branch_id);
CREATE INDEX services_service_date_idx ON public.services (service_date);
CREATE INDEX services_kind_idx ON public.services (kind);

-- ============================================================
-- Logins (10-13)
-- ============================================================

CREATE TABLE public.logins (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  email text NOT NULL CHECK (btrim(email) <> ''),
  member_id uuid REFERENCES public.members(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX logins_branch_id_idx ON public.logins (branch_id);
CREATE INDEX logins_member_id_idx ON public.logins (member_id);
CREATE INDEX logins_lower_email_idx ON public.logins (lower(email));

CREATE TABLE public.login_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id uuid NOT NULL REFERENCES public.logins(id) ON DELETE RESTRICT,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT login_roles_unique_pair UNIQUE (login_id, role)
);

CREATE INDEX login_roles_role_idx ON public.login_roles (role);

CREATE TABLE public.unit_leaders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id uuid NOT NULL REFERENCES public.logins(id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unit_leaders_unique_pair UNIQUE (login_id, unit_id)
);

CREATE INDEX unit_leaders_unit_id_idx ON public.unit_leaders (unit_id);

CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name text NOT NULL CHECK (btrim(table_name) <> ''),
  record_id text NOT NULL CHECK (btrim(record_id) <> ''),
  action public.audit_action NOT NULL,
  old_values jsonb,
  new_values jsonb,
  changed_by uuid,
  changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_table_record_idx ON public.audit_log (table_name, record_id);
CREATE INDEX audit_log_changed_by_idx ON public.audit_log (changed_by);
CREATE INDEX audit_log_changed_at_idx ON public.audit_log (changed_at DESC);

-- ============================================================
-- Registrations (9)
-- ============================================================

CREATE TABLE public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  service_group public.service_group NOT NULL,
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{6,14}$'),
  phone_owner public.phone_owner_type NOT NULL DEFAULT 'self',
  gender public.gender_type NOT NULL,
  birthday date,
  address text,
  email text,
  unit_id uuid REFERENCES public.units(id) ON DELETE RESTRICT,
  first_visit_on date,
  submission_id text NOT NULL UNIQUE CHECK (btrim(submission_id) <> ''),
  status public.registration_status NOT NULL DEFAULT 'pending',
  possible_match_member_id uuid REFERENCES public.members(id) ON DELETE RESTRICT,
  created_member_id uuid REFERENCES public.members(id) ON DELETE RESTRICT,
  service_id uuid REFERENCES public.services(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES public.logins(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX registrations_unique_pending_person_idx
  ON public.registrations (
    branch_id,
    lower(regexp_replace(btrim(full_name), '\s+', ' ', 'g')),
    phone,
    birthday,
    service_group
  ) NULLS NOT DISTINCT
  WHERE status = 'pending';

CREATE INDEX registrations_branch_id_idx ON public.registrations (branch_id);
CREATE INDEX registrations_unit_id_idx ON public.registrations (unit_id);
CREATE INDEX registrations_status_idx ON public.registrations (status);
CREATE INDEX registrations_phone_idx ON public.registrations (phone);
CREATE INDEX registrations_possible_match_member_id_idx ON public.registrations (possible_match_member_id);
CREATE INDEX registrations_created_member_id_idx ON public.registrations (created_member_id);
CREATE INDEX registrations_service_id_idx ON public.registrations (service_id);
CREATE INDEX registrations_reviewed_by_idx ON public.registrations (reviewed_by);

-- ============================================================
-- Attendance (15-17)
-- ============================================================

CREATE TABLE public.attendance_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  service_group public.service_group NOT NULL,
  taker_id uuid REFERENCES public.logins(id) ON DELETE RESTRICT,
  status public.attendance_list_status NOT NULL DEFAULT 'open',
  assigned_at timestamptz,
  confirmed_at timestamptz,
  submitted_at timestamptz,
  received_at timestamptz,
  uploaded_late boolean NOT NULL DEFAULT false,
  last_submission_id text,
  approved_by uuid REFERENCES public.logins(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_lists_unique_service_group UNIQUE (service_id, service_group),
  CONSTRAINT attendance_lists_approved_requires_approver CHECK (
    status <> 'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)
  )
);

CREATE INDEX attendance_lists_taker_id_idx ON public.attendance_lists (taker_id);
CREATE INDEX attendance_lists_approved_by_idx ON public.attendance_lists (approved_by);
CREATE INDEX attendance_lists_status_idx ON public.attendance_lists (status);

CREATE TABLE public.attendance_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.attendance_lists(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  present boolean NOT NULL,
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_marks_unique_list_member UNIQUE (list_id, member_id)
);

CREATE INDEX attendance_marks_member_id_idx ON public.attendance_marks (member_id);
CREATE INDEX attendance_marks_unit_id_idx ON public.attendance_marks (unit_id);

CREATE TABLE public.headcounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  service_group public.service_group NOT NULL,
  count integer NOT NULL CHECK (count >= 0),
  entered_by uuid REFERENCES public.logins(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT headcounts_unique_service_group UNIQUE (service_id, service_group)
);

CREATE INDEX headcounts_entered_by_idx ON public.headcounts (entered_by);

-- ============================================================
-- Welfare (18-20)
-- ============================================================

CREATE TABLE public.absence_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.attendance_lists(id) ON DELETE RESTRICT,
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  category public.absence_category NOT NULL,
  missed_in_a_row integer NOT NULL CHECK (missed_in_a_row >= 0),
  attended_before integer NOT NULL CHECK (attended_before >= 0),
  sundays_before integer NOT NULL CHECK (sundays_before >= 0),
  rank integer CHECK (rank IS NULL OR rank >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT absence_suggestions_unique_list_member UNIQUE (list_id, member_id)
);

CREATE INDEX absence_suggestions_member_id_idx ON public.absence_suggestions (member_id);
CREATE INDEX absence_suggestions_category_idx ON public.absence_suggestions (category);

CREATE TABLE public.follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  suggestion_id uuid REFERENCES public.absence_suggestions(id) ON DELETE RESTRICT,
  taken_by uuid REFERENCES public.logins(id) ON DELETE RESTRICT,
  taken_at timestamptz,
  released_at timestamptz,
  result public.follow_up_result,
  contacted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX follow_ups_one_open_per_member_idx
  ON public.follow_ups (member_id)
  WHERE released_at IS NULL AND result IS NULL;

CREATE INDEX follow_ups_member_id_idx ON public.follow_ups (member_id);
CREATE INDEX follow_ups_suggestion_id_idx ON public.follow_ups (suggestion_id);
CREATE INDEX follow_ups_taken_by_idx ON public.follow_ups (taken_by);
CREATE INDEX follow_ups_result_idx ON public.follow_ups (result);

CREATE TABLE public.follow_up_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  follow_up_id uuid NOT NULL REFERENCES public.follow_ups(id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES public.logins(id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (btrim(body) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX follow_up_notes_follow_up_id_idx ON public.follow_up_notes (follow_up_id);
CREATE INDEX follow_up_notes_author_id_idx ON public.follow_up_notes (author_id);

-- ============================================================
-- Roster and events (21-24)
-- ============================================================

CREATE TABLE public.activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (btrim(name) <> ''),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX activities_branch_lower_name_idx
  ON public.activities (branch_id, lower(btrim(name)));

CREATE TABLE public.roster_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  activity_id uuid NOT NULL REFERENCES public.activities(id) ON DELETE RESTRICT,
  login_id uuid NOT NULL REFERENCES public.logins(id) ON DELETE RESTRICT,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT roster_entries_unique_duty UNIQUE (service_id, activity_id, login_id)
);

CREATE INDEX roster_entries_activity_id_idx ON public.roster_entries (activity_id);
CREATE INDEX roster_entries_login_id_idx ON public.roster_entries (login_id);

CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (btrim(title) <> ''),
  details text,
  place text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  for_everyone boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.logins(id) ON DELETE RESTRICT,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_ends_at_after_starts_at CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX events_branch_id_idx ON public.events (branch_id);
CREATE INDEX events_starts_at_idx ON public.events (starts_at);
CREATE INDEX events_created_by_idx ON public.events (created_by);

CREATE TABLE public.event_audiences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE RESTRICT,
  unit_id uuid REFERENCES public.units(id) ON DELETE RESTRICT,
  department_id uuid REFERENCES public.departments(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_audiences_exactly_one_target CHECK (num_nonnulls(unit_id, department_id) = 1)
);

CREATE UNIQUE INDEX event_audiences_unique_event_unit_idx
  ON public.event_audiences (event_id, unit_id)
  WHERE unit_id IS NOT NULL;
CREATE UNIQUE INDEX event_audiences_unique_event_department_idx
  ON public.event_audiences (event_id, department_id)
  WHERE department_id IS NOT NULL;
CREATE INDEX event_audiences_unit_id_idx ON public.event_audiences (unit_id);
CREATE INDEX event_audiences_department_id_idx ON public.event_audiences (department_id);

-- ============================================================
-- Notifications (25-26)
-- ============================================================

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_login_id uuid NOT NULL REFERENCES public.logins(id) ON DELETE RESTRICT,
  kind public.notification_kind NOT NULL,
  title text NOT NULL CHECK (btrim(title) <> ''),
  body text NOT NULL CHECK (btrim(body) <> ''),
  link text,
  send_at timestamptz NOT NULL,
  dedupe_key text NOT NULL UNIQUE CHECK (btrim(dedupe_key) <> ''),
  email_status public.delivery_status NOT NULL DEFAULT 'pending',
  push_status public.delivery_status NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notifications_recipient_login_id_idx ON public.notifications (recipient_login_id);
CREATE INDEX notifications_send_at_idx ON public.notifications (send_at);
CREATE INDEX notifications_email_status_idx ON public.notifications (email_status);
CREATE INDEX notifications_push_status_idx ON public.notifications (push_status);

CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_id uuid NOT NULL REFERENCES public.logins(id) ON DELETE RESTRICT,
  endpoint text NOT NULL UNIQUE CHECK (btrim(endpoint) <> ''),
  p256dh text NOT NULL CHECK (btrim(p256dh) <> ''),
  auth text NOT NULL CHECK (btrim(auth) <> ''),
  device_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX push_subscriptions_login_id_idx ON public.push_subscriptions (login_id);

-- ============================================================
-- updated_at triggers on mutable tables (21 tables)
-- ============================================================

CREATE TRIGGER trg_branches_set_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_settings_set_updated_at BEFORE UPDATE ON public.settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_units_set_updated_at BEFORE UPDATE ON public.units FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_departments_set_updated_at BEFORE UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_members_set_updated_at BEFORE UPDATE ON public.members FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_titles_set_updated_at BEFORE UPDATE ON public.titles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_special_dates_set_updated_at BEFORE UPDATE ON public.special_dates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_registrations_set_updated_at BEFORE UPDATE ON public.registrations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_logins_set_updated_at BEFORE UPDATE ON public.logins FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_services_set_updated_at BEFORE UPDATE ON public.services FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_attendance_lists_set_updated_at BEFORE UPDATE ON public.attendance_lists FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_attendance_marks_set_updated_at BEFORE UPDATE ON public.attendance_marks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_headcounts_set_updated_at BEFORE UPDATE ON public.headcounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_absence_suggestions_set_updated_at BEFORE UPDATE ON public.absence_suggestions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_follow_ups_set_updated_at BEFORE UPDATE ON public.follow_ups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_follow_up_notes_set_updated_at BEFORE UPDATE ON public.follow_up_notes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_activities_set_updated_at BEFORE UPDATE ON public.activities FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_roster_entries_set_updated_at BEFORE UPDATE ON public.roster_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_events_set_updated_at BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_notifications_set_updated_at BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_push_subscriptions_set_updated_at BEFORE UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- Enable Row Level Security on all 26 tables (no policies yet)
-- ============================================================

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.titles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.special_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_leaders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.headcounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absence_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_up_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_audiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
