ALTER TABLE public.app_settings
  ADD COLUMN welcome_message text NOT NULL DEFAULT ''
  CONSTRAINT app_settings_welcome_message_length CHECK (char_length(welcome_message) <= 500);

CREATE OR REPLACE FUNCTION public.guard_central_withdrawal_setting()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 IF NEW.central_withdrawal_account_number IS DISTINCT FROM OLD.central_withdrawal_account_number AND NOT (public.has_role(auth.uid(),'admin') AND public.has_role(auth.uid(),'main_admin')) THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara lambarka akoonka dhexe.'; END IF;
 IF NEW.welcome_message IS DISTINCT FROM OLD.welcome_message AND NOT (public.has_role(auth.uid(),'admin') AND public.has_role(auth.uid(),'main_admin')) THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara farriinta soo-dhaweynta.'; END IF;
 RETURN NEW; END; $function$;

CREATE OR REPLACE FUNCTION public.current_welcome_message()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ DECLARE message text; BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.is_assigned_branch_user(auth.uid())) THEN RAISE EXCEPTION 'Fadlan soo gal.'; END IF;
 SELECT welcome_message INTO message FROM public.app_settings WHERE id=1;
 RETURN COALESCE(message, '');
END; $function$;

CREATE OR REPLACE FUNCTION public.set_welcome_message(_message text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ DECLARE message text := btrim(COALESCE(_message, '')); BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') AND public.has_role(auth.uid(),'main_admin')) THEN RAISE EXCEPTION 'Admin Guud oo keliya ayaa beddeli kara farriinta soo-dhaweynta.'; END IF;
 IF char_length(message) > 500 THEN RAISE EXCEPTION 'Farriintu waa inaysan ka badnaan 500 xaraf.'; END IF;
 UPDATE public.app_settings SET welcome_message=message, updated_at=now() WHERE id=1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Dejinta lama helin.'; END IF;
 PERFORM public.log_admin_action(auth.uid(), 'Farriinta soo-dhaweynta la beddelay', left(message, 200));
 RETURN message;
END; $function$;

REVOKE EXECUTE ON FUNCTION public.current_welcome_message() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.set_welcome_message(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.current_welcome_message() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_welcome_message(text) TO authenticated, service_role;