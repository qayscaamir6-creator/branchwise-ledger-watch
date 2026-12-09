CREATE OR REPLACE FUNCTION public.claim_pending_push_messages()
 RETURNS SETOF internal_messages
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH claimed AS (
    INSERT INTO public.push_dispatches (message_id)
    SELECT m.id
    FROM public.internal_messages m
    WHERE m.created_at > now() - interval '10 minutes'
      AND m.kind IN ('message', 'balance_low', 'transaction')
    ON CONFLICT (message_id) DO NOTHING
    RETURNING message_id
  )
  SELECT m.* FROM public.internal_messages m JOIN claimed c ON c.message_id = m.id;
$function$;