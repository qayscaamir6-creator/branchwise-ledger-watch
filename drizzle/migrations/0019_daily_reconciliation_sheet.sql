CREATE TABLE public.daily_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  closing_date date NOT NULL DEFAULT CURRENT_DATE,
  closing_balance numeric NOT NULL CHECK (closing_balance >= 0),
  target_amount numeric NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  submitted_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, closing_date)
);
CREATE INDEX daily_closings_date_idx ON public.daily_closings (closing_date DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_closings TO authenticated;
GRANT ALL ON public.daily_closings TO service_role;
ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin and assigned branch users read all closings" ON public.daily_closings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_assigned_branch_user(auth.uid()));
CREATE POLICY "Branch submits its own closing; admin any" ON public.daily_closings FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_branch_member(auth.uid(), branch_id));
CREATE POLICY "Branch corrects its own closing; admin any" ON public.daily_closings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_branch_member(auth.uid(), branch_id))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_branch_member(auth.uid(), branch_id));
CREATE POLICY "Only admin deletes closings" ON public.daily_closings FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE TABLE public.daily_reports (
  report_date date PRIMARY KEY,
  commission numeric NOT NULL DEFAULT 0 CHECK (commission >= 0),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.daily_reports TO authenticated;
GRANT ALL ON public.daily_reports TO service_role;
ALTER TABLE public.daily_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin and assigned branch users read daily reports" ON public.daily_reports FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_assigned_branch_user(auth.uid()));
CREATE POLICY "Only admin sets the commission" ON public.daily_reports FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) AND updated_by = auth.uid());
CREATE POLICY "Only admin changes the commission" ON public.daily_reports FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role) AND updated_by = auth.uid());

CREATE OR REPLACE FUNCTION public.prepare_daily_closing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  required_amount numeric;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.branch_id := OLD.branch_id;
    NEW.closing_date := OLD.closing_date;
    NEW.created_at := OLD.created_at;
  END IF;
  SELECT target_amount INTO required_amount FROM public.branches WHERE id = NEW.branch_id;
  IF required_amount IS NULL THEN RAISE EXCEPTION 'Meheradda lama helin'; END IF;
  IF NEW.closing_balance IS NULL OR NEW.closing_balance < 0 THEN
    RAISE EXCEPTION 'Xisaabta xidhitaanku waa inaysan ka yaraan eber.';
  END IF;
  IF NEW.closing_date > (now() AT TIME ZONE 'Africa/Mogadishu')::date THEN
    RAISE EXCEPTION 'Taariikh mustaqbal ah lama oggola.';
  END IF;
  NEW.closing_balance := round(NEW.closing_balance, 2);
  NEW.target_amount := required_amount;
  NEW.submitted_by := COALESCE(auth.uid(), NEW.submitted_by);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.after_daily_closing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  bname text;
  diff numeric;
  summary text;
  actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_branch_balance_state(OLD.branch_id);
    IF actor IS NOT NULL AND public.admin_label(actor) IS NOT NULL THEN
      SELECT name INTO bname FROM public.branches WHERE id = OLD.branch_id;
      PERFORM public.log_admin_action(actor, 'Xidhitaan la tirtiray', COALESCE(bname, '') || ' • ' || to_char(OLD.closing_date, 'DD/MM/YYYY')
        || ' • $' || to_char(OLD.closing_balance, 'FM999,999,999,990.00'));
    END IF;
    RETURN NULL;
  END IF;

  PERFORM public.refresh_branch_balance_state(NEW.branch_id);
  IF TG_OP = 'UPDATE' AND OLD.closing_balance = NEW.closing_balance THEN
    RETURN NULL;
  END IF;
  SELECT name INTO bname FROM public.branches WHERE id = NEW.branch_id;
  diff := NEW.closing_balance - NEW.target_amount;
  summary := CASE WHEN TG_OP = 'INSERT' THEN 'Xisaabta xidhitaanka' ELSE 'Xidhitaan la saxay' END
    || ' (' || to_char(NEW.closing_date, 'DD/MM/YYYY') || ') — $' || to_char(NEW.closing_balance, 'FM999,999,999,990.00')
    || ' • Laga rabo: $' || to_char(NEW.target_amount, 'FM999,999,999,990.00')
    || ' • Isbeddelka: ' || CASE WHEN diff > 0 THEN '+' WHEN diff < 0 THEN '-' ELSE '' END || '$' || to_char(abs(diff), 'FM999,999,999,990.00')
    || CASE WHEN diff < 0 THEN ' (Wuu dhiman yahay)' ELSE '' END;
  INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body)
  VALUES ('transaction', NEW.submitted_by, NEW.branch_id, NULL, false, summary);
  IF actor IS NOT NULL AND public.admin_label(actor) IS NOT NULL THEN
    PERFORM public.log_admin_action(actor, CASE WHEN TG_OP = 'INSERT' THEN 'Xidhitaan la geliyay' ELSE 'Xidhitaan la saxay' END,
      COALESCE(bname, '') || ' • ' || to_char(NEW.closing_date, 'DD/MM/YYYY') || ' • $' || to_char(NEW.closing_balance, 'FM999,999,999,990.00'));
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER daily_closings_prepare BEFORE INSERT OR UPDATE ON public.daily_closings
  FOR EACH ROW EXECUTE FUNCTION public.prepare_daily_closing();
CREATE TRIGGER daily_closings_after AFTER INSERT OR UPDATE OR DELETE ON public.daily_closings
  FOR EACH ROW EXECUTE FUNCTION public.after_daily_closing();

CREATE OR REPLACE FUNCTION public.audit_daily_report() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  NEW.commission := round(NEW.commission, 2);
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' THEN NEW.report_date := OLD.report_date; END IF;
  IF auth.uid() IS NOT NULL AND public.admin_label(auth.uid()) IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.commission IS DISTINCT FROM NEW.commission) THEN
    PERFORM public.log_admin_action(auth.uid(), 'Commission la dejiyay',
      to_char(NEW.report_date, 'DD/MM/YYYY') || ' • $' || to_char(NEW.commission, 'FM999,999,999,990.00'));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER daily_reports_audit BEFORE INSERT OR UPDATE ON public.daily_reports
  FOR EACH ROW EXECUTE FUNCTION public.audit_daily_report();

REVOKE EXECUTE ON FUNCTION public.prepare_daily_closing(), public.after_daily_closing(), public.audit_daily_report() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refresh_branch_balance_state(_branch_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  b record;
  bal numeric;
  new_state text;
BEGIN
  SELECT id, name, target_amount, balance_state INTO b
  FROM public.branches WHERE id = _branch_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- The newest daily closing balance is the branch's balance; the old ledger sum applies only until the first closing.
  SELECT c.closing_balance INTO bal
  FROM public.daily_closings c WHERE c.branch_id = _branch_id
  ORDER BY c.closing_date DESC LIMIT 1;
  IF bal IS NULL THEN
    SELECT COALESCE(sum(income - expense), 0) INTO bal
    FROM public.accounting_entries WHERE branch_id = _branch_id;
  END IF;

  IF b.target_amount <= 0 THEN
    new_state := NULL;
  ELSIF bal < b.target_amount THEN
    new_state := 'below';
  ELSIF bal > b.target_amount THEN
    new_state := 'above';
  ELSE
    new_state := 'at';
  END IF;

  IF new_state IS NOT DISTINCT FROM b.balance_state THEN
    RETURN;
  END IF;

  UPDATE public.branches SET balance_state = new_state WHERE id = _branch_id;

  IF new_state = 'below' THEN
    INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, created_at)
    VALUES (
      'balance_low', '00000000-0000-0000-0000-000000000000', NULL, _branch_id, false,
      '🚨 DIGNIIN: Xisaabtaadu way ka yaraatay xadkii laga rabay! (' || b.name || ' • Haraaga: $' || to_char(bal, 'FM999,999,999,990.00')
        || ' • Xadka: $' || to_char(b.target_amount, 'FM999,999,999,990.00')
        || ' • Dhiman: $' || to_char(b.target_amount - bal, 'FM999,999,999,990.00') || ')',
      clock_timestamp()
    );
  ELSIF new_state = 'above' THEN
    INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, created_at)
    VALUES (
      'balance_above', '00000000-0000-0000-0000-000000000000', NULL, _branch_id, false,
      'Hambalyo! Xisaabtaadu way ka badatay xadkii laga rabay 🎉 (' || b.name || ' • Haraaga: $' || to_char(bal, 'FM999,999,999,990.00')
        || ' • Xadka: $' || to_char(b.target_amount, 'FM999,999,999,990.00') || ')',
      clock_timestamp()
    );
  END IF;
END;
$function$;