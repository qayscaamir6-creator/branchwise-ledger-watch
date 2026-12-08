CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.push_subscriptions TO service_role;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE INDEX push_subscriptions_user_id_idx ON public.push_subscriptions (user_id);
COMMENT ON TABLE public.push_subscriptions IS 'One row per device that enabled push; read and written only by server code (service role).';

CREATE TABLE public.push_dispatches (
  message_id uuid PRIMARY KEY,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.push_dispatches TO service_role;
ALTER TABLE public.push_dispatches ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.push_dispatches IS 'Marks messages whose push was already sent, so each message is pushed once.';

CREATE OR REPLACE FUNCTION public.claim_pending_push_messages()
RETURNS SETOF public.internal_messages
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH claimed AS (
    INSERT INTO public.push_dispatches (message_id)
    SELECT m.id
    FROM public.internal_messages m
    WHERE m.created_at > now() - interval '10 minutes'
      AND m.kind IN ('message', 'balance_low')
    ON CONFLICT (message_id) DO NOTHING
    RETURNING message_id
  )
  SELECT m.* FROM public.internal_messages m JOIN claimed c ON c.message_id = m.id;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_pending_push_messages() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_push_messages() TO service_role;