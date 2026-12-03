UPDATE public.app_settings
SET admin_whatsapp_phone = '252672222291',
    currency_code = 'USD',
    updated_at = now()
WHERE id = 1;

CREATE POLICY "Admin or branch member can upload voice notes"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'voice-notes'
    AND (
      public.has_role(auth.uid(), 'admin')
      OR (
        array_length(storage.foldername(name), 1) >= 1
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.is_branch_member(auth.uid(), ((storage.foldername(name))[1])::uuid)
      )
    )
  );

CREATE POLICY "Admin or branch member can read voice notes"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'voice-notes'
    AND (
      public.has_role(auth.uid(), 'admin')
      OR (
        array_length(storage.foldername(name), 1) >= 1
        AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.is_branch_member(auth.uid(), ((storage.foldername(name))[1])::uuid)
      )
    )
  );

CREATE POLICY "Only admin can delete voice notes"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'voice-notes'
    AND public.has_role(auth.uid(), 'admin')
  );
