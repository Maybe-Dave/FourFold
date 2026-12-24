-- FourFold Stage 2: Enums and shared trigger helpers.

CREATE TYPE public.service_group AS ENUM ('adults', 'teens', 'children');

CREATE TYPE public.gender_type AS ENUM ('male', 'female');

CREATE TYPE public.phone_owner_type AS ENUM ('self', 'parent');

CREATE TYPE public.member_status AS ENUM ('first_timer', 'member', 'inactive');

CREATE TYPE public.inactive_reason_type AS ENUM ('moved_away', 'passed_away', 'other');

CREATE TYPE public.title_level AS ENUM ('leader', 'assistant', 'other');

CREATE TYPE public.special_date_kind AS ENUM ('wedding_anniversary', 'other');

CREATE TYPE public.registration_status AS ENUM ('pending', 'confirmed', 'rejected');

CREATE TYPE public.app_role AS ENUM (
  'super_admin',
  'attendance_taker',
  'editor',
  'welfare',
  'viewer'
);

CREATE TYPE public.audit_action AS ENUM ('INSERT', 'UPDATE', 'DELETE');

CREATE TYPE public.service_kind AS ENUM ('sunday', 'midweek', 'friday', 'other');

CREATE TYPE public.attendance_list_status AS ENUM (
  'open',
  'confirmed',
  'submitted',
  'approved'
);

CREATE TYPE public.absence_category AS ENUM (
  'urgent',
  'new',
  'check_in',
  'slipping',
  'long_absent'
);

CREATE TYPE public.follow_up_result AS ENUM (
  'reached',
  'no_answer',
  'travelling',
  'sick',
  'needs_visit',
  'moved_away'
);

CREATE TYPE public.notification_kind AS ENUM (
  'duty_reminder',
  'special_date',
  'event',
  'absentees',
  'pending_approval',
  'taker_assignment'
);

CREATE TYPE public.delivery_status AS ENUM (
  'pending',
  'sent',
  'failed',
  'skipped',
  'cancelled'
);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated, service_role;
