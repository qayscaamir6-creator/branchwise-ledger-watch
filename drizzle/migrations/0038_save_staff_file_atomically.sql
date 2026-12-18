CREATE OR REPLACE FUNCTION public.save_staff_file(_staff_id uuid, _full_name text, _branch_id uuid, _shift text, _profile jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.has_role(auth.uid(), 'admin'::public.app_role), false) THEN
    RAISE EXCEPTION 'Admin Guud iyo Maamulaha Shaqada oo keliya ayaa kaydin kara faylasha shaqaalaha.' USING ERRCODE = '42501';
  END IF;
  IF _staff_id IS NULL OR _branch_id IS NULL OR char_length(btrim(_full_name)) NOT BETWEEN 2 AND 80 OR _full_name IS NULL OR _shift IS NULL OR _shift NOT IN ('day', 'night') OR jsonb_typeof(_profile) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Geli magaca, meheradda iyo kooxda shaqaalaha oo sax ah.';
  END IF;
  INSERT INTO public.staff_members(id, full_name, branch_id, shift) VALUES (_staff_id, btrim(_full_name), _branch_id, _shift)
    ON CONFLICT (id) DO UPDATE SET full_name=EXCLUDED.full_name, branch_id=EXCLUDED.branch_id, shift=EXCLUDED.shift;
  INSERT INTO public.staff_profiles(staff_id, phone, monthly_salary, home_address, guarantor_name, guarantor_phone, start_date, photo_path, id_photo_path, guarantor_doc_path)
  VALUES (_staff_id, COALESCE(_profile->>'phone',''), COALESCE((_profile->>'monthly_salary')::numeric,0), COALESCE(_profile->>'home_address',''), COALESCE(_profile->>'guarantor_name',''), COALESCE(_profile->>'guarantor_phone',''), NULLIF(_profile->>'start_date','')::date, NULLIF(_profile->>'photo_path',''), NULLIF(_profile->>'id_photo_path',''), NULLIF(_profile->>'guarantor_doc_path',''))
  ON CONFLICT(staff_id) DO UPDATE SET phone=EXCLUDED.phone, monthly_salary=EXCLUDED.monthly_salary, home_address=EXCLUDED.home_address, guarantor_name=EXCLUDED.guarantor_name, guarantor_phone=EXCLUDED.guarantor_phone, start_date=EXCLUDED.start_date, photo_path=EXCLUDED.photo_path, id_photo_path=EXCLUDED.id_photo_path, guarantor_doc_path=EXCLUDED.guarantor_doc_path;
  RETURN _staff_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_staff_file(uuid,text,uuid,text,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_staff_file(uuid,text,uuid,text,jsonb) TO authenticated,service_role;