CREATE OR REPLACE FUNCTION public.prepare_daily_closing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 IF NEW.submitted_amount = 0 THEN RAISE EXCEPTION 'SOO GUDBIYAY 0 macnoheedu waa: xisaabta weli lama dirin.'; END IF;
 IF NEW.closing_date > (now() AT TIME ZONE 'Africa/Mogadishu')::date THEN RAISE EXCEPTION 'Taariikh mustaqbal ah lama oggola.'; END IF;
 NEW.submitted_amount := round(NEW.submitted_amount, 2); NEW.deducted_amount := round(NEW.deducted_amount, 2);
 NEW.closing_balance := NEW.submitted_amount - NEW.deducted_amount;
 NEW.target_amount := required_amount; NEW.submitted_by := COALESCE(auth.uid(), NEW.submitted_by); NEW.updated_at := now();
 IF TG_OP = 'INSERT' OR OLD.shift IS NULL OR (NEW.submitted_amount IS DISTINCT FROM OLD.submitted_amount AND NOT COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false)) THEN NEW.shift := public.active_work_shift(NEW.branch_id, now()); END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_branch_balance_state(_branch_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  b record;
  bal numeric;
  has_ledger boolean;
  new_state text;
BEGIN
  SELECT id, name, target_amount, balance_state INTO b
  FROM public.branches WHERE id = _branch_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Zero means not submitted. Use the newest positive submission, not a blank daily row.
  SELECT c.closing_balance INTO bal
  FROM public.daily_closings c WHERE c.branch_id = _branch_id
    AND COALESCE(c.submitted_amount, c.closing_balance) > 0
  ORDER BY c.closing_date DESC LIMIT 1;
  IF bal IS NULL THEN
    SELECT COALESCE(sum(income - expense), 0), EXISTS (SELECT 1 FROM public.accounting_entries WHERE branch_id = _branch_id)
    INTO bal, has_ledger FROM public.accounting_entries WHERE branch_id = _branch_id;
    -- A zero-only closing without ledger entries is an untouched new day: no red state or alarm.
    IF NOT has_ledger AND EXISTS (SELECT 1 FROM public.daily_closings WHERE branch_id = _branch_id) THEN
      UPDATE public.branches SET balance_state = NULL WHERE id = _branch_id AND balance_state IS NOT NULL;
      RETURN;
    END IF;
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