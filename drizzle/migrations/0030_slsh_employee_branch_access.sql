CREATE POLICY "Branches read own SLSH entries" ON public.slsh_ledger_entries FOR SELECT TO authenticated USING (public.is_branch_member((select auth.uid()), branch_id));
CREATE OR REPLACE FUNCTION public.save_slsh_withdrawal(_batch_date date, _notes text, _items jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid := auth.uid(); item jsonb; bid uuid; amt numeric; total numeric := 0; new_batch uuid; n int; main_actor boolean;
BEGIN
main_actor := public.has_role(actor, 'admin') AND public.has_role(actor, 'main_admin');
IF actor IS NULL OR NOT (main_actor OR public.is_assigned_branch_user(actor)) THEN RAISE EXCEPTION 'Ma lihid oggolaanshaha kaydinta lacag-bixinta SLSH.'; END IF;
IF _batch_date IS NULL OR _batch_date > (now() AT TIME ZONE 'Africa/Mogadishu')::date THEN RAISE EXCEPTION 'Taariikhda lacag-bixinta sax ma aha.'; END IF;
IF _items IS NULL OR jsonb_typeof(_items) <> 'array' THEN RAISE EXCEPTION 'Liiska lacag-bixinta waa madhan yahay.'; END IF;
n := jsonb_array_length(_items);
IF n < 1 OR n > 100 THEN RAISE EXCEPTION 'Liiska lacag-bixinta waa inuu lahaado 1 ilaa 100 saf.'; END IF;
INSERT INTO public.slsh_withdrawal_batches(batch_date,total_amount,notes,created_by,created_label) VALUES (_batch_date,1,left(COALESCE(btrim(_notes),''),500),actor,COALESCE(public.admin_label(actor),(SELECT b.name FROM public.profiles p JOIN public.branches b ON b.id=p.branch_id WHERE p.user_id=actor),'')) RETURNING id INTO new_batch;
FOR item IN SELECT * FROM jsonb_array_elements(_items) LOOP
BEGIN bid := (item->>'branch_id')::uuid; amt := round((item->>'amount')::numeric,2); EXCEPTION WHEN others THEN RAISE EXCEPTION 'Saf ka mid ah liiska sax ma aha.'; END;
IF NOT main_actor AND NOT public.is_branch_member(actor,bid) THEN RAISE EXCEPTION 'Waxaad lacag ka jari kartaa meheraddaada oo keliya.'; END IF;
IF bid IS NULL OR NOT EXISTS(SELECT 1 FROM public.branches b WHERE b.id=bid) THEN RAISE EXCEPTION 'Saf kasta waa inuu lahaado meherad la doortay.'; END IF;
IF amt IS NULL OR amt::text IN ('NaN','Infinity','-Infinity') OR amt<=0 OR amt>999999999999 THEN RAISE EXCEPTION 'Lacagta SLSH ee saf kasta waa inay ka badnaato 0.'; END IF;
INSERT INTO public.slsh_ledger_entries(batch_id,branch_id,source_name,amount) VALUES(new_batch,bid,left(COALESCE(btrim(item->>'source_name'),''),120),-amt); total := total+amt;
END LOOP;
INSERT INTO public.slsh_ledger_entries(batch_id,branch_id,source_name,amount) VALUES(new_batch,NULL,'Withdrawal Money',total);
UPDATE public.slsh_withdrawal_batches SET total_amount=total WHERE id=new_batch;
PERFORM public.log_admin_action(actor,'Lacag-bixin SLSH la kaydiyay',to_char(_batch_date,'DD/MM/YYYY') || ' • ' || n || ' saf • Wadarta: SLSH ' || total::text);
RETURN new_batch;
END; $$;
REVOKE ALL ON FUNCTION public.save_slsh_withdrawal(date,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_slsh_withdrawal(date,text,jsonb) TO authenticated;
COMMENT ON FUNCTION public.save_slsh_withdrawal(date,text,jsonb) IS 'Atomic SLSH posting service shared by screenshot confirmation and future authenticated merchant integrations; staff are strictly branch scoped.';