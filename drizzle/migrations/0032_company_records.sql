CREATE TABLE public.company_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 20000),
  fields jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(fields) = 'array' AND jsonb_array_length(fields) <= 40),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX company_records_updated_at_idx ON public.company_records (updated_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_records TO authenticated;
GRANT ALL ON public.company_records TO service_role;

ALTER TABLE public.company_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Main admin reads company records" ON public.company_records
  FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)));

CREATE POLICY "Main admin creates company records" ON public.company_records
  FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)) AND created_by = (select auth.uid()));

CREATE POLICY "Main admin edits company records" ON public.company_records
  FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)));

CREATE POLICY "Main admin deletes company records" ON public.company_records
  FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'main_admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.touch_company_record()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

CREATE TRIGGER company_records_touch
  BEFORE UPDATE ON public.company_records
  FOR EACH ROW EXECUTE FUNCTION public.touch_company_record();