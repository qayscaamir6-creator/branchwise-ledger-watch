ALTER TABLE public.branches ADD COLUMN balance_state text;
ALTER TABLE public.branches ADD CONSTRAINT branches_balance_state_check CHECK (balance_state IS NULL OR balance_state IN ('below', 'at', 'above'));

ALTER TABLE public.internal_messages DROP CONSTRAINT internal_messages_kind_check;
ALTER TABLE public.internal_messages ADD CONSTRAINT internal_messages_kind_check CHECK (kind IN ('message', 'transaction', 'balance_low', 'balance_above'));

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
      '🚨 Digniin! Haraaga ' || b.name || ' ($' || to_char(bal, 'FM999,999,999,990.00')
        || ') wuu ka hooseeyaa xadka laga rabo ($' || to_char(b.target_amount, 'FM999,999,999,990.00')
        || '). Waxaa dhiman $' || to_char(b.target_amount - bal, 'FM999,999,999,990.00') || '.',
      clock_timestamp()
    );
  ELSIF new_state = 'above' THEN
    INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, created_at)
    VALUES (
      'balance_above', '00000000-0000-0000-0000-000000000000', NULL, _branch_id, false,
      'Hambalyo! Xisaabtaadu way ka badatay xadkii loo baahnaa 🎉 (Haraaga: $' || to_char(bal, 'FM999,999,999,990.00')
        || ' • Xadka: $' || to_char(b.target_amount, 'FM999,999,999,990.00') || ')',
      clock_timestamp()
    );
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.refresh_branch_balance_state(uuid) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.entry_refresh_branch_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_branch_balance_state(OLD.branch_id);
  ELSE
    PERFORM public.refresh_branch_balance_state(NEW.branch_id);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.entry_refresh_branch_balance() FROM public, anon, authenticated;

CREATE TRIGGER accounting_entries_z_balance_alert
  AFTER INSERT OR DELETE ON public.accounting_entries
  FOR EACH ROW EXECUTE FUNCTION public.entry_refresh_branch_balance();

CREATE OR REPLACE FUNCTION public.branch_target_refresh_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.refresh_branch_balance_state(NEW.id);
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.branch_target_refresh_balance() FROM public, anon, authenticated;

CREATE TRIGGER branches_target_balance_alert
  AFTER UPDATE OF target_amount ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.branch_target_refresh_balance();