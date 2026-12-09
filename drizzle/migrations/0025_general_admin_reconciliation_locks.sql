ALTER POLICY "Branch corrects its own closing; admin any" ON public.daily_closings USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)));
ALTER POLICY "Branch submits its own closing; admin any" ON public.daily_closings WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) OR (NOT (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) AND public.is_branch_member((SELECT auth.uid()), branch_id)));
ALTER POLICY "Only admin deletes closings" ON public.daily_closings USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)));
ALTER POLICY "Only admin changes the commission" ON public.daily_reports USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) AND updated_by = (SELECT auth.uid()));
ALTER POLICY "Only admin sets the commission" ON public.daily_reports WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) AND updated_by = (SELECT auth.uid()));
CREATE OR REPLACE FUNCTION public.guard_reconciliation_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE general_admin boolean := COALESCE(public.has_role(auth.uid(), 'main_admin'::public.app_role), false);
BEGIN
 IF auth.uid() IS NULL AND auth.role() = 'service_role' THEN RETURN NEW; END IF;
 IF NOT general_admin THEN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'Xisaabta waa la diray. Admin Guud oo keliya ayaa wax ka beddeli kara.'; END IF;
  IF auth.uid() IS NULL OR COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false) OR NOT public.is_branch_member(auth.uid(), NEW.branch_id) THEN RAISE EXCEPTION 'Admin Guud ama meheradda xisaabta leh oo keliya ayaa soo gudbin kara.'; END IF;
  IF NEW.deducted_amount IS DISTINCT FROM 0::numeric THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa lacag ka jari kara xisaabta.'; END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER a_guard_reconciliation_write BEFORE INSERT OR UPDATE ON public.daily_closings FOR EACH ROW EXECUTE FUNCTION public.guard_reconciliation_write();
CREATE OR REPLACE FUNCTION public.guard_branch_target_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF NEW.target_amount IS DISTINCT FROM OLD.target_amount AND NOT COALESCE(public.has_role(auth.uid(), 'main_admin'::public.app_role), false) AND NOT (auth.uid() IS NULL AND auth.role() = 'service_role') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara raasamaalka laga rabo.'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER a_guard_branch_target_write BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.guard_branch_target_write();
CREATE OR REPLACE FUNCTION public.save_reconciliation_rows(_rows jsonb) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE item jsonb; branch uuid; work_date date; amount numeric; deduction numeric; general_admin boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Fadlan soo gal.'; END IF;
 general_admin := COALESCE(public.has_role(auth.uid(), 'main_admin'::public.app_role), false);
 IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Xisaabta lama xaqiijin karo.'; END IF;
 IF jsonb_array_length(_rows) < 1 OR jsonb_array_length(_rows) > 100 THEN RAISE EXCEPTION 'Xisaabta lama xaqiijin karo.'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(_rows) LOOP
  branch := (item->>'branch_id')::uuid; work_date := (item->>'closing_date')::date; amount := (item->>'submitted_amount')::numeric;
  IF branch IS NULL OR work_date IS NULL OR amount IS NULL THEN RAISE EXCEPTION 'Xisaabta lama xaqiijin karo.'; END IF;
  IF NOT general_admin AND item ? 'deducted_amount' THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa lacag ka jari kara xisaabta.'; END IF;
  deduction := CASE WHEN general_admin THEN COALESCE((item->>'deducted_amount')::numeric, 0) ELSE 0 END;
  IF general_admin THEN
   INSERT INTO public.daily_closings(branch_id,closing_date,submitted_amount,deducted_amount,closing_balance,notes,submitted_by) VALUES(branch,work_date,amount,deduction,amount-deduction,COALESCE(item->>'notes',''),auth.uid())
   ON CONFLICT (branch_id,closing_date) DO UPDATE SET submitted_amount=EXCLUDED.submitted_amount,deducted_amount=EXCLUDED.deducted_amount,notes=EXCLUDED.notes;
  ELSE
   IF EXISTS (SELECT 1 FROM public.daily_closings WHERE branch_id=branch AND closing_date=work_date) THEN RAISE EXCEPTION 'Xisaabta waa la diray. Admin Guud oo keliya ayaa wax ka beddeli kara.'; END IF;
   INSERT INTO public.daily_closings(branch_id,closing_date,submitted_amount,deducted_amount,closing_balance,notes,submitted_by) VALUES(branch,work_date,amount,0,amount,COALESCE(item->>'notes',''),auth.uid());
  END IF;
 END LOOP;
END;
$$;