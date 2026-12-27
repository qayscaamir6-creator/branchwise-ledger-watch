CREATE OR REPLACE FUNCTION public.attendance_previous_shift_ended(_started timestamptz, _ended timestamptz, _next_start timestamptz, _now timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
 SELECT _started < _next_start AND (_ended IS NULL OR _ended <= _now);
$$;
REVOKE ALL ON FUNCTION public.attendance_previous_shift_ended(timestamptz,timestamptz,timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attendance_previous_shift_ended(timestamptz,timestamptz,timestamptz,timestamptz) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.clock_in_accounts(_staff_id uuid, _shift text, _accounts uuid[])
RETURNS public.attendance_records LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE s public.staff_members; cfg public.attendance_settings; tm record; rec public.attendance_records; ts timestamptz := clock_timestamp(); own_branch uuid; st time; en time; k text; accts uuid[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'branch') OR NOT public.feature_access('attendance',true) THEN RAISE EXCEPTION 'Ma lihid awoodda xaadiriska.' USING ERRCODE='42501'; END IF;
  SELECT branch_id INTO own_branch FROM public.profiles WHERE user_id=auth.uid();
  SELECT * INTO s FROM public.staff_members WHERE id=_staff_id AND active FOR UPDATE;
  IF s.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.staff_account_assignments WHERE staff_id=s.id AND branch_id=own_branch) THEN RAISE EXCEPTION 'Shaqaalahan laguma xilsaarin meheraddan.' USING ERRCODE='42501'; END IF;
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
  -- Own forgotten shifts close immediately. A colleague's earlier shift must have reached its scheduled end.
  UPDATE public.attendance_records a SET clock_out_at=ts
   WHERE a.clock_out_at IS NULL AND a.id IS DISTINCT FROM rec.id
     AND (a.staff_id=s.id
       OR ((a.branch_id=own_branch OR a.branch_id=ANY(accts) OR a.covered_account_ids && accts)
           AND NOT (a.work_date=tm.work_date AND COALESCE(a.shift_key,a.shift)=k)
           AND public.attendance_previous_shift_ended(COALESCE(a.scheduled_start_at,a.clock_in_at),a.scheduled_end_at,tm.starts_at,ts)));
  IF rec.id IS NOT NULL THEN
    UPDATE public.attendance_records a SET clock_out_at=NULL, covered_account_ids=ARRAY(SELECT DISTINCT x FROM unnest(a.covered_account_ids || accts) x)
     WHERE a.id=rec.id RETURNING * INTO rec;
    RETURN rec;
  END IF;
  INSERT INTO public.attendance_records(branch_id,user_id,staff_id,shift,shift_key,work_date,clock_in_at,shift_start_time,is_late,late_minutes,covered_account_ids,penalty_amount,grace_minutes,scheduled_start_at,scheduled_end_at)
  VALUES(own_branch,auth.uid(),s.id,CASE WHEN k='night' THEN 'night' ELSE 'day' END,k,tm.work_date,ts,st,tm.is_late,tm.late_minutes,accts,cfg.late_penalty,cfg.grace_minutes,tm.starts_at,tm.ends_at) RETURNING * INTO rec;
  IF tm.is_late THEN INSERT INTO public.internal_messages(kind,sender_user_id,sender_branch_id,is_broadcast,body) VALUES('attendance_late',auth.uid(),own_branch,false,'Daahay ⏰ — '||s.full_name||' • '||tm.late_minutes||' daqiiqo • Ganaax: $'||cfg.late_penalty); END IF;
  RETURN rec;
END $function$;