CREATE OR REPLACE FUNCTION public.is_assigned_branch_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id = p.user_id
    WHERE p.user_id = _user_id
      AND p.branch_id IS NOT NULL
      AND r.role = 'branch'
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_assigned_branch_user(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_assigned_branch_user(uuid) TO authenticated, service_role;

-- Shared read-only visibility of every branch and its ledger.
DROP POLICY "Branches readable by admin or assigned member" ON public.branches;
CREATE POLICY "Admin and assigned branch users read all branches"
  ON public.branches FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.is_assigned_branch_user(auth.uid()));

DROP POLICY "Admin sees all entries; branch sees own entries" ON public.accounting_entries;
CREATE POLICY "Admin and assigned branch users read all entries"
  ON public.accounting_entries FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.is_assigned_branch_user(auth.uid()));

-- A branch edits only its own entries, and only the amount, date and note.
GRANT UPDATE (entry_date, income, expense, notes) ON public.accounting_entries TO authenticated;
CREATE POLICY "Branch edits own entries; admin can edit any"
  ON public.accounting_entries FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.is_branch_member(auth.uid(), branch_id))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.is_branch_member(auth.uid(), branch_id));

COMMENT ON COLUMN public.accounting_entries.category_amounts IS 'DEPRECATED: replaced by the single income amount';

CREATE OR REPLACE FUNCTION public.enforce_branch_target() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  required_amount numeric;
BEGIN
  SELECT target_amount INTO required_amount FROM public.branches WHERE id = NEW.branch_id FOR SHARE;
  IF required_amount IS NULL THEN RAISE EXCEPTION 'Meheradda lama helin'; END IF;

  NEW.category_amounts := '{}'::jsonb;
  NEW.income := round(COALESCE(NEW.income, 0), 2);
  NEW.expense := round(COALESCE(NEW.expense, 0), 2);

  IF NEW.income < 0 OR NEW.expense < 0 THEN
    RAISE EXCEPTION 'Lacagtu waa inaysan ka yaraan eber.';
  END IF;

  IF NEW.income < required_amount THEN
    RAISE EXCEPTION 'Xisaabta laga rabo: %, cadadka dhiman: %', required_amount, required_amount - NEW.income;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_branch_target() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_branch_target() TO service_role;

DROP TRIGGER enforce_accounting_target ON public.accounting_entries;
CREATE TRIGGER enforce_accounting_target
  BEFORE INSERT OR UPDATE ON public.accounting_entries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_branch_target();

DROP TRIGGER accounting_entries_z_balance_alert ON public.accounting_entries;
CREATE TRIGGER accounting_entries_z_balance_alert
  AFTER INSERT OR UPDATE OR DELETE ON public.accounting_entries
  FOR EACH ROW EXECUTE FUNCTION public.entry_refresh_branch_balance();

CREATE OR REPLACE FUNCTION public.notify_admin_of_entry_edit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.internal_messages (kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, entry_id)
  VALUES (
    'transaction', COALESCE(auth.uid(), NEW.submitted_by), NEW.branch_id, NULL, false,
    'Xisaab la saxay — Soo galay: $' || to_char(OLD.income, 'FM999,999,999,990.00') || ' → $' || to_char(NEW.income, 'FM999,999,999,990.00')
      || ' • Baxay: $' || to_char(OLD.expense, 'FM999,999,999,990.00') || ' → $' || to_char(NEW.expense, 'FM999,999,999,990.00'),
    NEW.id
  );
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_admin_of_entry_edit() FROM public, anon, authenticated;

CREATE TRIGGER accounting_entries_notify_admin_edit
  AFTER UPDATE ON public.accounting_entries
  FOR EACH ROW
  WHEN (OLD.income IS DISTINCT FROM NEW.income OR OLD.expense IS DISTINCT FROM NEW.expense
        OR OLD.notes IS DISTINCT FROM NEW.notes OR OLD.entry_date IS DISTINCT FROM NEW.entry_date)
  EXECUTE FUNCTION public.notify_admin_of_entry_edit();

-- Only the Admin composes messages and uploads receipts.
DROP POLICY "Admin and branch members send messages as themselves" ON public.internal_messages;
CREATE POLICY "Only the Admin sends messages"
  ON public.internal_messages FOR INSERT TO authenticated
  WITH CHECK (
    kind = 'message'
    AND entry_id IS NULL
    AND sender_user_id = auth.uid()
    AND sender_branch_id IS NULL
    AND public.has_role(auth.uid(), 'admin')
    AND (char_length(btrim(body)) > 0 OR attachment_path IS NOT NULL)
    AND (is_broadcast OR recipient_branch_id IS NOT NULL)
    AND (attachment_path IS NULL OR attachment_path LIKE 'admin/%')
  );

DROP POLICY "Admin or branch member can upload receipts" ON storage.objects;
CREATE POLICY "Only the Admin can upload receipts"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] = 'admin'
    AND public.has_role(auth.uid(), 'admin')
  );

ALTER PUBLICATION supabase_realtime ADD TABLE public.branches;