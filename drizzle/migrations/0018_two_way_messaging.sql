ALTER TABLE public.internal_messages
  ADD COLUMN admin_read_at timestamptz,
  ADD COLUMN admin_voice_played_at timestamptz;

DROP POLICY "Only the Admin sends messages" ON public.internal_messages;
CREATE POLICY "Admin and branches send messages" ON public.internal_messages
FOR INSERT TO authenticated
WITH CHECK (
  kind = 'message'
  AND entry_id IS NULL
  AND admin_read_at IS NULL
  AND admin_voice_played_at IS NULL
  AND sender_user_id = auth.uid()
  AND (char_length(btrim(body)) > 0 OR attachment_path IS NOT NULL OR voice_note_path IS NOT NULL)
  AND (voice_note_duration_sec IS NULL OR (voice_note_path IS NOT NULL AND voice_note_duration_sec BETWEEN 1 AND 3600))
  AND (
    (
      sender_branch_id IS NULL
      AND public.has_role(auth.uid(), 'admin'::public.app_role)
      AND (is_broadcast OR recipient_branch_id IS NOT NULL)
      AND (attachment_path IS NULL OR attachment_path LIKE 'admin/%')
      AND (voice_note_path IS NULL OR voice_note_path LIKE 'admin/%')
    )
    OR
    (
      sender_branch_id IS NOT NULL
      AND public.is_branch_member(auth.uid(), sender_branch_id)
      AND recipient_branch_id IS NULL
      AND (attachment_path IS NULL OR attachment_path LIKE sender_branch_id::text || '/%')
      AND (voice_note_path IS NULL OR voice_note_path LIKE sender_branch_id::text || '/chat/%')
    )
  )
);

CREATE POLICY "Branch reads receipts of its own messages" ON public.message_reads
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.internal_messages m
    WHERE m.id = message_reads.message_id
      AND m.sender_branch_id IS NOT NULL
      AND public.is_branch_member(auth.uid(), m.sender_branch_id)
  )
);

CREATE POLICY "Branch member can upload own receipts" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'receipts'
  AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
  AND public.is_branch_member(auth.uid(), ((storage.foldername(name))[1])::uuid)
);

CREATE OR REPLACE FUNCTION public.mark_messages_read(_message_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _branch uuid;
  _count integer;
BEGIN
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    UPDATE public.internal_messages m
    SET admin_read_at = now()
    WHERE m.id = ANY(_message_ids)
      AND m.kind = 'message'
      AND m.sender_branch_id IS NOT NULL
      AND m.admin_read_at IS NULL;
    GET DIAGNOSTICS _count = ROW_COUNT;
    RETURN _count;
  END IF;

  SELECT p.branch_id INTO _branch FROM public.profiles p WHERE p.user_id = auth.uid();
  IF _branch IS NULL OR NOT public.is_branch_member(auth.uid(), _branch) THEN
    RETURN 0;
  END IF;
  INSERT INTO public.message_reads (message_id, branch_id, read_by)
  SELECT m.id, _branch, auth.uid()
  FROM public.internal_messages m
  WHERE m.id = ANY(_message_ids)
    AND m.kind = 'message'
    AND m.sender_branch_id IS DISTINCT FROM _branch
    AND (m.is_broadcast OR (m.sender_branch_id IS NULL AND m.recipient_branch_id = _branch))
  ON CONFLICT (message_id, branch_id) DO NOTHING;
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_voice_played(_message_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _branch uuid;
  _count integer;
BEGIN
  IF public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    UPDATE public.internal_messages m
    SET admin_voice_played_at = COALESCE(m.admin_voice_played_at, now()),
        admin_read_at = COALESCE(m.admin_read_at, now())
    WHERE m.id = _message_id
      AND m.kind = 'message'
      AND m.sender_branch_id IS NOT NULL
      AND m.voice_note_path IS NOT NULL;
    GET DIAGNOSTICS _count = ROW_COUNT;
    RETURN _count > 0;
  END IF;

  SELECT p.branch_id INTO _branch FROM public.profiles p WHERE p.user_id = auth.uid();
  IF _branch IS NULL OR NOT public.is_branch_member(auth.uid(), _branch) THEN
    RETURN false;
  END IF;
  INSERT INTO public.message_reads (message_id, branch_id, read_by, voice_played_at)
  SELECT m.id, _branch, auth.uid(), now()
  FROM public.internal_messages m
  WHERE m.id = _message_id
    AND m.kind = 'message'
    AND m.voice_note_path IS NOT NULL
    AND m.sender_branch_id IS DISTINCT FROM _branch
    AND (m.is_broadcast OR (m.sender_branch_id IS NULL AND m.recipient_branch_id = _branch))
  ON CONFLICT (message_id, branch_id)
  DO UPDATE SET voice_played_at = COALESCE(public.message_reads.voice_played_at, now());
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count > 0;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.mark_messages_read(uuid[]) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.mark_voice_played(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mark_messages_read(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_voice_played(uuid) TO authenticated, service_role;