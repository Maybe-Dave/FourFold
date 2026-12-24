-- FourFold Stage 2: Starting data (safe to run once; idempotent if re-run).

DO $$
DECLARE
  v_branch_id uuid;
BEGIN
  SELECT b.id
    INTO v_branch_id
    FROM public.branches AS b
   WHERE lower(btrim(b.name)) = 'main branch'
   LIMIT 1;

  IF v_branch_id IS NULL THEN
    INSERT INTO public.branches (name, active)
    VALUES ('Main Branch', true)
    RETURNING id INTO v_branch_id;
  END IF;

  INSERT INTO public.settings (branch_id)
  VALUES (v_branch_id)
  ON CONFLICT (branch_id) DO NOTHING;

  INSERT INTO public.units (branch_id, name, service_group, required_gender)
  SELECT v_branch_id, u.name, u.service_group, u.required_gender
    FROM (
      VALUES
        ('Children', 'children'::public.service_group, NULL::public.gender_type),
        ('Teenagers', 'teens'::public.service_group, NULL::public.gender_type),
        ('Youth', 'adults'::public.service_group, NULL::public.gender_type),
        ('Men', 'adults'::public.service_group, 'male'::public.gender_type),
        ('Women', 'adults'::public.service_group, 'female'::public.gender_type)
    ) AS u(name, service_group, required_gender)
   WHERE NOT EXISTS (
     SELECT 1
       FROM public.units AS existing
      WHERE existing.branch_id = v_branch_id
        AND lower(btrim(existing.name)) = lower(u.name)
   );

  INSERT INTO public.departments (branch_id, name, active)
  SELECT v_branch_id, d.name, true
    FROM (
      VALUES
        ('Prayer'),
        ('Choir'),
        ('Ushering'),
        ('Welfare'),
        ('Security')
    ) AS d(name)
   WHERE NOT EXISTS (
     SELECT 1
       FROM public.departments AS existing
      WHERE existing.branch_id = v_branch_id
        AND lower(btrim(existing.name)) = lower(d.name)
   );

  INSERT INTO public.activities (branch_id, name, active, sort_order)
  SELECT v_branch_id, a.name, true, a.sort_order
    FROM (
      VALUES
        ('Opening prayer', 1),
        ('Bible reading', 2),
        ('Praise and worship', 3),
        ('Announcements', 4)
    ) AS a(name, sort_order)
   WHERE NOT EXISTS (
     SELECT 1
       FROM public.activities AS existing
      WHERE existing.branch_id = v_branch_id
        AND lower(btrim(existing.name)) = lower(a.name)
   );
END;
$$;
