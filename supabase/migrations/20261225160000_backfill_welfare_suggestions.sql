-- Back-fill welfare suggestions for lists approved before Stage 7 added the
-- suggestion logic. From Stage 7 on, approving, reopening or applying a
-- registration recomputes suggestions for the affected list; but lists that
-- were already approved (the seeded Sundays, and any real list approved before
-- welfare is switched on) have none. This one-time pass computes suggestions
-- for the latest approved Sunday list in each service group, so welfare shows
-- suggestions the moment the feature goes live instead of waiting for the next
-- approval. It is safe to re-run: recompute_absence_suggestions replaces the
-- current suggestions for the list it is given.
DO $$
DECLARE
  v_list_id uuid;
BEGIN
  FOR v_list_id IN
    SELECT DISTINCT ON (list.service_group) list.id
      FROM public.attendance_lists AS list
      JOIN public.services AS service ON service.id = list.service_id
     WHERE list.status = 'approved'
       AND service.kind = 'sunday'
     ORDER BY list.service_group, service.service_date DESC, list.id
  LOOP
    PERFORM private.recompute_absence_suggestions(v_list_id, now());
  END LOOP;
END;
$$;
