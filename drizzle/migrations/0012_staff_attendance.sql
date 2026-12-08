ALTER TABLE public.branches ADD COLUMN shift_start_time time;

ALTER TABLE public.internal_messages DROP CONSTRAINT internal_messages_kind_check;
ALTER TABLE public.internal_messages ADD CONSTRAINT internal_messages_kind_check
  CHECK (kind = ANY (ARRAY['message'::text, 'transaction'::text, 'balance_low'::text, 'balance_above'::text, 'attendance_late'::text]));

CREATE TABLE public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id),
  user_id uuid NOT NULL,
  work_date date NOT NULL,
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  clock_out_at timestamptz,
  shift_start_time time,
  is_late boolean NOT NULL DEFAULT false,
  late_minutes integer NOT NULL DEFAULT 0,
  excused boolean NOT NULL DEFAULT false,
  excused_at timestamptz,
  excused_by uuid,
  UNIQUE (branch_id, work_date)
);
CREATE INDEX attendance_records_work_date_idx ON public.attendance_records (work_date);

GRANT SELECT ON public.attendance_records TO authenticated;
GRANT ALL ON public.attendance_records TO service_role;

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin reads all attendance; branch reads its own"
  ON public.attendance_records FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.is_branch_member(auth.uid(), branch_id));

-- Clock in: server time only, one record per branch per day (Somalia time).
CREATE FUNCTION public.clock_in()
RETURNS public.attendance_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  b record;
  ts timestamptz := clock_timestamp();
  local_ts timestamp := ts AT TIME ZONE 'Africa/Mogadishu';
  mins integer := 0;
  rec public.attendance_records;
BEGIN
  IF uid IS NULL OR NOT public.has_role(uid, 'branch') THEN
    RAISE EXCEPTION 'Kaliya akoon meherad ayaa soo geli kara shaqada.';
  END IF;
  SELECT br.id, br.name, br.shift_start_time INTO b
  FROM public.profiles p JOIN public.branches br ON br.id = p.branch_id
  WHERE p.user_id = uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akoonkaagu meherad kuma xirna.';
  END IF;

  IF b.shift_start_time IS NOT NULL AND local_ts::time > b.shift_start_time THEN
    mins := floor(extract(epoch FROM (local_ts::time - b.shift_start_time)) / 60)::integer;
  END IF;

  BEGIN
    INSERT INTO public.attendance_records (branch_id, user_id, work_date, clock_in_at, shift_start_time, is_late, late_minutes)
    VALUES (b.id, uid, local_ts::date, ts, b.shift_start_time, mins >= 1, mins)
    RETURNING * INTO rec;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Maanta hore ayaa loo soo galay shaqada.';
  END;

  IF rec.is_late THEN
    INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, created_at)
    VALUES (
      'attendance_late', uid, b.id, NULL, false,
      'Habsaamay ⏰ — ' || b.name || ' waxay shaqada soo gashay ' || to_char(local_ts, 'HH24:MI')
        || ' (saacadda rasmiga ah: ' || to_char(b.shift_start_time, 'HH24:MI') || ' • ' || mins || ' daqiiqo ayay daahday)',
      ts
    );
  END IF;
  RETURN rec;
END;
$$;

CREATE FUNCTION public.clock_out()
RETURNS public.attendance_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  bid uuid;
  rec public.attendance_records;
BEGIN
  IF uid IS NULL OR NOT public.has_role(uid, 'branch') THEN
    RAISE EXCEPTION 'Kaliya akoon meherad ayaa ka bixi kara shaqada.';
  END IF;
  SELECT branch_id INTO bid FROM public.profiles WHERE user_id = uid;
  IF bid IS NULL THEN
    RAISE EXCEPTION 'Akoonkaagu meherad kuma xirna.';
  END IF;

  UPDATE public.attendance_records a SET clock_out_at = clock_timestamp()
  WHERE a.id = (
    SELECT id FROM public.attendance_records
    WHERE branch_id = bid AND clock_out_at IS NULL AND clock_in_at > clock_timestamp() - interval '20 hours'
    ORDER BY clock_in_at DESC LIMIT 1
  )
  RETURNING * INTO rec;
  IF rec.id IS NULL THEN
    RAISE EXCEPTION 'Marka hore riix Soo Gal Shaqada.';
  END IF;
  RETURN rec;
END;
$$;

CREATE FUNCTION public.set_attendance_excused(_record_id uuid, _excused boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Kaliya Admin-ka ayaa cafin kara habsaan.';
  END IF;
  UPDATE public.attendance_records
  SET excused = _excused,
      excused_at = CASE WHEN _excused THEN clock_timestamp() END,
      excused_by = CASE WHEN _excused THEN auth.uid() END
  WHERE id = _record_id AND is_late;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.set_branch_shift_start(_branch_id uuid, _start time)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Kaliya Admin-ka ayaa dejin kara saacadda shaqada.';
  END IF;
  UPDATE public.branches SET shift_start_time = _start WHERE id = _branch_id;
  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.clock_in() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.clock_out() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.set_attendance_excused(uuid, boolean) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.set_branch_shift_start(uuid, time) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.clock_in() TO authenticated;
GRANT EXECUTE ON FUNCTION public.clock_out() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_attendance_excused(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_branch_shift_start(uuid, time) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance_records;