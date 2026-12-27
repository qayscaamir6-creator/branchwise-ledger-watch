ALTER TABLE public.branches DROP CONSTRAINT branches_branch_number_check;
ALTER TABLE public.branches ADD CONSTRAINT branches_branch_number_check CHECK (branch_number >= 1);
ALTER TABLE public.branches ADD COLUMN hidden boolean NOT NULL DEFAULT false, ADD COLUMN mobcash_id text NOT NULL DEFAULT '';
ALTER TABLE public.branches ADD CONSTRAINT branches_mobcash_id_length CHECK (char_length(mobcash_id) <= 30);

ALTER TABLE public.internal_messages DROP CONSTRAINT internal_messages_kind_check;
ALTER TABLE public.internal_messages ADD CONSTRAINT internal_messages_kind_check CHECK (kind = ANY (ARRAY['message','transaction','balance_low','balance_above','attendance_late','cash_request']));

INSERT INTO public.feature_registry(key,label,manager_default,employee_default,is_custom,hidden,description)
VALUES('cash','Dalabka Hadhaaga & Xisaabiyaha','view','full',false,false,'') ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.my_cashier_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT p.branch_id FROM public.profiles p
  WHERE p.user_id = auth.uid() AND p.branch_id IS NOT NULL AND public.has_role(auth.uid(),'branch')
  UNION
  SELECT a2.branch_id FROM public.profiles p
  JOIN public.staff_account_assignments a1 ON a1.branch_id = p.branch_id
  JOIN public.staff_members s ON s.id = a1.staff_id AND s.active
  JOIN public.staff_account_assignments a2 ON a2.staff_id = s.id
  WHERE p.user_id = auth.uid() AND public.has_role(auth.uid(),'branch')
$$;

CREATE OR REPLACE FUNCTION public.cash_reference_key(_reference text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT upper(regexp_replace(COALESCE(_reference,''),'[^A-Za-z0-9]','','g'))
$$;

CREATE TABLE public.cashier_balances (
  branch_id uuid PRIMARY KEY REFERENCES public.branches(id) ON DELETE CASCADE,
  mobcash numeric(14,2) NOT NULL DEFAULT 0,
  zaad numeric(14,2) NOT NULL DEFAULT 0,
  edahab numeric(14,2) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.cashier_balances TO authenticated;
GRANT ALL ON public.cashier_balances TO service_role;
ALTER TABLE public.cashier_balances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Cashier balances for admins and own cashiers" ON public.cashier_balances FOR SELECT TO authenticated
  USING ((SELECT public.feature_access('cash')) AND ((SELECT public.has_role((SELECT auth.uid()),'admin')) OR branch_id IN (SELECT public.my_cashier_ids())));

CREATE TABLE public.cash_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','received','cancelled')),
  staff_name text NOT NULL DEFAULT '',
  requested_by uuid NOT NULL,
  notify_branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  sent_by uuid,
  received_at timestamptz,
  received_by uuid,
  received_staff_name text NOT NULL DEFAULT '',
  synced_balance numeric(14,2)
);
CREATE UNIQUE INDEX cash_requests_one_active ON public.cash_requests(branch_id) WHERE status IN ('pending','sent');
CREATE INDEX cash_requests_branch_created ON public.cash_requests(branch_id, created_at DESC);
CREATE INDEX cash_requests_notify_branch ON public.cash_requests(notify_branch_id);
GRANT SELECT ON public.cash_requests TO authenticated;
GRANT ALL ON public.cash_requests TO service_role;
ALTER TABLE public.cash_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Cash requests for admins and own cashiers" ON public.cash_requests FOR SELECT TO authenticated
  USING ((SELECT public.feature_access('cash')) AND ((SELECT public.has_role((SELECT auth.uid()),'admin')) OR branch_id IN (SELECT public.my_cashier_ids())));

CREATE TABLE public.cashier_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('deposit','topup','adjust')),
  wallet text CHECK (wallet IN ('zaad','edahab')),
  amount numeric(14,2) NOT NULL DEFAULT 0,
  reference_id text,
  reference_key text,
  message text NOT NULL DEFAULT '',
  staff_name text NOT NULL DEFAULT '',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  mobcash_after numeric(14,2) NOT NULL,
  zaad_after numeric(14,2) NOT NULL,
  edahab_after numeric(14,2) NOT NULL
);
CREATE UNIQUE INDEX cashier_transactions_reference_once ON public.cashier_transactions(reference_key) WHERE reference_key IS NOT NULL;
CREATE INDEX cashier_transactions_branch_created ON public.cashier_transactions(branch_id, created_at DESC);
GRANT SELECT ON public.cashier_transactions TO authenticated;
GRANT ALL ON public.cashier_transactions TO service_role;
ALTER TABLE public.cashier_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Cashier transactions for admins and own cashiers" ON public.cashier_transactions FOR SELECT TO authenticated
  USING ((SELECT public.feature_access('cash')) AND ((SELECT public.has_role((SELECT auth.uid()),'admin')) OR branch_id IN (SELECT public.my_cashier_ids())));

INSERT INTO public.cashier_balances(branch_id) SELECT id FROM public.branches;
ALTER PUBLICATION supabase_realtime ADD TABLE public.cash_requests, public.cashier_balances, public.cashier_transactions;

CREATE OR REPLACE FUNCTION public.cash_can_write(_branch_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT auth.uid() IS NOT NULL AND public.feature_access('cash', true)
    AND (public.has_role(auth.uid(),'main_admin') OR _branch_id IN (SELECT public.my_cashier_ids()))
$$;

CREATE OR REPLACE FUNCTION public.cash_actor_name(_staff_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT COALESCE(
    (SELECT s.full_name FROM public.staff_members s WHERE s.id = _staff_id AND s.active
       AND EXISTS (SELECT 1 FROM public.staff_account_assignments a WHERE a.staff_id = s.id AND public.is_branch_member(auth.uid(), a.branch_id))),
    public.admin_label(auth.uid()),
    (SELECT NULLIF(btrim(p.full_name),'') FROM public.profiles p WHERE p.user_id = auth.uid()),
    'Shaqaale')
$$;

CREATE OR REPLACE FUNCTION public.cash_money(_amount numeric) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT CASE WHEN _amount < 0 THEN '-$' ELSE '$' END || to_char(abs(_amount), 'FM999,999,999,990.00')
$$;

CREATE OR REPLACE FUNCTION public.cashier_overview()
RETURNS TABLE(branch_id uuid, branch_number integer, name text, mobcash_id text, mobcash numeric, zaad numeric, edahab numeric, updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT b.id, b.branch_number, b.name, b.mobcash_id, COALESCE(c.mobcash,0), COALESCE(c.zaad,0), COALESCE(c.edahab,0), c.updated_at
  FROM public.branches b LEFT JOIN public.cashier_balances c ON c.branch_id = b.id
  WHERE public.feature_access('cash')
    AND ((public.has_role(auth.uid(),'admin') AND NOT b.hidden) OR b.id IN (SELECT public.my_cashier_ids()))
  ORDER BY b.branch_number
$$;

CREATE OR REPLACE FUNCTION public.request_cash_topup(_branch_id uuid, _amount numeric, _staff_id uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE b public.branches; own uuid; who text; amt numeric := round(_amount, 2); new_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(),'branch') OR NOT public.cash_can_write(_branch_id) THEN
    RAISE EXCEPTION 'Ma lihid awoodda dalabka hadhaaga ee meheraddan.' USING ERRCODE='42501';
  END IF;
  IF amt IS NULL OR amt < 1 OR amt > 1000000 THEN RAISE EXCEPTION 'Geli lacag sax ah ($1 ilaa $1,000,000).'; END IF;
  SELECT * INTO b FROM public.branches WHERE id = _branch_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.cash_requests WHERE branch_id = _branch_id AND status IN ('pending','sent')) THEN
    RAISE EXCEPTION 'Dalab hore ayaa weli u furan meheraddan.';
  END IF;
  SELECT branch_id INTO own FROM public.profiles WHERE user_id = auth.uid();
  who := public.cash_actor_name(_staff_id);
  INSERT INTO public.cash_requests(branch_id, amount, staff_name, requested_by, notify_branch_id)
  VALUES (_branch_id, amt, who, auth.uid(), own) RETURNING id INTO new_id;
  INSERT INTO public.internal_messages(kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body)
  VALUES ('cash_request', auth.uid(), own, NULL, false,
    'Dalbo Hadhaa 📩 — ' || b.name || CASE WHEN b.mobcash_id <> '' THEN ' (#' || b.mobcash_id || ')' ELSE '' END
    || ' • ' || public.cash_money(amt) || ' • Wuxuu Sugayaa Lacag ⏳ • ' || who);
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public.mark_cash_sent(_request_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.cash_requests; b public.branches;
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa xaqiijin kara in lacagta la diray.' USING ERRCODE='42501'; END IF;
  UPDATE public.cash_requests SET status='sent', sent_at=now(), sent_by=auth.uid() WHERE id=_request_id AND status='pending' RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Dalabkan ma sugayo lacag.'; END IF;
  SELECT * INTO b FROM public.branches WHERE id = r.branch_id;
  INSERT INTO public.internal_messages(kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body)
  VALUES ('cash_request', auth.uid(), NULL, COALESCE(r.notify_branch_id, r.branch_id), false,
    'Lacagtii waa la diray 💸 — ' || b.name || ' • ' || public.cash_money(r.amount)
    || '. Marka ay Cashier-ka ku soo dhacdo taabo "Lacagtii Waa Soo Dhacday ✅".');
END $$;

CREATE OR REPLACE FUNCTION public.confirm_cash_received(_request_id uuid, _exact_balance numeric DEFAULT NULL, _staff_id uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.cash_requests; b public.branches; c public.cashier_balances; own uuid; who text; exact numeric := round(_exact_balance, 2);
BEGIN
  SELECT * INTO r FROM public.cash_requests WHERE id = _request_id FOR UPDATE;
  IF r.id IS NULL OR NOT public.has_role(auth.uid(),'branch') OR NOT public.cash_can_write(r.branch_id) THEN
    RAISE EXCEPTION 'Ma lihid awoodda xaqiijinta lacagtan.' USING ERRCODE='42501';
  END IF;
  IF r.status <> 'sent' THEN RAISE EXCEPTION 'Lacagtan weli Admin Guud ma xaqiijin in la diray.'; END IF;
  IF exact IS NOT NULL AND (exact < 0 OR exact > 10000000) THEN RAISE EXCEPTION 'Hadhaaga saxda ah ee aad gelisay sax ma aha.'; END IF;
  who := public.cash_actor_name(_staff_id);
  INSERT INTO public.cashier_balances(branch_id) VALUES (r.branch_id) ON CONFLICT (branch_id) DO NOTHING;
  UPDATE public.cashier_balances SET mobcash = COALESCE(exact, mobcash + r.amount), updated_at = now() WHERE branch_id = r.branch_id RETURNING * INTO c;
  UPDATE public.cash_requests SET status='received', received_at=now(), received_by=auth.uid(), received_staff_name=who, synced_balance=exact WHERE id = r.id;
  INSERT INTO public.cashier_transactions(branch_id, kind, amount, staff_name, created_by, mobcash_after, zaad_after, edahab_after)
  VALUES (r.branch_id, 'topup', r.amount, who, auth.uid(), c.mobcash, c.zaad, c.edahab);
  SELECT * INTO b FROM public.branches WHERE id = r.branch_id;
  SELECT branch_id INTO own FROM public.profiles WHERE user_id = auth.uid();
  INSERT INTO public.internal_messages(kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body)
  VALUES ('cash_request', auth.uid(), own, NULL, false,
    'Lacagtii Waa Soo Dhacday ✅ — ' || b.name || CASE WHEN b.mobcash_id <> '' THEN ' (#' || b.mobcash_id || ')' ELSE '' END
    || ' • +' || public.cash_money(r.amount) || ' • Hadhaaga Mobcash: ' || public.cash_money(c.mobcash) || ' • ' || who);
END $$;

CREATE OR REPLACE FUNCTION public.cancel_cash_request(_request_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE r public.cash_requests;
BEGIN
  SELECT * INTO r FROM public.cash_requests WHERE id = _request_id FOR UPDATE;
  IF r.id IS NULL OR NOT public.cash_can_write(r.branch_id) THEN RAISE EXCEPTION 'Ma lihid awoodda joojinta dalabkan.' USING ERRCODE='42501'; END IF;
  IF r.status = 'pending' OR (r.status = 'sent' AND public.has_role(auth.uid(),'main_admin')) THEN
    UPDATE public.cash_requests SET status='cancelled' WHERE id = r.id;
  ELSE
    RAISE EXCEPTION 'Dalabkan lama joojin karo hadda.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.check_transaction_reference(_reference text)
RETURNS TABLE(staff_name text, created_at timestamptz, amount numeric, wallet text, branch_name text, mobcash_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT t.staff_name, t.created_at, t.amount, t.wallet, b.name, b.mobcash_id
  FROM public.cashier_transactions t JOIN public.branches b ON b.id = t.branch_id
  WHERE public.feature_access('cash')
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'branch'))
    AND length(public.cash_reference_key(_reference)) >= 4
    AND t.reference_key = public.cash_reference_key(_reference)
$$;

CREATE OR REPLACE FUNCTION public.record_cashier_deposit(_branch_id uuid, _wallet text, _amount numeric, _reference text, _message text DEFAULT '', _staff_id uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE c public.cashier_balances; amt numeric := round(_amount, 2); ref_key text := public.cash_reference_key(_reference); new_id uuid;
BEGIN
  IF NOT public.cash_can_write(_branch_id) THEN RAISE EXCEPTION 'Ma lihid awoodda diiwaangelinta meheraddan.' USING ERRCODE='42501'; END IF;
  IF _wallet IS NULL OR _wallet NOT IN ('zaad','edahab') THEN RAISE EXCEPTION 'Dooro ZAAD ama eDahab.'; END IF;
  IF amt IS NULL OR amt <= 0 OR amt > 1000000 THEN RAISE EXCEPTION 'Geli lacagta macmiilku soo diray.'; END IF;
  IF length(ref_key) < 4 OR length(ref_key) > 300 OR length(COALESCE(_message,'')) > 1000 OR length(COALESCE(_reference,'')) > 400 THEN
    RAISE EXCEPTION 'Geli Reference ID-ga ama fariinta lacagta oo sax ah.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cashier_transactions WHERE reference_key = ref_key) THEN
    RAISE EXCEPTION 'JOOJI! Fariintan hore ayaa loogu shubay!' USING ERRCODE='23505';
  END IF;
  INSERT INTO public.cashier_balances(branch_id) VALUES (_branch_id) ON CONFLICT (branch_id) DO NOTHING;
  UPDATE public.cashier_balances SET
    mobcash = mobcash - amt,
    zaad = zaad + CASE WHEN _wallet = 'zaad' THEN amt ELSE 0 END,
    edahab = edahab + CASE WHEN _wallet = 'edahab' THEN amt ELSE 0 END,
    updated_at = now()
  WHERE branch_id = _branch_id RETURNING * INTO c;
  BEGIN
    INSERT INTO public.cashier_transactions(branch_id, kind, wallet, amount, reference_id, reference_key, message, staff_name, created_by, mobcash_after, zaad_after, edahab_after)
    VALUES (_branch_id, 'deposit', _wallet, amt, left(btrim(_reference), 120), ref_key, btrim(COALESCE(_message,'')), public.cash_actor_name(_staff_id), auth.uid(), c.mobcash, c.zaad, c.edahab)
    RETURNING id INTO new_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'JOOJI! Fariintan hore ayaa loogu shubay!' USING ERRCODE='23505';
  END;
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public.sync_cashier_balances(_branch_id uuid, _mobcash numeric DEFAULT NULL, _zaad numeric DEFAULT NULL, _edahab numeric DEFAULT NULL, _staff_id uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE c public.cashier_balances; b public.branches; own uuid; who text;
BEGIN
  IF NOT public.cash_can_write(_branch_id) THEN RAISE EXCEPTION 'Ma lihid awoodda saxidda hadhaaga meheraddan.' USING ERRCODE='42501'; END IF;
  IF (_mobcash IS NULL AND _zaad IS NULL AND _edahab IS NULL)
     OR EXISTS (SELECT 1 FROM unnest(ARRAY[_mobcash,_zaad,_edahab]) v WHERE v IS NOT NULL AND (v < -10000000 OR v > 10000000)) THEN
    RAISE EXCEPTION 'Geli hadhaaga saxda ah.';
  END IF;
  who := public.cash_actor_name(_staff_id);
  INSERT INTO public.cashier_balances(branch_id) VALUES (_branch_id) ON CONFLICT (branch_id) DO NOTHING;
  UPDATE public.cashier_balances SET mobcash = COALESCE(round(_mobcash,2), mobcash), zaad = COALESCE(round(_zaad,2), zaad), edahab = COALESCE(round(_edahab,2), edahab), updated_at = now()
  WHERE branch_id = _branch_id RETURNING * INTO c;
  INSERT INTO public.cashier_transactions(branch_id, kind, amount, staff_name, created_by, mobcash_after, zaad_after, edahab_after)
  VALUES (_branch_id, 'adjust', 0, who, auth.uid(), c.mobcash, c.zaad, c.edahab);
  IF public.has_role(auth.uid(),'branch') THEN
    SELECT * INTO b FROM public.branches WHERE id = _branch_id;
    SELECT branch_id INTO own FROM public.profiles WHERE user_id = auth.uid();
    INSERT INTO public.internal_messages(kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body)
    VALUES ('cash_request', auth.uid(), own, NULL, false,
      'Hadhaaga waa la saxay ✏️ — ' || b.name || ' • Mobcash ' || public.cash_money(c.mobcash) || ' • ZAAD ' || public.cash_money(c.zaad) || ' • eDahab ' || public.cash_money(c.edahab) || ' • ' || who);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.add_branch(_name text, _target numeric DEFAULT 0, _mobcash_id text DEFAULT '') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE new_id uuid; n integer; nm text := btrim(COALESCE(_name,'')); mid text := btrim(COALESCE(_mobcash_id,''));
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa meherad ku dari kara.' USING ERRCODE='42501'; END IF;
  IF length(nm) < 2 OR length(nm) > 60 OR length(mid) > 30 OR _target IS NULL OR _target < 0 OR _target > 999999999 THEN RAISE EXCEPTION 'Xogta meheraddu sax ma aha.'; END IF;
  IF EXISTS (SELECT 1 FROM public.branches WHERE public.cash_reference_key(name) = public.cash_reference_key(nm)) OR public.cash_reference_key(nm) = 'ADMIN' THEN
    RAISE EXCEPTION 'Magacan hore ayaa loo isticmaalay; dooro magac kale.';
  END IF;
  LOCK TABLE public.branches IN SHARE ROW EXCLUSIVE MODE;
  SELECT COALESCE(max(branch_number),0)+1 INTO n FROM public.branches;
  INSERT INTO public.branches(branch_number, name, target_amount, mobcash_id) VALUES (n, nm, round(_target,2), mid) RETURNING id INTO new_id;
  INSERT INTO public.cashier_balances(branch_id) VALUES (new_id) ON CONFLICT (branch_id) DO NOTHING;
  PERFORM public.log_admin_action(auth.uid(), 'Meherad la daray', nm);
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public.set_branch_hidden(_branch_id uuid, _hidden boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE nm text;
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') OR _hidden IS NULL THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa meherad qarin kara.' USING ERRCODE='42501'; END IF;
  UPDATE public.branches SET hidden = _hidden WHERE id = _branch_id RETURNING name INTO nm;
  IF nm IS NULL THEN RAISE EXCEPTION 'Meheraddan lama helin.'; END IF;
  PERFORM public.log_admin_action(auth.uid(), CASE WHEN _hidden THEN 'Meherad la qariyay' ELSE 'Meherad la soo muujiyay' END, nm);
END $$;

CREATE OR REPLACE FUNCTION public.set_branch_mobcash_id(_branch_id uuid, _mobcash_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE nm text; mid text := btrim(COALESCE(_mobcash_id,''));
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara Mobcash ID-ga.' USING ERRCODE='42501'; END IF;
  IF length(mid) > 30 OR mid !~ '^[A-Za-z0-9 -]*$' THEN RAISE EXCEPTION 'Mobcash ID-gu sax ma aha.'; END IF;
  UPDATE public.branches SET mobcash_id = mid WHERE id = _branch_id RETURNING name INTO nm;
  IF nm IS NULL THEN RAISE EXCEPTION 'Meheraddan lama helin.'; END IF;
  INSERT INTO public.cashier_balances(branch_id) VALUES (_branch_id) ON CONFLICT (branch_id) DO NOTHING;
  PERFORM public.log_admin_action(auth.uid(), 'Mobcash ID la beddelay', nm || ' — #' || mid);
END $$;

CREATE OR REPLACE FUNCTION public.delete_branch(_branch_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE nm text;
BEGIN
  IF NOT public.has_role(auth.uid(),'main_admin') THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa meherad saari kara.' USING ERRCODE='42501'; END IF;
  SELECT name INTO nm FROM public.branches WHERE id = _branch_id FOR UPDATE;
  IF nm IS NULL THEN RAISE EXCEPTION 'Meheraddan lama helin.'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_entries WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.daily_closings WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.attendance_records WHERE branch_id = _branch_id OR _branch_id = ANY (covered_account_ids))
     OR EXISTS (SELECT 1 FROM public.staff_members WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.staff_account_assignments WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.staff_document_submissions WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.profiles WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.internal_messages WHERE sender_branch_id = _branch_id OR recipient_branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.slsh_ledger_entries WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.cash_requests WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.cashier_transactions WHERE branch_id = _branch_id) THEN
    RAISE EXCEPTION 'Meheraddan xog ayaa ku kaydsan (xisaab, shaqaale, akoon ama fariimo), sidaas darteed lama saari karo. Isticmaal "Qari".';
  END IF;
  DELETE FROM public.branches WHERE id = _branch_id;
  PERFORM public.log_admin_action(auth.uid(), 'Meherad la saaray', nm);
END $$;

CREATE OR REPLACE FUNCTION public.branch_directory() RETURNS TABLE(id uuid, branch_number integer, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT b.id, b.branch_number, b.name FROM public.branches b
  WHERE (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_assigned_branch_user(auth.uid()))
    AND (NOT b.hidden OR public.is_branch_member(auth.uid(), b.id))
  ORDER BY b.branch_number;
$$;

CREATE OR REPLACE FUNCTION public.claim_pending_push_messages() RETURNS SETOF public.internal_messages
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH claimed AS (
    INSERT INTO public.push_dispatches (message_id)
    SELECT m.id FROM public.internal_messages m
    WHERE m.created_at > now() - interval '10 minutes'
      AND m.kind IN ('message', 'balance_low', 'transaction', 'cash_request')
    ON CONFLICT (message_id) DO NOTHING
    RETURNING message_id
  )
  SELECT m.* FROM public.internal_messages m JOIN claimed c ON c.message_id = m.id;
$$;

DROP FUNCTION public.review_staff_documents(uuid, boolean, text);
CREATE FUNCTION public.review_staff_documents(_staff_id uuid, _approve boolean, _note text DEFAULT '', _documents jsonb DEFAULT '{}'::jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE sub public.staff_document_submissions; pair record; i jsonb; d jsonb := COALESCE(_documents, '{}'::jsonb);
BEGIN
  IF NOT public.staff_files_unlocked() THEN RAISE EXCEPTION 'Admin Guud: marka hore fur faylasha.' USING ERRCODE='42501'; END IF;
  IF _approve IS NULL OR length(COALESCE(_note,''))>500 OR (NOT _approve AND length(btrim(COALESCE(_note,'')))=0) THEN RAISE EXCEPTION 'Qor sababta dib u celinta.'; END IF;
  PERFORM 1 FROM public.staff_members WHERE id=_staff_id FOR UPDATE;
  SELECT * INTO sub FROM public.staff_document_submissions WHERE staff_id=_staff_id AND status='pending' FOR UPDATE;
  IF sub.staff_id IS NULL THEN RAISE EXCEPTION 'Faylkan ma sugayo hubin.'; END IF;
  IF _approve THEN
    IF jsonb_typeof(d) <> 'object' OR octet_length(d::text) > 5000 THEN RAISE EXCEPTION 'Dukumiintiyada lama koobiyayn; mar kale isku day.'; END IF;
    FOR pair IN SELECT * FROM jsonb_each_text(d) LOOP
      IF pair.key NOT IN ('photo','id','guarantor','contract') OR pair.value NOT LIKE _staff_id::text||'/%'
         OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='staff-documents' AND name=pair.value) THEN
        RAISE EXCEPTION 'Dukumiintiyada lama koobiyayn; mar kale isku day.';
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM jsonb_each_text(sub.documents) s WHERE s.key IN ('photo','id','guarantor','contract') AND COALESCE(s.value,'') <> '' AND COALESCE(d->>s.key,'') = '') THEN
      RAISE EXCEPTION 'Dukumiintiyada lama koobiyayn; mar kale isku day.';
    END IF;
    i := sub.info;
    INSERT INTO public.staff_profiles(staff_id) VALUES (_staff_id) ON CONFLICT (staff_id) DO NOTHING;
    UPDATE public.staff_profiles SET
      phone = COALESCE(NULLIF(btrim(i->>'phone'),''), phone),
      home_address = COALESCE(NULLIF(btrim(i->>'home_address'),''), home_address),
      wallet_number = COALESCE(NULLIF(btrim(i->>'wallet_number'),''), wallet_number),
      guarantor_name = COALESCE(NULLIF(btrim(i->>'guarantor_name'),''), guarantor_name),
      guarantor_phone = COALESCE(NULLIF(btrim(i->>'guarantor_phone'),''), guarantor_phone),
      guarantor_relation = COALESCE(NULLIF(btrim(i->>'guarantor_relation'),''), guarantor_relation),
      photo_path = COALESCE(NULLIF(d->>'photo',''), photo_path),
      id_photo_path = COALESCE(NULLIF(d->>'id',''), id_photo_path),
      guarantor_doc_path = COALESCE(NULLIF(d->>'guarantor',''), guarantor_doc_path),
      contract_path = COALESCE(NULLIF(d->>'contract',''), contract_path),
      verification_checklist = COALESCE(verification_checklist,'{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
        'id', CASE WHEN COALESCE(d->>'id','') <> '' THEN true END,
        'guarantor', CASE WHEN COALESCE(d->>'guarantor','') <> '' THEN true END,
        'contract', CASE WHEN COALESCE(d->>'contract','') <> '' THEN true END,
        'rules', CASE WHEN sub.rules_accepted THEN true END))
    WHERE staff_id = _staff_id;
  END IF;
  UPDATE public.staff_document_submissions SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, review_note=CASE WHEN _approve THEN '' ELSE btrim(_note) END, reviewed_by=auth.uid(), reviewed_at=now() WHERE staff_id=_staff_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.my_cashier_ids(), public.cash_can_write(uuid), public.cash_actor_name(uuid), public.cashier_overview(), public.request_cash_topup(uuid,numeric,uuid), public.mark_cash_sent(uuid), public.confirm_cash_received(uuid,numeric,uuid), public.cancel_cash_request(uuid), public.check_transaction_reference(text), public.record_cashier_deposit(uuid,text,numeric,text,text,uuid), public.sync_cashier_balances(uuid,numeric,numeric,numeric,uuid), public.add_branch(text,numeric,text), public.set_branch_hidden(uuid,boolean), public.set_branch_mobcash_id(uuid,text), public.delete_branch(uuid), public.review_staff_documents(uuid,boolean,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_cashier_ids(), public.cash_can_write(uuid), public.cash_actor_name(uuid), public.cashier_overview(), public.request_cash_topup(uuid,numeric,uuid), public.mark_cash_sent(uuid), public.confirm_cash_received(uuid,numeric,uuid), public.cancel_cash_request(uuid), public.check_transaction_reference(text), public.record_cashier_deposit(uuid,text,numeric,text,text,uuid), public.sync_cashier_balances(uuid,numeric,numeric,numeric,uuid), public.add_branch(text,numeric,text), public.set_branch_hidden(uuid,boolean), public.set_branch_mobcash_id(uuid,text), public.delete_branch(uuid), public.review_staff_documents(uuid,boolean,text,jsonb) TO authenticated, service_role;