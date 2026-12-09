CREATE OR REPLACE FUNCTION public.latest_daily_closings() RETURNS SETOF public.daily_closings
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
  SELECT DISTINCT ON (c.branch_id) c.* FROM public.daily_closings c
  ORDER BY c.branch_id, c.closing_date DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.latest_daily_closings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.latest_daily_closings() TO authenticated, service_role;