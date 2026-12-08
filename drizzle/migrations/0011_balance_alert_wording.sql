CREATE OR REPLACE FUNCTION public.refresh_branch_balance_state(_branch_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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

  SELECT COALESCE(sum(income - expense), 0) INTO bal
  FROM public.accounting_entries WHERE branch_id = _branch_id;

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
$$;

REVOKE EXECUTE ON FUNCTION public.refresh_branch_balance_state(uuid) FROM public, anon, authenticated;