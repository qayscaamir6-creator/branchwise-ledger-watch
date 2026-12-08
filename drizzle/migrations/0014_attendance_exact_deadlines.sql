CREATE FUNCTION public.attendance_shift_timing(_timestamp timestamptz, _deadline time, _shift text)
RETURNS TABLE(work_date date, is_late boolean, late_minutes integer)
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  WITH local AS (SELECT _timestamp AT TIME ZONE 'Africa/Mogadishu' AS ts),
  dated AS (SELECT ts, ts::date - CASE WHEN _shift = 'night' AND ts::time - _deadline < interval '-12 hours' THEN 1 ELSE 0 END AS wd FROM local),
  elapsed AS (SELECT wd, extract(epoch FROM (ts - (wd + _deadline))) AS seconds FROM dated)
  SELECT wd, seconds > 0, GREATEST(ceil(seconds / 60)::integer, 0) FROM elapsed;
$$;
REVOKE ALL ON FUNCTION public.attendance_shift_timing(timestamptz, time, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.attendance_shift_timing(timestamptz, time, text) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.staff_check_in(_staff_id uuid, _shift text)
RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 uid uuid := auth.uid();
 s record;
 ts timestamptz := clock_timestamp();
 local_ts timestamp := ts AT TIME ZONE 'Africa/Mogadishu';
 deadline time;
 timing record;
 rec public.attendance_records;
BEGIN
 IF uid IS NULL OR NOT public.has_role(uid, 'branch') THEN
  RAISE EXCEPTION 'Kaliya akoon meherad ayaa laga xaadiri karaa.';
 END IF;
 IF _shift IS NULL OR _shift NOT IN ('day', 'night') THEN RAISE EXCEPTION 'Dooro galinka.'; END IF;
 SELECT st.id, st.full_name, st.active, br.id AS branch_id, br.name AS branch_name,
 br.shift_start_time, br.night_shift_start_time INTO s
 FROM public.staff_members st JOIN public.branches br ON br.id = st.branch_id WHERE st.id = _staff_id;
 IF NOT FOUND OR NOT s.active OR NOT public.is_branch_member(uid, s.branch_id) THEN
  RAISE EXCEPTION 'Shaqaalahan kama tirsana meheraddan.';
 END IF;
 deadline := CASE WHEN _shift = 'night' THEN s.night_shift_start_time ELSE COALESCE(s.shift_start_time, time '11:00') END;
 SELECT * INTO timing FROM public.attendance_shift_timing(ts, deadline, _shift);
 BEGIN
  INSERT INTO public.attendance_records (branch_id, user_id, staff_id, shift, work_date, clock_in_at, shift_start_time, is_late, late_minutes)
  VALUES (s.branch_id, uid, s.id, _shift, timing.work_date, ts, deadline, timing.is_late, timing.late_minutes) RETURNING * INTO rec;
 EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION '% hore ayuu u xaadiray galinkan maanta.', s.full_name;
 END;
 IF rec.is_late THEN
  INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, created_at)
  VALUES ('attendance_late', uid, s.branch_id, NULL, false,
   'Daahay ⏰ — ' || s.full_name || ' (' || s.branch_name || ', '
   || CASE WHEN _shift = 'night' THEN 'Galinka Habeenka' ELSE 'Galinka Hore' END
   || ') wuxuu xaadiray ' || to_char(local_ts, 'HH24:MI:SS') || ' • Xadka: ' || to_char(deadline, 'HH24:MI')
   || ' • ' || rec.late_minutes || ' daqiiqo ayuu daahay • Ganaax: $3.00', ts);
 END IF;
 RETURN rec;
END;
$$;