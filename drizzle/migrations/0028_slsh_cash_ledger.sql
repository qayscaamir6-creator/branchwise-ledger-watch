CREATE TABLE public.slsh_withdrawal_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_date date NOT NULL,
  total_amount numeric(16,2) NOT NULL CHECK (total_amount > 0),
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL,
  created_label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Signed SLSH lines: branch_id NULL is the central Withdrawal Money account (credit, positive);
-- a branch line is a debit (negative). No currency column on purpose: this ledger is SLSH only.
CREATE TABLE public.slsh_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.slsh_withdrawal_batches(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  source_name text NOT NULL DEFAULT '',
  amount numeric(16,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT slsh_entry_direction CHECK ((branch_id IS NULL AND amount > 0) OR (branch_id IS NOT NULL AND amount < 0))
);
CREATE INDEX slsh_ledger_entries_batch_idx ON public.slsh_ledger_entries(batch_id);
CREATE INDEX slsh_ledger_entries_branch_idx ON public.slsh_ledger_entries(branch_id);
CREATE INDEX slsh_withdrawal_batches_date_idx ON public.slsh_withdrawal_batches(batch_date DESC, created_at DESC);

ALTER TABLE public.slsh_withdrawal_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slsh_ledger_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.slsh_withdrawal_batches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.slsh_ledger_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.slsh_withdrawal_batches TO authenticated;
GRANT SELECT ON public.slsh_ledger_entries TO authenticated;

CREATE POLICY "Admins read SLSH batches" ON public.slsh_withdrawal_batches
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins read SLSH entries" ON public.slsh_ledger_entries
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Balances per account (branch_id NULL = central Withdrawal Money account); RLS applies to the caller.
CREATE FUNCTION public.slsh_account_balances()
RETURNS TABLE (branch_id uuid, balance numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT e.branch_id, SUM(e.amount) FROM public.slsh_ledger_entries e GROUP BY e.branch_id;
$$;
REVOKE ALL ON FUNCTION public.slsh_account_balances() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.slsh_account_balances() TO authenticated;

-- The only writer of the SLSH ledger: debits every branch and credits the central account in one transaction.
CREATE FUNCTION public.save_slsh_withdrawal(_batch_date date, _notes text, _items jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  item jsonb;
  bid uuid;
  amt numeric;
  total numeric := 0;
  new_batch uuid;
  n int;
BEGIN
  IF actor IS NULL OR NOT public.has_role(actor, 'main_admin') THEN
    RAISE EXCEPTION 'Kaliya Admin Guud ayaa kaydin kara lacag-bixinta SLSH.';
  END IF;
  IF _batch_date IS NULL OR _batch_date > (now() AT TIME ZONE 'Africa/Mogadishu')::date + 1 THEN
    RAISE EXCEPTION 'Taariikhda lacag-bixinta sax ma aha.';
  END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' THEN
    RAISE EXCEPTION 'Liiska lacag-bixinta waa madhan yahay.';
  END IF;
  n := jsonb_array_length(_items);
  IF n < 1 OR n > 100 THEN
    RAISE EXCEPTION 'Liiska lacag-bixinta waa inuu lahaado 1 ilaa 100 saf.';
  END IF;

  INSERT INTO public.slsh_withdrawal_batches (batch_date, total_amount, notes, created_by, created_label)
  VALUES (_batch_date, 1, left(COALESCE(btrim(_notes), ''), 500), actor, COALESCE(public.admin_label(actor), ''))
  RETURNING id INTO new_batch;

  FOR item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    BEGIN
      bid := (item->>'branch_id')::uuid;
      amt := round((item->>'amount')::numeric, 2);
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Saf ka mid ah liiska sax ma aha.';
    END;
    IF bid IS NULL OR NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.id = bid) THEN
      RAISE EXCEPTION 'Saf kasta waa inuu lahaado meherad la doortay.';
    END IF;
    IF amt IS NULL OR amt <= 0 OR amt > 999999999999 THEN
      RAISE EXCEPTION 'Lacagta SLSH ee saf kasta waa inay ka badnaato 0.';
    END IF;
    INSERT INTO public.slsh_ledger_entries (batch_id, branch_id, source_name, amount)
    VALUES (new_batch, bid, left(COALESCE(btrim(item->>'source_name'), ''), 120), -amt);
    total := total + amt;
  END LOOP;

  INSERT INTO public.slsh_ledger_entries (batch_id, branch_id, source_name, amount)
  VALUES (new_batch, NULL, 'Withdrawal Money', total);
  UPDATE public.slsh_withdrawal_batches SET total_amount = total WHERE id = new_batch;

  PERFORM public.log_admin_action(actor, 'Lacag-bixin SLSH la kaydiyay',
    to_char(_batch_date, 'DD/MM/YYYY') || ' • ' || n || ' saf • Wadarta: SLSH ' || to_char(total, 'FM999,999,999,999,990.##'));
  RETURN new_batch;
END;
$$;
REVOKE ALL ON FUNCTION public.save_slsh_withdrawal(date, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_slsh_withdrawal(date, text, jsonb) TO authenticated;