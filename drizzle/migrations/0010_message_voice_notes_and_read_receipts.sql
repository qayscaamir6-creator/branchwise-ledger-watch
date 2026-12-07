ALTER TABLE public.internal_messages
  ADD COLUMN voice_note_path text,
  ADD COLUMN voice_note_duration_sec integer;

DROP POLICY "Only the Admin sends messages" ON public.internal_messages;
CREATE POLICY "Only the Admin sends messages" ON public.internal_messages
FOR INSERT TO authenticated
WITH CHECK (
  kind = 'message'
  AND entry_id IS NULL
  AND sender_user_id = auth.uid()
  AND sender_branch_id IS NULL
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
  AND (char_length(btrim(body)) > 0 OR attachment_path IS NOT NULL OR voice_note_path IS NOT NULL)
  AND (is_broadcast OR recipient_branch_id IS NOT NULL)
  AND (attachment_path IS NULL OR attachment_path LIKE 'admin/%')
  AND (voice_note_path IS NULL OR voice_note_path LIKE 'admin/%')
  AND (voice_note_duration_sec IS NULL OR (voice_note_path IS NOT NULL AND voice_note_duration_sec BETWEEN 1 AND 3600))
);

CREATE TABLE public.message_reads (
  message_id uuid NOT NULL REFERENCES public.internal_messages(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  read_by uuid NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  voice_played_at timestamptz,
  PRIMARY KEY (message_id, branch_id)
);
CREATE INDEX message_reads_branch_id_idx ON public.message_reads (branch_id);

GRANT SELECT ON public.message_reads TO authenticated;
GRANT ALL ON public.message_reads TO service_role;
ALTER TABLE public.message_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin reads all read receipts; branch reads its own" ON public.message_reads
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_branch_member(auth.uid(), branch_id));

-- Receipts are written only through these functions, so the time is the server's and a branch
-- can only mark Admin messages addressed to it.
CREATE OR REPLACE FUNCTION public.mark_messages_read(_message_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _branch uuid;
  _count integer;
BEGIN
  SELECT p.branch_id INTO _branch FROM public.profiles p WHERE p.user_id = auth.uid();
  IF _branch IS NULL THEN
    RETURN 0;
  END IF;
  INSERT INTO public.message_reads (message_id, branch_id, read_by)
  SELECT m.id, _branch, auth.uid()
  FROM public.internal_messages m
  WHERE m.id = ANY(_message_ids)
    AND m.kind = 'message'
    AND m.sender_branch_id IS NULL
    AND (m.is_broadcast OR m.recipient_branch_id = _branch)
  ON CONFLICT (message_id, branch_id) DO NOTHING;
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_voice_played(_message_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _branch uuid;
  _count integer;
BEGIN
  SELECT p.branch_id INTO _branch FROM public.profiles p WHERE p.user_id = auth.uid();
  IF _branch IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public.message_reads (message_id, branch_id, read_by, voice_played_at)
  SELECT m.id, _branch, auth.uid(), now()
  FROM public.internal_messages m
  WHERE m.id = _message_id
    AND m.kind = 'message'
    AND m.sender_branch_id IS NULL
    AND m.voice_note_path IS NOT NULL
    AND (m.is_broadcast OR m.recipient_branch_id = _branch)
  ON CONFLICT (message_id, branch_id)
  DO UPDATE SET voice_played_at = COALESCE(public.message_reads.voice_played_at, now());
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count > 0;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_messages_read(uuid[]) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.mark_voice_played(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mark_messages_read(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_voice_played(uuid) TO authenticated, service_role;

ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reads;