-- 1. Role enum and user_roles table
CREATE TYPE public.app_role AS ENUM ('admin', 'branch');

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

REVOKE EXECUTE ON FUNCTION public.has_role(UUID, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(UUID, public.app_role) TO authenticated, service_role;

CREATE POLICY "Users can view their own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 2. Branches table (Meherad 1 - 8)
CREATE TABLE public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_number INTEGER NOT NULL UNIQUE CHECK (branch_number BETWEEN 1 AND 8),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.branches TO authenticated;
GRANT ALL ON public.branches TO service_role;

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

INSERT INTO public.branches (branch_number, name) VALUES
  (1, 'Meherad 1'),
  (2, 'Meherad 2'),
  (3, 'Meherad 3'),
  (4, 'Meherad 4'),
  (5, 'Meherad 5'),
  (6, 'Meherad 6'),
  (7, 'Meherad 7'),
  (8, 'Meherad 8');

-- 3. Profiles table
CREATE TABLE public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL DEFAULT '',
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_branch_member(_user_id UUID, _branch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    INNER JOIN public.user_roles r ON r.user_id = p.user_id AND r.role = 'branch'
    WHERE p.user_id = _user_id
      AND p.branch_id = _branch_id
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_branch_member(UUID, UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_branch_member(UUID, UUID) TO authenticated, service_role;

CREATE POLICY "Users can read own profile and admins read all"
  ON public.profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update any profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Branches readable by admin or assigned member"
  ON public.branches FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.is_branch_member(auth.uid(), id));

CREATE POLICY "Admins can rename branches"
  ON public.branches FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', '')
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Accounting entries table
CREATE TABLE public.accounting_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  submitted_by UUID NOT NULL,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  income NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (income >= 0),
  expense NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (expense >= 0),
  notes TEXT NOT NULL DEFAULT '',
  voice_note_path TEXT,
  voice_note_duration_sec INTEGER CHECK (voice_note_duration_sec IS NULL OR voice_note_duration_sec >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_accounting_entries_branch_date ON public.accounting_entries (branch_id, entry_date DESC, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.accounting_entries TO authenticated;
GRANT ALL ON public.accounting_entries TO service_role;

ALTER TABLE public.accounting_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin sees all entries; branch sees own entries"
  ON public.accounting_entries FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.is_branch_member(auth.uid(), branch_id));

CREATE POLICY "Branch submits own entries; admin can submit for any"
  ON public.accounting_entries FOR INSERT TO authenticated
  WITH CHECK (
    submitted_by = auth.uid()
    AND (public.has_role(auth.uid(), 'admin') OR public.is_branch_member(auth.uid(), branch_id))
  );

CREATE POLICY "Only admin can delete entries"
  ON public.accounting_entries FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- 5. App settings singleton table
CREATE TABLE public.app_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  admin_whatsapp_phone TEXT NOT NULL DEFAULT '',
  currency_code TEXT NOT NULL DEFAULT 'USD',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_settings (id, admin_whatsapp_phone, currency_code) VALUES (1, '', 'USD');

CREATE POLICY "Only admin can read app settings"
  ON public.app_settings FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Only admin can update app settings"
  ON public.app_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 6. WhatsApp outbound messages table
CREATE TABLE public.whatsapp_outbound_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID REFERENCES public.accounting_entries(id) ON DELETE SET NULL,
  recipient_phone TEXT NOT NULL,
  message_body TEXT NOT NULL,
  provider_message_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  error_details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_whatsapp_outbound_entry ON public.whatsapp_outbound_messages (entry_id, created_at DESC);

GRANT SELECT ON public.whatsapp_outbound_messages TO authenticated;
GRANT ALL ON public.whatsapp_outbound_messages TO service_role;

ALTER TABLE public.whatsapp_outbound_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Only admin can view WhatsApp outbound log"
  ON public.whatsapp_outbound_messages FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- 7. WhatsApp webhook durable inbox table
CREATE TABLE public.whatsapp_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id TEXT NOT NULL UNIQUE,
  event TEXT NOT NULL,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  processing_error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deferred_until TIMESTAMPTZ
);

CREATE INDEX idx_whatsapp_webhook_pending ON public.whatsapp_webhook_events (next_retry_at)
  WHERE processed_at IS NULL;

GRANT SELECT ON public.whatsapp_webhook_events TO authenticated;
GRANT ALL ON public.whatsapp_webhook_events TO service_role;

ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Only admin can view WhatsApp webhook inbox"
  ON public.whatsapp_webhook_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
