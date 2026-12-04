-- 1. Store the seven named accounting categories on every entry.
ALTER TABLE public.accounting_entries
  ADD COLUMN IF NOT EXISTS category_amounts JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.accounting_entries.category_amounts IS 'Cadadka 7-da qaybood: suldaan, buundo, 888star, betwinner, winwin, melbet, suld_dbbet';

-- 2. Target enforcement now uses the sum of the seven categories (legacy rows fall back to income).
CREATE OR REPLACE FUNCTION public.enforce_branch_target() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  required_amount numeric;
  category_total numeric;
  bad_key text;
BEGIN
  SELECT target_amount INTO required_amount FROM public.branches WHERE id = NEW.branch_id FOR SHARE;
  IF required_amount IS NULL THEN RAISE EXCEPTION 'Meheradda lama helin'; END IF;

  IF NEW.category_amounts IS NULL OR jsonb_typeof(NEW.category_amounts) <> 'object' THEN
    NEW.category_amounts := '{}'::jsonb;
  END IF;

  IF NEW.category_amounts <> '{}'::jsonb THEN
    SELECT k INTO bad_key
      FROM jsonb_object_keys(NEW.category_amounts) AS k
     WHERE k NOT IN ('suldaan','buundo','888star','betwinner','winwin','melbet','suld_dbbet')
     LIMIT 1;
    IF bad_key IS NOT NULL THEN
      RAISE EXCEPTION 'Qayb aan liiska ku jirin: %', bad_key;
    END IF;

    SELECT COALESCE(SUM((value)::numeric), 0) INTO category_total FROM jsonb_each_text(NEW.category_amounts);
    IF category_total IS NULL THEN RAISE EXCEPTION 'Qaybaha xisaabtu waa inay noqdaan tirooyin sax ah.'; END IF;
    IF category_total < 0 THEN RAISE EXCEPTION 'Qaybaha xisaabtu waa inay ka badan yihiin eber.'; END IF;

    NEW.income := round(category_total, 2);
  ELSE
    category_total := COALESCE(NEW.income, 0);
  END IF;

  IF category_total < required_amount THEN
    RAISE EXCEPTION 'Xisaabta laga rabo: %, cadadka dhiman: %', required_amount, required_amount - category_total;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_branch_target() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_branch_target() TO service_role;