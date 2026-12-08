UPDATE public.branches SET shift_start_time = '11:00' WHERE shift_start_time IS NULL;
ALTER TABLE public.branches ALTER COLUMN shift_start_time SET DEFAULT '11:00';
ALTER TABLE public.branches ADD COLUMN night_shift_start_time time NOT NULL DEFAULT '23:00';

CREATE TABLE public.staff_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id),
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 80),
  shift text NOT NULL DEFAULT 'day' CHECK (shift IN ('day', 'night')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.staff_members TO authenticated;
GRANT ALL ON public.staff_members TO service_role;

ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin reads all staff; branch reads its own"
  ON public.staff_members FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.is_branch_member(auth.uid(), branch_id));
CREATE POLICY "Only admin adds staff"
  ON public.staff_members FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Only admin edits staff"
  ON public.staff_members FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.attendance_records ADD COLUMN staff_id uuid REFERENCES public.staff_members(id);
ALTER TABLE public.attendance_records ADD COLUMN shift text NOT NULL DEFAULT 'day' CHECK (shift IN ('day', 'night'));
ALTER TABLE public.attendance_records DROP CONSTRAINT attendance_records_branch_id_work_date_key;
CREATE UNIQUE INDEX attendance_records_staff_shift_day_key ON public.attendance_records (staff_id, shift, work_date);

DROP FUNCTION public.clock_in();
DROP FUNCTION public.clock_out();
DROP FUNCTION public.set_branch_shift_start(uuid, time);

-- Check-in from the shared branch phone: server time only, once per staff member per shift per day.
CREATE FUNCTION public.staff_check_in(_staff_id uuid, _shift text)
RETURNS public.attendance_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  s record;
  ts timestamptz := clock_timestamp();
  local_ts timestamp := ts AT TIME ZONE 'Africa/Mogadishu';
  deadline time;
  diff integer;
  wdate date := local_ts::date;
  rec public.attendance_records;
BEGIN
  IF uid IS NULL OR NOT public.has_role(uid, 'branch') THEN
    RAISE EXCEPTION 'Kaliya akoon meherad ayaa laga xaadiri karaa.';
  END IF;
  IF _shift NOT IN ('day', 'night') THEN
    RAISE EXCEPTION 'Dooro galinka.';
  END IF;
  SELECT st.id, st.full_name, st.active, br.id AS branch_id, br.name AS branch_name,
         br.shift_start_time, br.night_shift_start_time INTO s
  FROM public.staff_members st JOIN public.branches br ON br.id = st.branch_id
  WHERE st.id = _staff_id;
  IF NOT FOUND OR NOT s.active OR NOT public.is_branch_member(uid, s.branch_id) THEN
    RAISE EXCEPTION 'Shaqaalahan kama tirsana meheraddan.';
  END IF;

  deadline := CASE WHEN _shift = 'night' THEN s.night_shift_start_time ELSE COALESCE(s.shift_start_time, time '11:00') END;
  diff := floor(extract(epoch FROM (local_ts::time - deadline)) / 60)::integer;
  -- A night-shift check-in after midnight belongs to the shift that started the evening before.
  IF diff < -720 THEN
    diff := diff + 1440;
    wdate := wdate - 1;
  END IF;

  BEGIN
    INSERT INTO public.attendance_records (branch_id, user_id, staff_id, shift, work_date, clock_in_at, shift_start_time, is_late, late_minutes)
    VALUES (s.branch_id, uid, s.id, _shift, wdate, ts, deadline, diff >= 1, GREATEST(diff, 0))
    RETURNING * INTO rec;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION '% hore ayuu u xaadiray galinkan maanta.', s.full_name;
  END;

  IF rec.is_late THEN
    INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, created_at)
    VALUES (
      'attendance_late', uid, s.branch_id, NULL, false,
      'Daahay ⏰ — ' || s.full_name || ' (' || s.branch_name || ', '
        || CASE WHEN _shift = 'night' THEN 'Galinka Habeenka' ELSE 'Galinka Hore' END
        || ') wuxuu xaadiray ' || to_char(local_ts, 'HH24:MI') || ' • Xadka: ' || to_char(deadline, 'HH24:MI')
        || ' • ' || rec.late_minutes || ' daqiiqo ayuu daahay • Ganaax: $3.00',
      ts
    );
  END IF;
  RETURN rec;
END;
$$;

CREATE FUNCTION public.staff_check_out(_record_id uuid)
RETURNS public.attendance_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  rec public.attendance_records;
BEGIN
  UPDATE public.attendance_records a SET clock_out_at = clock_timestamp()
  WHERE a.id = _record_id AND a.clock_out_at IS NULL
    AND public.has_role(auth.uid(), 'branch') AND public.is_branch_member(auth.uid(), a.branch_id)
  RETURNING * INTO rec;
  IF rec.id IS NULL THEN
    RAISE EXCEPTION 'Diiwaankan lama xiri karo.';
  END IF;
  RETURN rec;
END;
$$;

CREATE FUNCTION public.set_branch_shift_times(_branch_id uuid, _day time, _night time)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Kaliya Admin-ka ayaa dejin kara saacadaha shaqada.';
  END IF;
  IF _day IS NULL OR _night IS NULL THEN
    RAISE EXCEPTION 'Geli labada saacadood.';
  END IF;
  UPDATE public.branches SET shift_start_time = _day, night_shift_start_time = _night WHERE id = _branch_id;
  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.staff_check_in(uuid, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.staff_check_out(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.set_branch_shift_times(uuid, time, time) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_in(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_check_out(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_branch_shift_times(uuid, time, time) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_members;