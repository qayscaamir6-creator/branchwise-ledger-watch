CREATE TABLE public.staff_profiles (
  staff_id uuid PRIMARY KEY REFERENCES public.staff_members(id) ON DELETE CASCADE,
  phone text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 30),
  monthly_salary numeric NOT NULL DEFAULT 0 CHECK (monthly_salary >= 0 AND monthly_salary <= 999999999),
  home_address text NOT NULL DEFAULT '' CHECK (char_length(home_address) <= 200),
  guarantor_name text NOT NULL DEFAULT '' CHECK (char_length(guarantor_name) <= 80),
  guarantor_phone text NOT NULL DEFAULT '' CHECK (char_length(guarantor_phone) <= 30),
  start_date date,
  photo_path text CHECK (photo_path IS NULL OR photo_path LIKE staff_id::text || '/%'),
  id_photo_path text CHECK (id_photo_path IS NULL OR id_photo_path LIKE staff_id::text || '/%'),
  guarantor_doc_path text CHECK (guarantor_doc_path IS NULL OR guarantor_doc_path LIKE staff_id::text || '/%'),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.staff_profiles TO authenticated;
GRANT ALL ON public.staff_profiles TO service_role;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read staff files" ON public.staff_profiles FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins create staff files" ON public.staff_profiles FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins edit staff files" ON public.staff_profiles FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.stamp_staff_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'UPDATE' THEN NEW.created_at := OLD.created_at; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER staff_profiles_stamp BEFORE INSERT OR UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.stamp_staff_profile();

CREATE TABLE public.company_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 150),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 5000),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_rules TO authenticated;
GRANT ALL ON public.company_rules TO service_role;
ALTER TABLE public.company_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff and admins read company rules" ON public.company_rules FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.is_assigned_branch_user((select auth.uid()))));
CREATE POLICY "Admins add company rules" ON public.company_rules FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins edit company rules" ON public.company_rules FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins delete company rules" ON public.company_rules FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.stamp_company_rule() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  NEW.title := btrim(NEW.title);
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'UPDATE' THEN
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
  ELSE
    NEW.created_at := now();
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER company_rules_stamp BEFORE INSERT OR UPDATE ON public.company_rules
  FOR EACH ROW EXECUTE FUNCTION public.stamp_company_rule();

CREATE OR REPLACE FUNCTION public.audit_company_rule() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN
    PERFORM public.log_admin_action(auth.uid(), 'Xeer la tirtiray', left(OLD.title, 150));
  ELSIF TG_OP = 'INSERT' THEN
    PERFORM public.log_admin_action(auth.uid(), 'Xeer cusub la daray', left(NEW.title, 150));
  ELSE
    PERFORM public.log_admin_action(auth.uid(), 'Xeer la beddelay', left(NEW.title, 150));
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.audit_company_rule() FROM public, anon, authenticated;
CREATE TRIGGER company_rules_audit AFTER INSERT OR UPDATE OR DELETE ON public.company_rules
  FOR EACH ROW EXECUTE FUNCTION public.audit_company_rule();

CREATE POLICY "Admins read staff documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'staff-documents' AND (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins upload staff documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'staff-documents' AND (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$');
CREATE POLICY "Admins delete staff documents" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'staff-documents' AND (select public.has_role((select auth.uid()), 'admin'::public.app_role)));