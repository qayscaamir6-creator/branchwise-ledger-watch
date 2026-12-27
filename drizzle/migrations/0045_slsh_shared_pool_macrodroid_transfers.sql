CREATE TABLE public.branch_webhooks (
  branch_id uuid PRIMARY KEY REFERENCES public.branches(id) ON DELETE CASCADE,
  url text NOT NULL CHECK (url ~ '^https://trigger\.macrodroid\.com/[A-Za-z0-9-]{8,80}/[A-Za-z0-9_.~-]{1,100}$'),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branch_webhooks TO authenticated;
GRANT ALL ON public.branch_webhooks TO service_role;
ALTER TABLE public.branch_webhooks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin Guud reads webhooks" ON public.branch_webhooks FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin')));
CREATE POLICY "Admin Guud adds webhooks" ON public.branch_webhooks FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin')));
CREATE POLICY "Admin Guud edits webhooks" ON public.branch_webhooks FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin')));
CREATE POLICY "Admin Guud removes webhooks" ON public.branch_webhooks FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin')));

CREATE OR REPLACE FUNCTION public.stamp_branch_webhook() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN NEW.updated_by := auth.uid(); NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER branch_webhooks_stamp BEFORE INSERT OR UPDATE ON public.branch_webhooks FOR EACH ROW EXECUTE FUNCTION public.stamp_branch_webhook();

CREATE TABLE public.slsh_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.slsh_withdrawal_batches(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  amount numeric NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text NOT NULL DEFAULT '',
  manual boolean NOT NULL DEFAULT false,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX slsh_transfers_branch_status ON public.slsh_transfers(branch_id, status);
CREATE INDEX slsh_transfers_batch ON public.slsh_transfers(batch_id);
GRANT SELECT ON public.slsh_transfers TO authenticated;
GRANT ALL ON public.slsh_transfers TO service_role;
ALTER TABLE public.slsh_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read all transfers; a shop reads its own" ON public.slsh_transfers FOR SELECT TO authenticated
  USING ((SELECT public.feature_access('slsh')) AND ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR public.is_branch_member((SELECT auth.uid()), branch_id)));
ALTER PUBLICATION supabase_realtime ADD TABLE public.slsh_transfers;

-- Owed = confirmed amounts whose transfer has not been ordered yet. "stuck" marks a transfer whose outcome is unknown.
CREATE OR REPLACE FUNCTION public.slsh_owed_balances() RETURNS TABLE(branch_id uuid, owed numeric, stuck boolean, failed boolean)
LANGUAGE sql STABLE SET search_path TO '' AS $$
  SELECT t.branch_id, SUM(t.amount), bool_or(t.status = 'sending'), bool_or(t.status = 'failed')
  FROM public.slsh_transfers t WHERE t.status <> 'sent' GROUP BY t.branch_id;
$$;

CREATE OR REPLACE FUNCTION public.save_slsh_withdrawal(_batch_date date, _notes text, _items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid := auth.uid(); item jsonb; bid uuid; amt numeric; total numeric := 0; new_batch uuid; n int; main_actor boolean;
BEGIN IF NOT public.feature_access('slsh','t') THEN RAISE EXCEPTION 'Ma lihid awoodda qaybtan.' USING ERRCODE='42501'; END IF;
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
-- The amount stays owed by the shop until its transfer to Akoonka Dhexe has been ordered.
INSERT INTO public.slsh_transfers(batch_id,branch_id,amount) VALUES(new_batch,bid,amt);
END LOOP;
INSERT INTO public.slsh_ledger_entries(batch_id,branch_id,source_name,amount) VALUES(new_batch,NULL,'Withdrawal Money',total);
UPDATE public.slsh_withdrawal_batches SET total_amount=total WHERE id=new_batch;
PERFORM public.log_admin_action(actor,'Lacag-bixin SLSH la kaydiyay',to_char(_batch_date,'DD/MM/YYYY') || ' • ' || n || ' saf • Wadarta: SLSH ' || total::text);
RETURN new_batch;
END; $function$;

-- Server-only: claims a shop's owed lines before its phone is contacted, so the same transfer is never ordered twice.
CREATE OR REPLACE FUNCTION public.claim_slsh_transfers(_branch_id uuid) RETURNS TABLE(ids uuid[], amount numeric)
LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
  WITH c AS (
    UPDATE public.slsh_transfers t SET status = 'sending', attempts = t.attempts + 1, claimed_at = now()
    WHERE t.branch_id = _branch_id AND t.status IN ('pending','failed')
    RETURNING t.id, t.amount
  )
  SELECT COALESCE(array_agg(c.id), '{}'::uuid[]), COALESCE(sum(c.amount), 0) FROM c;
$$;

CREATE OR REPLACE FUNCTION public.finish_slsh_transfers(_actor uuid, _ids uuid[], _ok boolean, _error text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE total numeric; bname text;
BEGIN
  WITH u AS (
    UPDATE public.slsh_transfers t SET status = CASE WHEN _ok THEN 'sent' ELSE 'failed' END,
      sent_at = CASE WHEN _ok THEN now() END, last_error = CASE WHEN _ok THEN '' ELSE left(COALESCE(_error,''), 200) END
    WHERE t.id = ANY(_ids) AND t.status = 'sending'
    RETURNING t.amount, t.branch_id
  )
  SELECT sum(u.amount), (SELECT b.name FROM public.branches b WHERE b.id = (SELECT max(u2.branch_id::text)::uuid FROM u u2)) INTO total, bname FROM u;
  IF total IS NOT NULL THEN
    PERFORM public.log_admin_action(_actor, CASE WHEN _ok THEN 'Wareejin SLSH la amray (MacroDroid)' ELSE 'Wareejin SLSH ma dhicin (MacroDroid)' END, COALESCE(bname,'Meherad') || ' • SLSH ' || total::text);
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_slsh_transfers(uuid), public.finish_slsh_transfers(uuid, uuid[], boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_slsh_transfers(uuid), public.finish_slsh_transfers(uuid, uuid[], boolean, text) TO service_role;

-- Admin Guud only: mark a shop's owed amount as received by hand, or reopen a transfer whose outcome is unknown.
CREATE OR REPLACE FUNCTION public.settle_slsh_transfers(_branch_id uuid, _received boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE total numeric; bname text;
BEGIN
  IF NOT (public.has_role(auth.uid(),'admin') AND public.has_role(auth.uid(),'main_admin')) OR _received IS NULL THEN
    RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara xaaladda wareejinta.' USING ERRCODE='42501';
  END IF;
  SELECT name INTO bname FROM public.branches WHERE id = _branch_id;
  IF _received THEN
    WITH u AS (UPDATE public.slsh_transfers SET status='sent', manual=true, sent_at=now(), last_error='' WHERE branch_id=_branch_id AND status <> 'sent' RETURNING amount)
    SELECT sum(amount) INTO total FROM u;
  ELSE
    WITH u AS (UPDATE public.slsh_transfers SET status='failed', last_error='Natiijada lama hubin' WHERE branch_id=_branch_id AND status='sending' RETURNING amount)
    SELECT sum(amount) INTO total FROM u;
  END IF;
  IF total IS NULL THEN RAISE EXCEPTION 'Meheraddan wax la beddelo ma leh.'; END IF;
  PERFORM public.log_admin_action(auth.uid(), CASE WHEN _received THEN 'Wareejin SLSH gacanta lagu xaqiijiyay' ELSE 'Wareejin SLSH dib loo furay' END, COALESCE(bname,'Meherad') || ' • SLSH ' || total::text);
END $$;
REVOKE EXECUTE ON FUNCTION public.settle_slsh_transfers(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_slsh_transfers(uuid, boolean) TO authenticated, service_role;