CREATE OR REPLACE FUNCTION public.validate_attendance_settings() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN
  IF NEW.afternoon_end<>NEW.night_start OR NEW.night_end<>NEW.afternoon_start OR NEW.afternoon_start=NEW.night_start THEN
    RAISE EXCEPTION 'Labada galin waa inay si xiriir ah u daboolaan 24 saac.';
  END IF;
  NEW.updated_at:=clock_timestamp();
  RETURN NEW;
END $function$;

COMMENT ON COLUMN public.attendance_settings.day_start IS 'DEPRECATED: the morning shift was removed (31 Dec 2026); only afternoon and night remain';
COMMENT ON COLUMN public.attendance_settings.day_end IS 'DEPRECATED: the morning shift was removed (31 Dec 2026); only afternoon and night remain';

UPDATE public.attendance_settings SET night_end = afternoon_start WHERE id = true;

ALTER TABLE public.staff_members ALTER COLUMN preferred_shift SET DEFAULT 'afternoon';

CREATE OR REPLACE FUNCTION public.smart_clock_in_shift(_at timestamp with time zone, _requested text, _preferred text, _day time without time zone, _afternoon time without time zone, _night time without time zone)
 RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
DECLARE k text; st time; en time; tm record; pass integer;
BEGIN
  -- Two shifts only (afternoon, night); _day is kept for callers and ignored.
  -- 1: the shift asked for, if it is running or opens within the hour. 2: the person's own shift, if it opens within the hour. 3: the shift running now.
  FOR pass IN 1..2 LOOP
    k := CASE pass WHEN 1 THEN _requested ELSE _preferred END;
    IF k IS NOT NULL AND k IN ('afternoon','night') THEN
      st := CASE k WHEN 'night' THEN _night ELSE _afternoon END;
      en := CASE k WHEN 'night' THEN _afternoon ELSE _night END;
      SELECT * INTO tm FROM public.smart_attendance_timing(_at, st, en, 0);
      IF _at < tm.ends_at AND _at >= tm.starts_at - interval '60 minutes' AND (pass = 1 OR _at < tm.starts_at) THEN RETURN k; END IF;
    END IF;
  END LOOP;
  SELECT * INTO tm FROM public.smart_attendance_timing(_at, _night, _afternoon, 0);
  IF _at >= tm.starts_at AND _at < tm.ends_at THEN RETURN 'night'; END IF;
  RETURN 'afternoon';
END $function$;

CREATE OR REPLACE FUNCTION public.assign_staff_accounts(_staff_id uuid, _accounts uuid[], _shift text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') OR NOT public.feature_access('attendance',true) THEN RAISE EXCEPTION 'Ma lihid awoodda shaqaalaha.' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.staff_members WHERE id=_staff_id FOR UPDATE;
  IF NOT FOUND OR _shift IS NULL OR _shift NOT IN ('afternoon','night') OR cardinality(_accounts) IS NULL OR cardinality(_accounts)=0 OR EXISTS(SELECT 1 FROM unnest(_accounts) a WHERE a IS NULL OR NOT EXISTS(SELECT 1 FROM public.branches WHERE id=a)) THEN RAISE EXCEPTION 'Dooro shaqaalaha, galinka iyo akoonnada.'; END IF;
  DELETE FROM public.staff_account_assignments WHERE staff_id=_staff_id;
  INSERT INTO public.staff_account_assignments SELECT _staff_id,a FROM (SELECT DISTINCT a FROM unnest(_accounts) a) u;
  UPDATE public.staff_members SET preferred_shift=_shift,shift=CASE WHEN _shift='night' THEN 'night' ELSE 'day' END WHERE id=_staff_id;
  PERFORM public.log_admin_action(auth.uid(),'Xilsaarista Akoonnada',_staff_id::text);
END $function$;