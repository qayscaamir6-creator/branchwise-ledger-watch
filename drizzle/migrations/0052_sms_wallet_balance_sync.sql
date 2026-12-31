ALTER TABLE public.cashier_balances ADD COLUMN zaad_slsh numeric(18,2), ADD COLUMN edahab_slsh numeric(18,2), ADD COLUMN zaad_sms_at timestamptz, ADD COLUMN edahab_sms_at timestamptz, ADD COLUMN zaad_slsh_sms_at timestamptz, ADD COLUMN edahab_slsh_sms_at timestamptz;
CREATE TABLE public.branch_sms_links (branch_id uuid PRIMARY KEY REFERENCES public.branches(id) ON DELETE CASCADE, token text NOT NULL UNIQUE DEFAULT (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.branch_sms_links TO authenticated;
GRANT ALL ON public.branch_sms_links TO service_role;
ALTER TABLE public.branch_sms_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin Guud reads SMS links" ON public.branch_sms_links FOR SELECT TO authenticated USING (public.has_role((select auth.uid()),'main_admin'));
CREATE TABLE public.sms_balance_events (branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE, wallet text NOT NULL CHECK(wallet IN ('zaad','edahab')), currency text NOT NULL CHECK(currency IN ('USD','SLSH')), event_key text NOT NULL, balance numeric(18,2) NOT NULL, event_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(branch_id, wallet, currency, event_key));
GRANT ALL ON public.sms_balance_events TO service_role;
ALTER TABLE public.sms_balance_events ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.ensure_branch_sms_link(_branch_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE _token text;
BEGIN
 IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa samayn kara link-ga SMS.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.branches WHERE id=_branch_id AND NOT hidden) THEN RAISE EXCEPTION 'Meheradda lama heli karo.'; END IF;
 INSERT INTO public.branch_sms_links(branch_id) VALUES(_branch_id) ON CONFLICT(branch_id) DO NOTHING;
 SELECT token INTO _token FROM public.branch_sms_links WHERE branch_id=_branch_id;
 RETURN _token;
END $$;
REVOKE ALL ON FUNCTION public.ensure_branch_sms_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_branch_sms_link(uuid) TO authenticated;
CREATE FUNCTION public.apply_sms_balance_sync(_token text, _shop text, _wallet text, _currency text, _balance numeric, _event_key text, _event_at timestamptz DEFAULT NULL) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE _branch uuid; _current public.cashier_balances%ROWTYPE; _last timestamptz; _at timestamptz:=coalesce(_event_at,clock_timestamp()); _count integer;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Lama oggola.'; END IF;
 SELECT b.id INTO _branch FROM public.branch_sms_links l JOIN public.branches b ON b.id=l.branch_id WHERE l.token=_token AND lower(btrim(b.name))=lower(btrim(_shop)) AND NOT b.hidden;
 IF _branch IS NULL THEN RETURN 'unauthorized'; END IF;
 IF _wallet IS NULL OR _wallet NOT IN ('zaad','edahab') OR _currency IS NULL OR _currency NOT IN ('USD','SLSH') OR _balance IS NULL OR _balance<0 OR _balance>1000000000000 OR _balance<>round(_balance,2) OR _event_key IS NULL OR _event_key !~ '^[a-f0-9]{64}$' OR _at>now()+interval '5 minutes' THEN RAISE EXCEPTION 'Fariinta hadhaaga sax ma aha.'; END IF;
 INSERT INTO public.cashier_balances(branch_id) VALUES(_branch) ON CONFLICT(branch_id) DO NOTHING;
 SELECT * INTO _current FROM public.cashier_balances WHERE branch_id=_branch FOR UPDATE;
 _last:=CASE WHEN _wallet='zaad' AND _currency='USD' THEN _current.zaad_sms_at WHEN _wallet='edahab' AND _currency='USD' THEN _current.edahab_sms_at WHEN _wallet='zaad' THEN _current.zaad_slsh_sms_at ELSE _current.edahab_slsh_sms_at END;
 INSERT INTO public.sms_balance_events(branch_id,wallet,currency,event_key,balance,event_at) VALUES(_branch,_wallet,_currency,_event_key,_balance,_at) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS _count=ROW_COUNT;
 IF _count=0 THEN RETURN 'duplicate'; END IF;
 IF _last IS NOT NULL AND _at<=_last THEN RETURN 'stale'; END IF;
 UPDATE public.cashier_balances SET zaad=CASE WHEN _wallet='zaad' AND _currency='USD' THEN _balance ELSE zaad END, edahab=CASE WHEN _wallet='edahab' AND _currency='USD' THEN _balance ELSE edahab END, zaad_slsh=CASE WHEN _wallet='zaad' AND _currency='SLSH' THEN _balance ELSE zaad_slsh END, edahab_slsh=CASE WHEN _wallet='edahab' AND _currency='SLSH' THEN _balance ELSE edahab_slsh END, zaad_sms_at=CASE WHEN _wallet='zaad' AND _currency='USD' THEN _at ELSE zaad_sms_at END, edahab_sms_at=CASE WHEN _wallet='edahab' AND _currency='USD' THEN _at ELSE edahab_sms_at END, zaad_slsh_sms_at=CASE WHEN _wallet='zaad' AND _currency='SLSH' THEN _at ELSE zaad_slsh_sms_at END, edahab_slsh_sms_at=CASE WHEN _wallet='edahab' AND _currency='SLSH' THEN _at ELSE edahab_slsh_sms_at END, updated_at=clock_timestamp() WHERE branch_id=_branch;
 RETURN 'updated';
END $$;
REVOKE ALL ON FUNCTION public.apply_sms_balance_sync(text,text,text,text,numeric,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_sms_balance_sync(text,text,text,text,numeric,text,timestamptz) TO service_role;