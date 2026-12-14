CREATE TABLE public.account_presence (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
 branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
 last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_presence_branch_id_idx ON public.account_presence(branch_id);
GRANT SELECT ON public.account_presence TO authenticated;
GRANT ALL ON public.account_presence TO service_role;
ALTER TABLE public.account_presence ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Main admin reads activity" ON public.account_presence FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'main_admin')));
CREATE FUNCTION public.record_account_heartbeat() RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor uuid := auth.uid(); assigned uuid; seen timestamptz := clock_timestamp();
BEGIN
 IF actor IS NULL OR NOT public.has_role(actor, 'branch') OR public.has_role(actor, 'admin') THEN RAISE EXCEPTION 'Shop account required'; END IF;
 SELECT branch_id INTO assigned FROM public.profiles WHERE user_id=actor;
 IF assigned IS NULL THEN RAISE EXCEPTION 'Assigned shop required'; END IF;
 INSERT INTO public.account_presence(user_id,branch_id,last_seen_at) VALUES(actor,assigned,seen)
 ON CONFLICT(user_id) DO UPDATE SET branch_id=excluded.branch_id,last_seen_at=excluded.last_seen_at;
 RETURN seen;
END; $$;
REVOKE ALL ON FUNCTION public.record_account_heartbeat() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.record_account_heartbeat() TO authenticated;
ALTER PUBLICATION supabase_realtime ADD TABLE public.account_presence;