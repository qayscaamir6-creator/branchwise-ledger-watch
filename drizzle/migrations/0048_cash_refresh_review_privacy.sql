CREATE OR REPLACE FUNCTION public.confirm_cash_refresh_review(_review_id uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v public.cash_refresh_reviews; row jsonb; b public.branches; c public.cashier_balances; r public.cash_requests; before numeric; bal numeric; n integer := 0; own uuid;
BEGIN
 SELECT * INTO v FROM public.cash_refresh_reviews WHERE id=_review_id AND user_id=auth.uid() FOR UPDATE;
 IF v.id IS NULL THEN RAISE EXCEPTION 'Liiska lama helin ama ma lihid ogolaansho.'; END IF;
 IF v.confirmed_at IS NOT NULL THEN RAISE EXCEPTION 'Liiskan hore ayaa loo kaydiyay.'; END IF;
 IF v.created_at < now()-interval '15 minutes' THEN RAISE EXCEPTION 'Liisku wuu dhacay. Soo geli sawirka mar kale.'; END IF;
 SELECT branch_id INTO own FROM public.profiles WHERE user_id=auth.uid();
 FOR row IN SELECT value FROM jsonb_array_elements(v.rows) ORDER BY value->>'branchId' LOOP
 SELECT * INTO b FROM public.branches WHERE id=(row->>'branchId')::uuid FOR UPDATE;
 IF b.id IS NULL OR NOT public.cash_can_write(b.id) THEN RAISE EXCEPTION 'Ma lihid awoodda kaydinta meheraddan.'; END IF;
 IF regexp_replace(upper(b.mobcash_id),'[^A-Z0-9]','','g') IS DISTINCT FROM row->>'mobcashId' THEN RAISE EXCEPTION 'Mobcash ID-ga waa la beddelay. Soo geli sawirka mar kale.'; END IF;
 bal := (row->>'balance')::numeric;
 IF bal IS NULL OR bal < 0 OR bal > 10000000 THEN RAISE EXCEPTION 'Hadhaagu sax ma aha.'; END IF;
 SELECT * INTO r FROM public.cash_requests WHERE branch_id=b.id AND status IN ('pending','sent') FOR UPDATE;
 IF r.status='pending' THEN RAISE EXCEPTION 'Admin Guud weli ma xaqiijin in lacagta la diray.'; END IF;
 INSERT INTO public.cashier_balances(branch_id) VALUES(b.id) ON CONFLICT DO NOTHING;
 SELECT mobcash INTO before FROM public.cashier_balances WHERE branch_id=b.id FOR UPDATE;
 IF before IS DISTINCT FROM (row->>'oldBalance')::numeric THEN RAISE EXCEPTION 'Hadhaagu wuu is beddelay. Soo geli sawir Refresh cusub.'; END IF;
 UPDATE public.cashier_balances SET mobcash=bal, updated_at=now() WHERE branch_id=b.id RETURNING * INTO c;
 INSERT INTO public.cash_refresh_history(review_id,branch_id,mobcash_id,balance_before,balance_after,created_by,staff_name) VALUES(v.id,b.id,b.mobcash_id,before,bal,auth.uid(),v.actor);
 INSERT INTO public.cashier_transactions(branch_id,kind,amount,staff_name,created_by,mobcash_after,zaad_after,edahab_after) VALUES(b.id,'adjust',bal-before,v.actor,auth.uid(),c.mobcash,c.zaad,c.edahab);
 IF r.status='sent' THEN UPDATE public.cash_requests SET status='received',received_at=now(),received_by=auth.uid(),received_staff_name=v.actor,synced_balance=bal,refresh_path=NULL,balance_before=before,balance_after=bal WHERE id=r.id; END IF;
 INSERT INTO public.internal_messages(kind,sender_user_id,sender_branch_id,recipient_branch_id,is_broadcast,body) VALUES('cash_request',auth.uid(),own,NULL,false,(CASE WHEN r.status='sent' THEN '✅ Lacagtii Way Soo Dhacday! • Meheradda: ' ELSE '✅ Hadhaaga waa la cusboonaysiiyay! • Meheradda: ' END)||b.name||' • Hadhaagii Hore: '||public.cash_money(before)||' • Hadhaaga Cusub: '||public.cash_money(bal));
 n:=n+1;
 END LOOP;
 IF n=0 THEN RAISE EXCEPTION 'Meherad la waafajiyay lama helin.'; END IF;
 UPDATE public.cash_refresh_reviews SET confirmed_at=now() WHERE id=v.id;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.confirm_cash_refresh_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_cash_refresh_review(uuid) TO authenticated;
ALTER POLICY cash_refresh_history_read ON public.cash_refresh_history USING ((select public.feature_access('cash')) AND ((select public.has_role((select auth.uid()),'admin')) OR branch_id IN (SELECT public.my_cashier_ids())));
