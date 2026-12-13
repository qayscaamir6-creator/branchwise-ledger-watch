CREATE TABLE public.company_records_lock (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  pin_hash text NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.company_records_lock FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.company_records_lock TO service_role;
ALTER TABLE public.company_records_lock ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.company_records_unlocks (
  session_key text PRIMARY KEY,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
REVOKE ALL ON public.company_records_unlocks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.company_records_unlocks TO service_role;
ALTER TABLE public.company_records_unlocks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.company_records_session_key()
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(NULLIF(auth.jwt() ->> 'session_id', ''), auth.uid()::text)
$$;

CREATE OR REPLACE FUNCTION public.company_records_unlocked()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.company_records_lock)
     AND EXISTS (
       SELECT 1 FROM public.company_records_unlocks u
       WHERE u.session_key = public.company_records_session_key()
         AND u.user_id = auth.uid()
         AND u.expires_at > now()
     )
$$;

CREATE OR REPLACE FUNCTION public.company_records_pin_is_set()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'main_admin') THEN
    RAISE EXCEPTION 'Admin Guud oo keliya ayaa geli kara qaybtan.' USING ERRCODE = '42501';
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.company_records_lock);
END $$;

CREATE OR REPLACE FUNCTION public.lock_company_records()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  DELETE FROM public.company_records_unlocks
   WHERE (session_key = public.company_records_session_key() AND user_id = auth.uid())
      OR expires_at <= now();
END $$;

CREATE OR REPLACE FUNCTION public.unlock_company_records(_pin text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _hash text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'main_admin') THEN
    RAISE EXCEPTION 'Admin Guud oo keliya ayaa geli kara qaybtan.' USING ERRCODE = '42501';
  END IF;
  SELECT pin_hash INTO _hash FROM public.company_records_lock;
  IF _hash IS NULL OR _pin IS NULL OR length(_pin) > 64 OR extensions.crypt(_pin, _hash) <> _hash THEN
    RETURN false;
  END IF;
  INSERT INTO public.company_records_unlocks (session_key, user_id, expires_at)
  VALUES (public.company_records_session_key(), auth.uid(), now() + interval '12 hours')
  ON CONFLICT (session_key) DO UPDATE SET user_id = EXCLUDED.user_id, expires_at = EXCLUDED.expires_at;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.set_company_records_pin(_new_pin text, _current_pin text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _hash text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'main_admin') THEN
    RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara furahan.' USING ERRCODE = '42501';
  END IF;
  IF _new_pin IS NULL OR length(_new_pin) < 4 OR length(_new_pin) > 64 THEN
    RAISE EXCEPTION 'Furaha sirta ahi waa inuu ahaadaa 4 ilaa 64 xaraf ama lambar.' USING ERRCODE = '22023';
  END IF;
  SELECT pin_hash INTO _hash FROM public.company_records_lock FOR UPDATE;
  IF _hash IS NOT NULL AND (_current_pin IS NULL OR length(_current_pin) > 64 OR extensions.crypt(_current_pin, _hash) <> _hash) THEN
    RAISE EXCEPTION 'Furaha hadda jira sax ma aha.' USING ERRCODE = '28P01';
  END IF;
  INSERT INTO public.company_records_lock (id, pin_hash, updated_by, updated_at)
  VALUES (true, extensions.crypt(_new_pin, extensions.gen_salt('bf', 10)), auth.uid(), now())
  ON CONFLICT (id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_by = EXCLUDED.updated_by, updated_at = now();
  -- Every other open session must enter the new secret; this one stays open.
  DELETE FROM public.company_records_unlocks WHERE session_key <> public.company_records_session_key();
  INSERT INTO public.company_records_unlocks (session_key, user_id, expires_at)
  VALUES (public.company_records_session_key(), auth.uid(), now() + interval '12 hours')
  ON CONFLICT (session_key) DO UPDATE SET user_id = EXCLUDED.user_id, expires_at = EXCLUDED.expires_at;
END $$;

REVOKE ALL ON FUNCTION public.company_records_session_key(), public.company_records_unlocked(), public.company_records_pin_is_set(), public.lock_company_records(), public.unlock_company_records(text), public.set_company_records_pin(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_records_session_key(), public.company_records_unlocked(), public.company_records_pin_is_set(), public.lock_company_records(), public.unlock_company_records(text), public.set_company_records_pin(text, text) TO authenticated, service_role;

ALTER POLICY "Main admin reads company records" ON public.company_records
  USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) AND (SELECT public.company_records_unlocked()));
ALTER POLICY "Main admin deletes company records" ON public.company_records
  USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) AND (SELECT public.company_records_unlocked()));
ALTER POLICY "Main admin edits company records" ON public.company_records
  USING ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) AND (SELECT public.company_records_unlocked()))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) AND (SELECT public.company_records_unlocked()));
ALTER POLICY "Main admin creates company records" ON public.company_records
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'main_admin'::public.app_role)) AND (SELECT public.company_records_unlocked()) AND (created_by = (SELECT auth.uid())));