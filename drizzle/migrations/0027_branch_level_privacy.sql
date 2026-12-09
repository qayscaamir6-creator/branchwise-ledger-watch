DROP POLICY IF EXISTS "Admin and assigned branch users read all entries" ON public.accounting_entries;
CREATE POLICY "Admin reads all entries; branch reads its own" ON public.accounting_entries
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR public.is_branch_member((SELECT auth.uid()), branch_id));

DROP POLICY IF EXISTS "Admin and assigned branch users read all closings" ON public.daily_closings;
CREATE POLICY "Admin reads all closings; branch reads its own" ON public.daily_closings
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR public.is_branch_member((SELECT auth.uid()), branch_id));

DROP POLICY IF EXISTS "Admin and assigned branch users read all branches" ON public.branches;
CREATE POLICY "Admin reads all branches; branch reads its own" ON public.branches
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR public.is_branch_member((SELECT auth.uid()), id));

DROP POLICY IF EXISTS "Admin and assigned branch users read daily reports" ON public.daily_reports;
CREATE POLICY "Only admins read daily reports" ON public.daily_reports
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- Names only (no targets or balances), so the shared chat room can label its senders.
CREATE OR REPLACE FUNCTION public.branch_directory()
RETURNS TABLE(id uuid, branch_number integer, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
  SELECT b.id, b.branch_number, b.name FROM public.branches b
  WHERE public.has_role(auth.uid(), 'admin'::public.app_role) OR public.is_assigned_branch_user(auth.uid())
  ORDER BY b.branch_number;
$$;
REVOKE ALL ON FUNCTION public.branch_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.branch_directory() TO authenticated;