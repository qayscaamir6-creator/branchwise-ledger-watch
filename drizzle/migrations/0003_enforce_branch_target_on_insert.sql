CREATE OR REPLACE FUNCTION public.enforce_branch_target() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE required_amount numeric;
BEGIN
 SELECT target_amount INTO required_amount FROM public.branches WHERE id = NEW.branch_id FOR SHARE;
 IF required_amount IS NULL THEN RAISE EXCEPTION 'Meheradda lama helin'; END IF;
 IF NEW.income < required_amount THEN
  RAISE EXCEPTION 'Xisaabta laga rabo: %, cadadka dhiman: %', required_amount, required_amount - NEW.income;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER enforce_accounting_target BEFORE INSERT ON public.accounting_entries FOR EACH ROW EXECUTE FUNCTION public.enforce_branch_target();