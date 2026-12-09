ALTER TABLE public.daily_closings ADD COLUMN submitted_amount numeric, ADD COLUMN deducted_amount numeric NOT NULL DEFAULT 0;
UPDATE public.daily_closings SET submitted_amount = closing_balance;
COMMENT ON COLUMN public.daily_closings.closing_balance IS 'Calculated remaining balance: submitted_amount minus deducted_amount; retained for ledger and alerts.';
CREATE OR REPLACE FUNCTION public.prepare_daily_closing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE required_amount numeric;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  NEW.branch_id := OLD.branch_id; NEW.closing_date := OLD.closing_date; NEW.created_at := OLD.created_at; NEW.shift := OLD.shift;
 END IF;
 SELECT target_amount INTO required_amount FROM public.branches WHERE id = NEW.branch_id;
 IF required_amount IS NULL THEN RAISE EXCEPTION 'Meheradda lama helin'; END IF;
 IF auth.uid() IS NOT NULL AND NOT COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false) THEN
  IF (TG_OP = 'INSERT' AND NEW.deducted_amount <> 0) OR (TG_OP = 'UPDATE' AND NEW.deducted_amount IS DISTINCT FROM OLD.deducted_amount) THEN
   RAISE EXCEPTION 'Kaliya Admin ayaa lacag ka jari kara xisaabta.';
  END IF;
 END IF;
 -- Legacy callers still submit closing_balance; convert it without losing Admin deductions.
 IF NEW.submitted_amount IS NULL THEN NEW.submitted_amount := NEW.closing_balance + NEW.deducted_amount;
 ELSIF TG_OP = 'UPDATE' AND NEW.closing_balance IS DISTINCT FROM OLD.closing_balance AND NEW.submitted_amount IS NOT DISTINCT FROM OLD.submitted_amount AND NEW.deducted_amount IS NOT DISTINCT FROM OLD.deducted_amount THEN
  NEW.submitted_amount := NEW.closing_balance + NEW.deducted_amount;
 END IF;
 IF NEW.submitted_amount IS NULL OR NEW.submitted_amount < 0 OR NEW.submitted_amount::text IN ('NaN','Infinity','-Infinity') OR NEW.deducted_amount < 0 OR NEW.deducted_amount::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Geli lacag sax ah oo aan ka yarayn eber.'; END IF;
 IF NEW.closing_date > (now() AT TIME ZONE 'Africa/Mogadishu')::date THEN RAISE EXCEPTION 'Taariikh mustaqbal ah lama oggola.'; END IF;
 NEW.submitted_amount := round(NEW.submitted_amount, 2); NEW.deducted_amount := round(NEW.deducted_amount, 2);
 NEW.closing_balance := NEW.submitted_amount - NEW.deducted_amount;
 NEW.target_amount := required_amount; NEW.submitted_by := COALESCE(auth.uid(), NEW.submitted_by); NEW.updated_at := now();
 IF TG_OP = 'INSERT' OR OLD.shift IS NULL OR (NEW.submitted_amount IS DISTINCT FROM OLD.submitted_amount AND NOT COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false)) THEN NEW.shift := public.active_work_shift(NEW.branch_id, now()); END IF;
 RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.save_reconciliation_rows(_rows jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE item jsonb; branch uuid; work_date date; amount numeric; deduction numeric; admin boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Fadlan soo gal.'; END IF;
 admin := COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false);
 IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) < 1 OR jsonb_array_length(_rows) > 100 THEN RAISE EXCEPTION 'Xisaabta lama xaqiijin karo.'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(_rows) LOOP
  branch := (item->>'branch_id')::uuid; work_date := (item->>'closing_date')::date; amount := (item->>'submitted_amount')::numeric;
  IF branch IS NULL OR work_date IS NULL OR amount IS NULL THEN RAISE EXCEPTION 'Xisaabta lama xaqiijin karo.'; END IF;
  IF NOT admin AND item ? 'deducted_amount' THEN RAISE EXCEPTION 'Kaliya Admin ayaa lacag ka jari kara xisaabta.'; END IF;
  deduction := CASE WHEN admin THEN COALESCE((item->>'deducted_amount')::numeric, 0) ELSE 0 END;
  UPDATE public.daily_closings SET submitted_amount = amount, deducted_amount = CASE WHEN admin THEN deduction ELSE deducted_amount END, notes = COALESCE(item->>'notes','') WHERE branch_id = branch AND closing_date = work_date;
  IF NOT FOUND THEN
   INSERT INTO public.daily_closings(branch_id,closing_date,submitted_amount,deducted_amount,closing_balance,notes,submitted_by)
   VALUES(branch,work_date,amount,deduction,amount-deduction,COALESCE(item->>'notes',''),auth.uid());
  END IF;
 END LOOP;
END;
$function$;
REVOKE ALL ON FUNCTION public.save_reconciliation_rows(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_reconciliation_rows(jsonb) TO authenticated, service_role;