CREATE TABLE public.internal_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'message',
  sender_user_id uuid NOT NULL,
  sender_branch_id uuid REFERENCES public.branches(id) ON DELETE CASCADE,
  recipient_branch_id uuid REFERENCES public.branches(id) ON DELETE CASCADE,
  is_broadcast boolean NOT NULL DEFAULT false,
  body text NOT NULL DEFAULT '',
  attachment_path text,
  attachment_name text,
  entry_id uuid REFERENCES public.accounting_entries(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internal_messages_kind_check CHECK (kind IN ('message', 'transaction')),
  CONSTRAINT internal_messages_body_length CHECK (char_length(body) <= 2000),
  CONSTRAINT internal_messages_broadcast_has_no_recipient CHECK (NOT is_broadcast OR recipient_branch_id IS NULL)
);

CREATE INDEX internal_messages_created_at_idx ON public.internal_messages (created_at DESC);
CREATE INDEX internal_messages_sender_branch_idx ON public.internal_messages (sender_branch_id);
CREATE INDEX internal_messages_recipient_branch_idx ON public.internal_messages (recipient_branch_id);
CREATE INDEX internal_messages_entry_idx ON public.internal_messages (entry_id);

GRANT SELECT, INSERT ON public.internal_messages TO authenticated;
GRANT ALL ON public.internal_messages TO service_role;

ALTER TABLE public.internal_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin reads all messages; branch reads its own conversations"
  ON public.internal_messages FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR (sender_branch_id IS NOT NULL AND public.is_branch_member(auth.uid(), sender_branch_id))
    OR (recipient_branch_id IS NOT NULL AND public.is_branch_member(auth.uid(), recipient_branch_id))
    OR (
      is_broadcast
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.branch_id IS NOT NULL
      )
    )
  );

CREATE POLICY "Admin and branch members send messages as themselves"
  ON public.internal_messages FOR INSERT TO authenticated
  WITH CHECK (
    kind = 'message'
    AND entry_id IS NULL
    AND sender_user_id = auth.uid()
    AND (char_length(btrim(body)) > 0 OR attachment_path IS NOT NULL)
    AND (
      (
        sender_branch_id IS NULL
        AND public.has_role(auth.uid(), 'admin')
        AND (is_broadcast OR recipient_branch_id IS NOT NULL)
        AND (attachment_path IS NULL OR attachment_path LIKE 'admin/%')
      )
      OR (
        sender_branch_id IS NOT NULL
        AND public.is_branch_member(auth.uid(), sender_branch_id)
        AND NOT is_broadcast
        AND recipient_branch_id IS DISTINCT FROM sender_branch_id
        AND (attachment_path IS NULL OR attachment_path LIKE sender_branch_id::text || '/%')
      )
    )
  );

CREATE TABLE public.message_thread_reads (
  user_id uuid NOT NULL,
  thread_key text NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, thread_key)
);

GRANT SELECT, INSERT, UPDATE ON public.message_thread_reads TO authenticated;
GRANT ALL ON public.message_thread_reads TO service_role;

ALTER TABLE public.message_thread_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read their own read markers"
  ON public.message_thread_reads FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users create their own read markers"
  ON public.message_thread_reads FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users update their own read markers"
  ON public.message_thread_reads FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.notify_admin_of_new_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  summary text;
BEGIN
  summary := 'Xisaab cusub — Soo galay: $' || to_char(NEW.income, 'FM999,999,999,990.00')
    || ' • Baxay: $' || to_char(NEW.expense, 'FM999,999,999,990.00')
    || ' • Haraaga: $' || to_char(NEW.income - NEW.expense, 'FM999,999,999,990.00');
  IF NEW.voice_note_path IS NOT NULL THEN
    summary := summary || ' • Cod ayaa ku lifaaqan';
  END IF;

  INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, entry_id)
  VALUES ('transaction', NEW.submitted_by, NEW.branch_id, NULL, false, summary, NEW.id);
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_admin_of_new_entry() FROM public, anon, authenticated;

CREATE TRIGGER accounting_entries_notify_admin
  AFTER INSERT ON public.accounting_entries
  FOR EACH ROW EXECUTE FUNCTION public.notify_admin_of_new_entry();

CREATE POLICY "Admin or branch member can upload receipts"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'receipts'
    AND array_length(storage.foldername(name), 1) >= 1
    AND (
      ((storage.foldername(name))[1] = 'admin' AND public.has_role(auth.uid(), 'admin'))
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND p.branch_id IS NOT NULL
          AND p.branch_id::text = (storage.foldername(name))[1]
      )
    )
  );

CREATE POLICY "Admin or branch member can read own receipt uploads"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'receipts'
    AND (
      public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND p.branch_id IS NOT NULL
          AND p.branch_id::text = (storage.foldername(name))[1]
      )
    )
  );

ALTER PUBLICATION supabase_realtime ADD TABLE public.internal_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.accounting_entries;

COMMENT ON TABLE public.whatsapp_outbound_messages IS 'DEPRECATED: replaced by internal_messages (in-app messaging)';
COMMENT ON TABLE public.whatsapp_webhook_events IS 'DEPRECATED: replaced by internal_messages (in-app messaging)';