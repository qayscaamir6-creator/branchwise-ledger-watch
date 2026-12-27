ALTER TABLE public.cashier_balances ADD COLUMN threshold numeric(14,2) NOT NULL DEFAULT 100;
ALTER TABLE public.cashier_balances ADD CONSTRAINT cashier_balances_threshold_range CHECK (threshold >= 0 AND threshold <= 10000000);
ALTER TABLE public.cash_requests ADD COLUMN sent_receipt_path text, ADD COLUMN refresh_path text, ADD COLUMN balance_before numeric(14,2), ADD COLUMN balance_after numeric(14,2);

DROP FUNCTION public.cashier_overview();
CREATE FUNCTION public.cashier_overview()
RETURNS TABLE(branch_id uuid, branch_number integer, name text, mobcash_id text, mobcash numeric, zaad numeric, edahab numeric, updated_at timestamptz, threshold numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT b.id, b.branch_number, b.name, b.mobcash_id, COALESCE(c.mobcash,0), COALESCE(c.zaad,0), COALESCE(c.edahab,0), c.updated_at, COALESCE(c.threshold,100)
  FROM public.branches b LEFT JOIN public.cashier_balances c ON c.branch_id = b.id
  WHERE public.feature_access('cash')
    AND ((public.has_role(auth.uid(),'admin') AND NOT b.hidden) OR b.id IN (SELECT public.my_cashier_ids()))
  ORDER BY b.branch_number
$$;

-- Deji Cashier-ka: Admin Guud only.
CREATE FUNCTION public.set_cashier_setup(_branch_id uuid, _mobcash_id text, _mobcash numeric, _zaad numeric, _edahab numeric, _threshold numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE nm text; mid text := btrim(COALESCE(_mobcash_id,'')); old public.cashier_balances; c public.cashier_balances;
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa dejin kara Cashier-ka.' USING ERRCODE='42501'; END IF;
  IF length(mid) > 30 OR mid !~ '^[A-Za-z0-9 -]*$' THEN RAISE EXCEPTION 'Mobcash ID-gu sax ma aha.'; END IF;
  IF _mobcash IS NULL OR _zaad IS NULL OR _edahab IS NULL OR _threshold IS NULL
     OR EXISTS (SELECT 1 FROM unnest(ARRAY[_mobcash,_zaad,_edahab]) v WHERE v < -10000000 OR v > 10000000)
     OR _threshold < 0 OR _threshold > 10000000 THEN
    RAISE EXCEPTION 'Geli hadhaaga iyo xadka digniinta oo sax ah.';
  END IF;
  UPDATE public.branches SET mobcash_id = mid WHERE id = _branch_id RETURNING name INTO nm;
  IF nm IS NULL THEN RAISE EXCEPTION 'Meheraddan lama helin.'; END IF;
  INSERT INTO public.cashier_balances(branch_id) VALUES (_branch_id) ON CONFLICT (branch_id) DO NOTHING;
  SELECT * INTO old FROM public.cashier_balances WHERE branch_id = _branch_id FOR UPDATE;
  UPDATE public.cashier_balances SET mobcash = round(_mobcash,2), zaad = round(_zaad,2), edahab = round(_edahab,2), threshold = round(_threshold,2), updated_at = now()
  WHERE branch_id = _branch_id RETURNING * INTO c;
  IF (old.mobcash, old.zaad, old.edahab) IS DISTINCT FROM (c.mobcash, c.zaad, c.edahab) THEN
    INSERT INTO public.cashier_transactions(branch_id, kind, amount, staff_name, created_by, mobcash_after, zaad_after, edahab_after)
    VALUES (_branch_id, 'adjust', 0, COALESCE(public.admin_label(auth.uid()),'Admin Guud'), auth.uid(), c.mobcash, c.zaad, c.edahab);
  END IF;
  PERFORM public.log_admin_action(auth.uid(), 'Cashier la dejiyay', nm || ' — #' || mid || ' • Mobcash ' || public.cash_money(c.mobcash) || ' • Xadka ' || public.cash_money(c.threshold));
END $$;

-- Balances can no longer be typed by employees.
CREATE OR REPLACE FUNCTION public.sync_cashier_balances(_branch_id uuid, _mobcash numeric DEFAULT NULL, _zaad numeric DEFAULT NULL, _edahab numeric DEFAULT NULL, _staff_id uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE c public.cashier_balances;
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara hadhaaga Cashier-ka.' USING ERRCODE='42501'; END IF;
  IF (_mobcash IS NULL AND _zaad IS NULL AND _edahab IS NULL)
     OR EXISTS (SELECT 1 FROM unnest(ARRAY[_mobcash,_zaad,_edahab]) v WHERE v IS NOT NULL AND (v < -10000000 OR v > 10000000)) THEN
    RAISE EXCEPTION 'Geli hadhaaga saxda ah.';
  END IF;
  INSERT INTO public.cashier_balances(branch_id) VALUES (_branch_id) ON CONFLICT (branch_id) DO NOTHING;
  UPDATE public.cashier_balances SET mobcash = COALESCE(round(_mobcash,2), mobcash), zaad = COALESCE(round(_zaad,2), zaad), edahab = COALESCE(round(_edahab,2), edahab), updated_at = now()
  WHERE branch_id = _branch_id RETURNING * INTO c;
  INSERT INTO public.cashier_transactions(branch_id, kind, amount, staff_name, created_by, mobcash_after, zaad_after, edahab_after)
  VALUES (_branch_id, 'adjust', 0, COALESCE(public.admin_label(auth.uid()),'Admin Guud'), auth.uid(), c.mobcash, c.zaad, c.edahab);
END $$;

-- The typed confirmation is replaced by the managment.io refresh screenshot.
CREATE OR REPLACE FUNCTION public.confirm_cash_received(_request_id uuid, _exact_balance numeric DEFAULT NULL, _staff_id uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  RAISE EXCEPTION 'Fadlan cusboonaysii app-ka, kadibna soo geli sawirka Refresh-ka ee managment.io.';
END $$;

DROP FUNCTION public.mark_cash_sent(uuid);
CREATE FUNCTION public.mark_cash_sent(_request_id uuid, _receipt_path text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.cash_requests; b public.branches;
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa xaqiijin kara in lacagta la diray.' USING ERRCODE='42501'; END IF;
  IF _receipt_path IS NOT NULL AND _receipt_path <> 'admin/cash/' || _request_id::text || '-sent.jpg' THEN RAISE EXCEPTION 'Rasiidka lama aqbalin.'; END IF;
  UPDATE public.cash_requests SET status='sent', sent_at=now(), sent_by=auth.uid(), sent_receipt_path=_receipt_path WHERE id=_request_id AND status='pending' RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Dalabkan ma sugayo lacag.'; END IF;
  SELECT * INTO b FROM public.branches WHERE id = r.branch_id;
  INSERT INTO public.internal_messages(kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body)
  VALUES ('cash_request', auth.uid(), NULL, COALESCE(r.notify_branch_id, r.branch_id), false,
    'Lacagtii Waa La Diray — Sugaya Refresh ⏳ • ' || b.name || ' • ' || public.cash_money(r.amount)
    || '. Marka ay Cashier-ka ku soo dhacdo, REFRESH ku samee managment.io, kadibna taabo "Soo Geli Sawirka Refresh-ka 📸".');
END $$;

-- Checked as the signed-in employee before the screenshot is read.
CREATE FUNCTION public.cash_refresh_precheck(_request_id uuid, _staff_id uuid DEFAULT NULL)
RETURNS TABLE(branch_id uuid, branch_name text, mobcash_id text, actor text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.cash_requests;
BEGIN
  SELECT * INTO r FROM public.cash_requests WHERE id = _request_id;
  IF r.id IS NULL OR NOT public.has_role(auth.uid(),'branch') OR NOT public.cash_can_write(r.branch_id) THEN
    RAISE EXCEPTION 'Ma lihid awoodda xaqiijinta lacagtan.' USING ERRCODE='42501';
  END IF;
  IF r.status <> 'sent' THEN RAISE EXCEPTION 'Lacagtan weli Admin Guud ma xaqiijin in la diray.'; END IF;
  RETURN QUERY SELECT b.id, b.name, b.mobcash_id, public.cash_actor_name(_staff_id) FROM public.branches b WHERE b.id = r.branch_id;
END $$;

-- Written only by the app's server after it read the screenshot.
CREATE FUNCTION public.apply_cash_refresh(_request_id uuid, _user_id uuid, _actor text, _balance numeric, _path text)
RETURNS TABLE(old_balance numeric, new_balance numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.cash_requests; b public.branches; c public.cashier_balances; own uuid; before numeric; bal numeric := round(_balance, 2); who text := left(COALESCE(NULLIF(btrim(_actor),''),'Shaqaale'), 120);
BEGIN
  SELECT * INTO r FROM public.cash_requests WHERE id = _request_id FOR UPDATE;
  IF r.id IS NULL OR r.status <> 'sent' THEN RAISE EXCEPTION 'Dalabkan ma sugayo sawirka Refresh-ka.'; END IF;
  IF bal IS NULL OR bal < 0 OR bal > 10000000 THEN RAISE EXCEPTION 'Hadhaaga sawirka laga akhriyay sax ma aha.'; END IF;
  IF _path IS DISTINCT FROM r.branch_id::text || '/cash/' || r.id::text || '-refresh.jpg' THEN RAISE EXCEPTION 'Sawirka lama aqbalin.'; END IF;
  INSERT INTO public.cashier_balances(branch_id) VALUES (r.branch_id) ON CONFLICT (branch_id) DO NOTHING;
  SELECT mobcash INTO before FROM public.cashier_balances WHERE branch_id = r.branch_id FOR UPDATE;
  UPDATE public.cashier_balances SET mobcash = bal, updated_at = now() WHERE branch_id = r.branch_id RETURNING * INTO c;
  UPDATE public.cash_requests SET status='received', received_at=now(), received_by=_user_id, received_staff_name=who, synced_balance=bal,
    refresh_path=_path, balance_before=before, balance_after=bal WHERE id = r.id;
  INSERT INTO public.cashier_transactions(branch_id, kind, amount, staff_name, created_by, mobcash_after, zaad_after, edahab_after)
  VALUES (r.branch_id, 'topup', r.amount, who, _user_id, c.mobcash, c.zaad, c.edahab);
  SELECT * INTO b FROM public.branches WHERE id = r.branch_id;
  SELECT p.branch_id INTO own FROM public.profiles p WHERE p.user_id = _user_id;
  INSERT INTO public.internal_messages(kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body)
  VALUES ('cash_request', _user_id, own, NULL, false,
    '✅ Lacagtii Way Soo Dhacday! • Meheradda: ' || b.name || ' • Hadhaagii Hore: ' || public.cash_money(before) || ' • Hadhaaga Cusub: ' || public.cash_money(bal));
  RETURN QUERY SELECT before, bal;
END $$;

REVOKE EXECUTE ON FUNCTION public.cashier_overview(), public.set_cashier_setup(uuid,text,numeric,numeric,numeric,numeric), public.mark_cash_sent(uuid,text), public.cash_refresh_precheck(uuid,uuid), public.apply_cash_refresh(uuid,uuid,text,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cashier_overview(), public.set_cashier_setup(uuid,text,numeric,numeric,numeric,numeric), public.mark_cash_sent(uuid,text), public.cash_refresh_precheck(uuid,uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.apply_cash_refresh(uuid,uuid,text,numeric,text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.apply_cash_refresh(uuid,uuid,text,numeric,text) TO service_role;