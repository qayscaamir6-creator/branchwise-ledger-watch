ALTER TABLE public.daily_closings ADD COLUMN shift text CHECK (shift IN ('day','night'));
ALTER TABLE public.accounting_entries ADD COLUMN shift text CHECK (shift IN ('day','night'));

-- Shift by the clock: the day shift runs from its start time until the night shift's start time.
CREATE OR REPLACE FUNCTION public.shift_for_time(_at timestamptz, _day time, _night time)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT CASE
    WHEN _day <= _night THEN
      CASE WHEN (_at AT TIME ZONE 'Africa/Mogadishu')::time >= _day AND (_at AT TIME ZONE 'Africa/Mogadishu')::time < _night THEN 'day' ELSE 'night' END
    ELSE
      CASE WHEN (_at AT TIME ZONE 'Africa/Mogadishu')::time >= _night AND (_at AT TIME ZONE 'Africa/Mogadishu')::time < _day THEN 'night' ELSE 'day' END
  END;
$$;

-- The shift working at a branch: whoever is checked in there now, else the branch's shift hours.
CREATE OR REPLACE FUNCTION public.active_work_shift(_branch_id uuid, _at timestamptz)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT COALESCE(
    (SELECT a.shift FROM public.attendance_records a
      WHERE a.branch_id = _branch_id AND a.shift IN ('day','night')
        AND a.clock_in_at <= _at AND a.clock_in_at > _at - interval '16 hours'
        AND (a.clock_out_at IS NULL OR a.clock_out_at > _at)
      ORDER BY a.clock_in_at DESC LIMIT 1),
    (SELECT public.shift_for_time(_at, COALESCE(b.shift_start_time, time '11:00'), b.night_shift_start_time)
      FROM public.branches b WHERE b.id = _branch_id)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.active_work_shift(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prepare_daily_closing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  required_amount numeric;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.branch_id := OLD.branch_id;
    NEW.closing_date := OLD.closing_date;
    NEW.created_at := OLD.created_at;
    NEW.shift := OLD.shift;
  END IF;
  SELECT target_amount INTO required_amount FROM public.branches WHERE id = NEW.branch_id;
  IF required_amount IS NULL THEN RAISE EXCEPTION 'Meheradda lama helin'; END IF;
  IF NEW.closing_balance IS NULL OR NEW.closing_balance < 0 THEN
    RAISE EXCEPTION 'Xisaabta xidhitaanku waa inaysan ka yaraan eber.';
  END IF;
  IF NEW.closing_date > (now() AT TIME ZONE 'Africa/Mogadishu')::date THEN
    RAISE EXCEPTION 'Taariikh mustaqbal ah lama oggola.';
  END IF;
  NEW.closing_balance := round(NEW.closing_balance, 2);
  NEW.target_amount := required_amount;
  NEW.submitted_by := COALESCE(auth.uid(), NEW.submitted_by);
  NEW.updated_at := now();
  -- The shift is decided here, never by the sender. An Admin correction keeps the shift that sent the figure.
  IF TG_OP = 'INSERT' OR OLD.shift IS NULL
     OR (NEW.closing_balance IS DISTINCT FROM OLD.closing_balance
         AND NOT COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false)) THEN
    NEW.shift := public.active_work_shift(NEW.branch_id, now());
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_entry_shift()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  NEW.shift := public.active_work_shift(NEW.branch_id, now());
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_entry_shift() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER accounting_entries_set_shift BEFORE INSERT ON public.accounting_entries
FOR EACH ROW EXECUTE FUNCTION public.set_entry_shift();

-- Existing transactions get the shift that was working when they were sent; no alerts fire for this.
ALTER TABLE public.accounting_entries DISABLE TRIGGER USER;
UPDATE public.accounting_entries SET shift = public.active_work_shift(branch_id, created_at) WHERE shift IS NULL;
ALTER TABLE public.accounting_entries ENABLE TRIGGER USER;