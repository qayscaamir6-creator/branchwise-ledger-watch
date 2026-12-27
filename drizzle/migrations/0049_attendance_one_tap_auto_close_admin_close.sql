CREATE OR REPLACE FUNCTION public.smart_clock_in_shift(_at timestamptz, _requested text, _preferred text, _day time, _afternoon time, _night time)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
DECLARE k text; st time; en time; tm record; pass integer;
BEGIN
  -- 1: the shift asked for, if it is running or opens within the hour. 2: the person's own shift, if it opens within the hour. 3: the shift running now.
  FOR pass IN 1..2 LOOP
    k := CASE pass WHEN 1 THEN _requested ELSE _preferred END;
    IF k IS NOT NULL AND k IN ('day','afternoon','night') THEN
      st := CASE k WHEN 'night' THEN _night WHEN 'afternoon' THEN _afternoon ELSE _day END;
      en := CASE k WHEN 'night' THEN _day WHEN 'afternoon' THEN _night ELSE _afternoon END;
      SELECT * INTO tm FROM public.smart_attendance_timing(_at, st, en, 0);
      IF _at < tm.ends_at AND _at >= tm.starts_at - interval '60 minutes' AND (pass = 1 OR _at < tm.starts_at) THEN RETURN k; END IF;
    END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['day','afternoon','night'] LOOP
    st := CASE k WHEN 'night' THEN _night WHEN 'afternoon' THEN _afternoon ELSE _day END;
    en := CASE k WHEN 'night' THEN _day WHEN 'afternoon' THEN _night ELSE _afternoon END;
    SELECT * INTO tm FROM public.smart_attendance_timing(_at, st, en, 0);
    IF _at >= tm.starts_at AND _at < tm.ends_at THEN RETURN k; END IF;
  END LOOP;
  RETURN 'day';
END $function$;
REVOKE ALL ON FUNCTION public.smart_clock_in_shift(timestamptz, text, text, time, time, time) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.smart_clock_in_shift(timestamptz, text, text, time, time, time) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.clock_in_accounts(_staff_id uuid, _shift text, _accounts uuid[])
RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE s public.staff_members; cfg public.attendance_settings; tm record; rec public.attendance_records; ts timestamptz := clock_timestamp(); own_branch uuid; st time; en time; k text; accts uuid[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'branch') OR NOT public.feature_access('attendance',true) THEN RAISE EXCEPTION 'Ma lihid awoodda xaadiriska.' USING ERRCODE='42501'; END IF;
  SELECT branch_id INTO own_branch FROM public.profiles WHERE user_id=auth.uid();
  SELECT * INTO s FROM public.staff_members WHERE id=_staff_id AND active FOR UPDATE;
  IF s.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.staff_account_assignments WHERE staff_id=s.id AND branch_id=own_branch) THEN RAISE EXCEPTION 'Shaqaalahan laguma xilsaarin meheraddan.' USING ERRCODE='42501'; END IF;
  -- No accounts chosen: every account the Admin assigned to this person.
  IF _accounts IS NULL OR cardinality(_accounts)=0 THEN
    accts := ARRAY(SELECT x.branch_id FROM public.staff_account_assignments x WHERE x.staff_id=s.id);
  ELSIF cardinality(_accounts)>100 OR EXISTS(SELECT 1 FROM unnest(_accounts) a WHERE a IS NULL OR NOT EXISTS(SELECT 1 FROM public.staff_account_assignments x WHERE x.staff_id=s.id AND x.branch_id=a)) THEN
    RAISE EXCEPTION 'Dooro akoonnada laguu xilsaaray.';
  ELSE
    accts := ARRAY(SELECT DISTINCT a FROM unnest(_accounts) a);
  END IF;
  SELECT * INTO cfg FROM public.attendance_settings WHERE id=true;
  k := public.smart_clock_in_shift(ts, _shift, s.preferred_shift, cfg.day_start, cfg.afternoon_start, cfg.night_start);
  st := CASE k WHEN 'night' THEN cfg.night_start WHEN 'afternoon' THEN cfg.afternoon_start ELSE cfg.day_start END;
  en := CASE k WHEN 'night' THEN cfg.night_end WHEN 'afternoon' THEN cfg.afternoon_end ELSE cfg.day_end END;
  SELECT * INTO tm FROM public.smart_attendance_timing(ts,st,en,cfg.grace_minutes);
  SELECT * INTO rec FROM public.attendance_records WHERE staff_id=s.id AND work_date=tm.work_date AND COALESCE(shift_key,shift)=k FOR UPDATE;
  -- A forgotten clock-out never blocks: close this person's other open shifts and earlier shifts still open on these accounts.
  UPDATE public.attendance_records a SET clock_out_at=ts
   WHERE a.clock_out_at IS NULL AND a.id IS DISTINCT FROM rec.id
     AND (a.staff_id=s.id
       OR ((a.branch_id=own_branch OR a.branch_id=ANY(accts) OR a.covered_account_ids && accts)
           AND NOT (a.work_date=tm.work_date AND COALESCE(a.shift_key,a.shift)=k)));
  IF rec.id IS NOT NULL THEN
    -- Same shift again: carry on with the record that exists instead of refusing.
    UPDATE public.attendance_records a SET clock_out_at=NULL, covered_account_ids=ARRAY(SELECT DISTINCT x FROM unnest(a.covered_account_ids || accts) x)
     WHERE a.id=rec.id RETURNING * INTO rec;
    RETURN rec;
  END IF;
  INSERT INTO public.attendance_records(branch_id,user_id,staff_id,shift,shift_key,work_date,clock_in_at,shift_start_time,is_late,late_minutes,covered_account_ids,penalty_amount,grace_minutes,scheduled_start_at,scheduled_end_at)
  VALUES(own_branch,auth.uid(),s.id,CASE WHEN k='night' THEN 'night' ELSE 'day' END,k,tm.work_date,ts,st,tm.is_late,tm.late_minutes,accts,cfg.late_penalty,cfg.grace_minutes,tm.starts_at,tm.ends_at) RETURNING * INTO rec;
  IF tm.is_late THEN INSERT INTO public.internal_messages(kind,sender_user_id,sender_branch_id,is_broadcast,body) VALUES('attendance_late',auth.uid(),own_branch,false,'Daahay ⏰ — '||s.full_name||' • '||tm.late_minutes||' daqiiqo • Ganaax: $'||cfg.late_penalty); END IF;
  RETURN rec;
END $function$;

CREATE OR REPLACE FUNCTION public.staff_check_out(_record_id uuid)
RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE rec public.attendance_records; own_branch uuid;
BEGIN
  IF NOT public.feature_access('attendance',true) THEN RAISE EXCEPTION 'Ma lihid awoodda qaybtan.' USING ERRCODE='42501'; END IF;
  SELECT branch_id INTO own_branch FROM public.profiles WHERE user_id=auth.uid();
  UPDATE public.attendance_records a SET clock_out_at = clock_timestamp()
  WHERE a.id = _record_id AND a.clock_out_at IS NULL
    AND public.has_role(auth.uid(), 'branch') AND own_branch IS NOT NULL
    AND (a.branch_id = own_branch OR own_branch = ANY(a.covered_account_ids))
  RETURNING * INTO rec;
  IF rec.id IS NULL THEN RAISE EXCEPTION 'Diiwaankan lama xiri karo.'; END IF;
  RETURN rec;
END $function$;

CREATE POLICY "Branch reads shifts covering its account" ON public.attendance_records FOR SELECT TO authenticated
USING ((SELECT public.has_role((SELECT auth.uid()), 'branch')) AND (SELECT p.branch_id FROM public.profiles p WHERE p.user_id = (SELECT auth.uid())) = ANY(covered_account_ids));

CREATE OR REPLACE FUNCTION public.admin_close_staff_shifts(_staff_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE nm text; n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') OR NOT public.feature_access('attendance',true) THEN RAISE EXCEPTION 'Ma lihid awoodda xiritaanka shaqada.' USING ERRCODE='42501'; END IF;
  SELECT full_name INTO nm FROM public.staff_members WHERE id=_staff_id;
  IF nm IS NULL THEN RAISE EXCEPTION 'Shaqaalahan lama helin.'; END IF;
  UPDATE public.attendance_records SET clock_out_at=clock_timestamp() WHERE staff_id=_staff_id AND clock_out_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN PERFORM public.log_admin_action(auth.uid(),'Xidh Shaqada',nm||' • '||n||' diiwaan'); END IF;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.admin_close_staff_shifts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_close_staff_shifts(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.correct_attendance(_record_id uuid, _clock_in timestamptz, _clock_out timestamptz, _accounts uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE r public.attendance_records;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') OR NOT public.feature_access('attendance',true) THEN RAISE EXCEPTION 'Ma lihid awoodda saxitaanka.' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.attendance_records WHERE id=_record_id FOR UPDATE;
  IF r.id IS NULL OR _clock_in IS NULL OR _clock_in>clock_timestamp() OR (_clock_out IS NOT NULL AND (_clock_out<_clock_in OR _clock_out>clock_timestamp())) OR cardinality(_accounts) IS NULL OR cardinality(_accounts)=0 OR EXISTS(SELECT 1 FROM unnest(_accounts) a WHERE a IS NULL OR NOT EXISTS(SELECT 1 FROM public.staff_account_assignments x WHERE x.staff_id=r.staff_id AND x.branch_id=a)) THEN RAISE EXCEPTION 'Waqtiga ama akoonnadu sax ma aha.'; END IF;
  -- An early clock-in may start up to one hour before the shift.
  IF r.scheduled_start_at IS NOT NULL AND (_clock_in<r.scheduled_start_at-interval '60 minutes' OR _clock_in>=r.scheduled_end_at) THEN RAISE EXCEPTION 'Saxitaanka ku hay galinka diiwaankan.'; END IF;
  UPDATE public.attendance_records SET clock_in_at=_clock_in,clock_out_at=_clock_out,covered_account_ids=ARRAY(SELECT DISTINCT a FROM unnest(_accounts) a),is_late=CASE WHEN scheduled_start_at IS NULL THEN is_late ELSE _clock_in>scheduled_start_at+make_interval(mins=>grace_minutes) END,late_minutes=CASE WHEN scheduled_start_at IS NULL THEN late_minutes ELSE greatest(0,ceil(extract(epoch FROM _clock_in-scheduled_start_at-make_interval(mins=>grace_minutes))/60)::integer) END WHERE id=r.id;
  PERFORM public.log_admin_action(auth.uid(),'Saxitaanka Xaadiriska',r.id::text);
END $function$;