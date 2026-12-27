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
    -- Nothing submitted yet (a zero-only closing, or a brand-new shop with no figures at all): no red state or alarm.
    IF NOT has_ledger THEN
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
     -- Automatic balance notices are not history; anything a person or a transaction wrote is.
     OR EXISTS (SELECT 1 FROM public.internal_messages WHERE (sender_branch_id = _branch_id OR recipient_branch_id = _branch_id) AND kind NOT IN ('balance_low','balance_above'))
     OR EXISTS (SELECT 1 FROM public.slsh_ledger_entries WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.cash_requests WHERE branch_id = _branch_id)
     OR EXISTS (SELECT 1 FROM public.cashier_transactions WHERE branch_id = _branch_id) THEN
    RAISE EXCEPTION 'Meheraddan xog ayaa ku kaydsan (xisaab, shaqaale, akoon ama fariimo), sidaas darteed lama saari karo. Isticmaal "Qari".';
  END IF;
  DELETE FROM public.branches WHERE id = _branch_id;
  PERFORM public.log_admin_action(auth.uid(), 'Meherad la saaray', nm);
END $$;