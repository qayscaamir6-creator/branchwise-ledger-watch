CREATE TABLE public.merchant_api_credentials (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  waafi_merchant_uid text NOT NULL DEFAULT '' CHECK (char_length(waafi_merchant_uid) <= 200),
  waafi_api_user_id text NOT NULL DEFAULT '' CHECK (char_length(waafi_api_user_id) <= 200),
  waafi_api_key text NOT NULL DEFAULT '' CHECK (char_length(waafi_api_key) <= 500),
  edahab_api_key text NOT NULL DEFAULT '' CHECK (char_length(edahab_api_key) <= 500),
  edahab_secret_key text NOT NULL DEFAULT '' CHECK (char_length(edahab_secret_key) <= 500),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.merchant_api_credentials IS 'Single-row merchant API keys (ZAAD/WaafiPay, eDahab). main_admin only; never log values.';

GRANT SELECT, INSERT, UPDATE ON public.merchant_api_credentials TO authenticated;
GRANT ALL ON public.merchant_api_credentials TO service_role;
ALTER TABLE public.merchant_api_credentials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Main admin reads merchant keys" ON public.merchant_api_credentials
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)));
CREATE POLICY "Main admin creates merchant keys" ON public.merchant_api_credentials
  FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)));
CREATE POLICY "Main admin updates merchant keys" ON public.merchant_api_credentials
  FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.stamp_merchant_credentials()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END $$;
CREATE TRIGGER stamp_merchant_credentials BEFORE INSERT OR UPDATE ON public.merchant_api_credentials
  FOR EACH ROW EXECUTE FUNCTION public.stamp_merchant_credentials();