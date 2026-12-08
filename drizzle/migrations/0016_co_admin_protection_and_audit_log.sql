-- The existing Admin (the owner) becomes the Main Admin; later admins without this role are Second Admins.
INSERT INTO public.user_roles (user_id, role)
SELECT user_id, 'main_admin'::public.app_role FROM public.user_roles WHERE role = 'admin'
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_label(_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'main_admin') THEN 'Admin Guud'
    WHEN EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'admin') THEN 'Admin Labaad'
  END
$$;
REVOKE ALL ON FUNCTION public.admin_label(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_label(uuid) TO service_role;

CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL,
  actor_label text NOT NULL,
  actor_name text NOT NULL DEFAULT '',
  action text NOT NULL,
  details text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_log_created_at_idx ON public.admin_audit_log (created_at DESC);
GRANT SELECT ON public.admin_audit_log TO authenticated;
GRANT ALL ON public.admin_audit_log TO service_role;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Only admins read the audit log" ON public.admin_audit_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Rows are written only by triggers and by server code; the actor label is decided here, never by the caller.
CREATE OR REPLACE FUNCTION public.log_admin_action(_actor uuid, _action text, _details text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  lbl text;
  nm text;
BEGIN
  IF _actor IS NULL THEN RETURN; END IF;
  lbl := public.admin_label(_actor);
  IF lbl IS NULL THEN RETURN; END IF;
  SELECT NULLIF(btrim(full_name), '') INTO nm FROM public.profiles WHERE user_id = _actor;
  INSERT INTO public.admin_audit_log (actor_user_id, actor_label, actor_name, action, details)
  VALUES (_actor, lbl, COALESCE(nm, ''), _action, COALESCE(_details, ''));
END;
$$;
REVOKE ALL ON FUNCTION public.log_admin_action(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_admin_action(uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.audit_admin_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  parts text[] := '{}';
  bname text;
  sname text;
BEGIN
  IF actor IS NULL OR public.admin_label(actor) IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'branches' THEN
    IF OLD.name IS DISTINCT FROM NEW.name THEN
      parts := parts || ('Magaca: ' || OLD.name || ' → ' || NEW.name);
    END IF;
    IF OLD.target_amount IS DISTINCT FROM NEW.target_amount THEN
      parts := parts || ('Xadka: $' || to_char(OLD.target_amount, 'FM999,999,999,990.00') || ' → $' || to_char(NEW.target_amount, 'FM999,999,999,990.00'));
    END IF;
    IF OLD.shift_start_time IS DISTINCT FROM NEW.shift_start_time THEN
      parts := parts || ('Galinka Hore: ' || COALESCE(to_char(OLD.shift_start_time, 'HH24:MI'), '—') || ' → ' || COALESCE(to_char(NEW.shift_start_time, 'HH24:MI'), '—'));
    END IF;
    IF OLD.night_shift_start_time IS DISTINCT FROM NEW.night_shift_start_time THEN
      parts := parts || ('Galinka Habeenka: ' || to_char(OLD.night_shift_start_time, 'HH24:MI') || ' → ' || to_char(NEW.night_shift_start_time, 'HH24:MI'));
    END IF;
    IF array_length(parts, 1) IS NULL THEN RETURN NULL; END IF;
    PERFORM public.log_admin_action(actor, 'Meherad la beddelay', NEW.name || ' — ' || array_to_string(parts, ' • '));

  ELSIF TG_TABLE_NAME = 'staff_members' THEN
    SELECT name INTO bname FROM public.branches WHERE id = NEW.branch_id;
    IF TG_OP = 'INSERT' THEN
      PERFORM public.log_admin_action(actor, 'Shaqaale la daray', NEW.full_name || ' • ' || COALESCE(bname, ''));
    ELSIF OLD.active IS DISTINCT FROM NEW.active THEN
      PERFORM public.log_admin_action(actor, CASE WHEN NEW.active THEN 'Shaqaale la soo celiyay' ELSE 'Shaqaale la joojiyay' END, NEW.full_name || ' • ' || COALESCE(bname, ''));
    ELSIF OLD.full_name IS DISTINCT FROM NEW.full_name OR OLD.branch_id IS DISTINCT FROM NEW.branch_id OR OLD.shift IS DISTINCT FROM NEW.shift THEN
      PERFORM public.log_admin_action(actor, 'Shaqaale la beddelay', NEW.full_name || ' • ' || COALESCE(bname, ''));
    END IF;

  ELSIF TG_TABLE_NAME = 'attendance_records' THEN
    IF OLD.excused IS DISTINCT FROM NEW.excused THEN
      SELECT full_name INTO sname FROM public.staff_members WHERE id = NEW.staff_id;
      PERFORM public.log_admin_action(actor, CASE WHEN NEW.excused THEN 'Ganaax la cafiyay' ELSE 'Cafis laga noqday' END,
        COALESCE(sname, 'Shaqaale') || ' • ' || to_char(NEW.work_date, 'DD/MM/YYYY'));
    END IF;

  ELSIF TG_TABLE_NAME = 'internal_messages' THEN
    IF NEW.kind = 'message' THEN
      SELECT name INTO bname FROM public.branches WHERE id = NEW.recipient_branch_id;
      PERFORM public.log_admin_action(actor, 'Fariin la diray',
        CASE WHEN NEW.is_broadcast THEN 'Dhammaan meheradaha' ELSE COALESCE(bname, 'Meherad') END || ' — ' ||
        CASE WHEN NEW.voice_note_path IS NOT NULL THEN '🎤 Cod la duubay'
             WHEN btrim(NEW.body) <> '' THEN left(btrim(NEW.body), 80)
             ELSE 'Rasiid' END);
    END IF;

  ELSIF TG_TABLE_NAME = 'accounting_entries' THEN
    IF TG_OP = 'DELETE' THEN
      SELECT name INTO bname FROM public.branches WHERE id = OLD.branch_id;
      PERFORM public.log_admin_action(actor, 'Xisaab la tirtiray', COALESCE(bname, '') || ' • ' || to_char(OLD.entry_date, 'DD/MM/YYYY')
        || ' • Soo galay: $' || to_char(OLD.income, 'FM999,999,999,990.00') || ' • Baxay: $' || to_char(OLD.expense, 'FM999,999,999,990.00'));
    ELSE
      SELECT name INTO bname FROM public.branches WHERE id = NEW.branch_id;
      PERFORM public.log_admin_action(actor, CASE WHEN TG_OP = 'INSERT' THEN 'Xisaab la geliyay' ELSE 'Xisaab la saxay' END,
        COALESCE(bname, '') || ' • ' || to_char(NEW.entry_date, 'DD/MM/YYYY')
        || ' • Soo galay: $' || to_char(NEW.income, 'FM999,999,999,990.00') || ' • Baxay: $' || to_char(NEW.expense, 'FM999,999,999,990.00'));
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.audit_admin_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER branches_audit AFTER UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER staff_members_audit AFTER INSERT OR UPDATE ON public.staff_members FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER attendance_records_audit AFTER UPDATE ON public.attendance_records FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER internal_messages_audit AFTER INSERT ON public.internal_messages FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER accounting_entries_audit AFTER INSERT OR UPDATE OR DELETE ON public.accounting_entries FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();

-- Messages carry which Admin wrote them; the label is set here so a caller cannot choose it.
ALTER TABLE public.internal_messages ADD COLUMN sender_label text;
UPDATE public.internal_messages SET sender_label = 'Admin Guud' WHERE kind = 'message' AND sender_branch_id IS NULL;

CREATE OR REPLACE FUNCTION public.set_message_sender_label()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  lbl text;
  nm text;
BEGIN
  NEW.sender_label := NULL;
  IF NEW.kind IN ('message', 'transaction') THEN
    lbl := public.admin_label(NEW.sender_user_id);
    IF lbl IS NOT NULL THEN
      SELECT NULLIF(btrim(full_name), '') INTO nm FROM public.profiles WHERE user_id = NEW.sender_user_id;
      NEW.sender_label := lbl || COALESCE(' • ' || nm, '');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_message_sender_label() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER internal_messages_sender_label BEFORE INSERT ON public.internal_messages FOR EACH ROW EXECUTE FUNCTION public.set_message_sender_label();

-- A Second Admin may edit branch staff profiles, never an Admin's profile.
DROP POLICY "Admins can update any profile" ON public.profiles;
CREATE POLICY "Admins update profiles; only the Main Admin edits admin profiles" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND (public.has_role(auth.uid(), 'main_admin') OR NOT public.has_role(user_id, 'admin')))
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND (public.has_role(auth.uid(), 'main_admin') OR NOT public.has_role(user_id, 'admin')));