ALTER TABLE public.feature_registry ADD COLUMN is_custom boolean NOT NULL DEFAULT false, ADD COLUMN hidden boolean NOT NULL DEFAULT false, ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description) <= 500), ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
UPDATE public.feature_registry SET manager_default = 'full' WHERE key = 'ledger';
GRANT INSERT, UPDATE, DELETE ON public.feature_registry TO authenticated;
CREATE POLICY features_insert ON public.feature_registry FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'main_admin')));
CREATE POLICY features_update ON public.feature_registry FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'main_admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'main_admin')));
CREATE POLICY features_delete ON public.feature_registry FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'main_admin')));

CREATE FUNCTION public.guard_feature_registry() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    IF NOT OLD.is_custom THEN RAISE EXCEPTION 'Qaybaha aasaasiga ah lama saari karo.'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND (NOT OLD.is_custom OR NEW.key <> OLD.key) THEN RAISE EXCEPTION 'Qaybaha aasaasiga ah lama beddeli karo.'; END IF;
  IF NOT NEW.is_custom OR NEW.key !~ '^module-[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'Qaybtan sax ma aha.'; END IF;
  NEW.label := btrim(NEW.label);
  IF length(NEW.label) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Magaca qaybtu waa inuu ahaadaa 2 ilaa 60 xaraf.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_feature_registry BEFORE INSERT OR UPDATE OR DELETE ON public.feature_registry FOR EACH ROW EXECUTE FUNCTION public.guard_feature_registry();

DO $$ DECLARE c text; BEGIN
  SELECT conname INTO c FROM pg_constraint WHERE conrelid = 'public.feature_permissions'::regclass AND contype = 'f';
  EXECUTE format('ALTER TABLE public.feature_permissions DROP CONSTRAINT %I', c);
  ALTER TABLE public.feature_permissions ADD CONSTRAINT feature_permissions_feature_key_fkey FOREIGN KEY (feature_key) REFERENCES public.feature_registry(key) ON DELETE CASCADE;
END $$;

CREATE OR REPLACE FUNCTION public.feature_level(_key text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN 'off'
    WHEN public.has_role(auth.uid(), 'main_admin') THEN 'full'
    WHEN EXISTS (SELECT 1 FROM public.feature_registry f WHERE f.key = _key AND f.hidden) THEN 'off'
    ELSE COALESCE(
      (SELECT p.level FROM public.feature_permissions p WHERE p.feature_key = _key AND p.audience = 'account' AND p.subject = auth.uid()::text),
      (SELECT p.level FROM public.feature_permissions p WHERE p.feature_key = _key AND p.subject = '' AND p.audience = CASE WHEN public.has_role(auth.uid(), 'admin') THEN 'manager' ELSE 'employee' END),
      (SELECT CASE WHEN public.has_role(auth.uid(), 'admin') THEN f.manager_default WHEN public.has_role(auth.uid(), 'branch') THEN f.employee_default ELSE 'off' END FROM public.feature_registry f WHERE f.key = _key),
      'off')
  END $$;

CREATE TABLE public.module_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_key text NOT NULL REFERENCES public.feature_registry(key) ON DELETE CASCADE CHECK (feature_key LIKE 'module-%'),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 150),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 5000),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX module_items_feature_idx ON public.module_items (feature_key, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.module_items TO authenticated;
GRANT ALL ON public.module_items TO service_role;
ALTER TABLE public.module_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY module_items_read ON public.module_items FOR SELECT TO authenticated USING (public.feature_access(feature_key));
CREATE POLICY module_items_insert ON public.module_items FOR INSERT TO authenticated WITH CHECK (public.feature_access(feature_key, true) AND created_by = (select auth.uid()));
CREATE POLICY module_items_update ON public.module_items FOR UPDATE TO authenticated USING (public.feature_access(feature_key, true)) WITH CHECK (public.feature_access(feature_key, true));
CREATE POLICY module_items_delete ON public.module_items FOR DELETE TO authenticated USING (public.feature_access(feature_key, true));
CREATE FUNCTION public.touch_module_item() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN NEW.updated_at := clock_timestamp(); NEW.created_by := OLD.created_by; NEW.feature_key := OLD.feature_key; RETURN NEW; END $$;
CREATE TRIGGER touch_module_item BEFORE UPDATE ON public.module_items FOR EACH ROW EXECUTE FUNCTION public.touch_module_item();

DO $$ DECLARE d text; BEGIN
  SELECT pg_get_functiondef('public.save_staff_file(uuid,text,uuid,text,jsonb)'::regprocedure) INTO d;
  IF position('contract_path=COALESCE(_profile->>''contract_path'',contract_path)' IN d) = 0 THEN RAISE EXCEPTION 'save_staff_file body changed'; END IF;
  d := replace(d, 'contract_path=COALESCE(_profile->>''contract_path'',contract_path)', 'contract_path=CASE WHEN _profile ? ''contract_path'' THEN _profile->>''contract_path'' ELSE contract_path END');
  EXECUTE d;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.feature_registry, public.module_items, public.staff_document_submissions;