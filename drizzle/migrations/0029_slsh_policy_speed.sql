ALTER POLICY "Admins read SLSH batches" ON public.slsh_withdrawal_batches
  USING ((select public.has_role((select auth.uid()), 'admin')));
ALTER POLICY "Admins read SLSH entries" ON public.slsh_ledger_entries
  USING ((select public.has_role((select auth.uid()), 'admin')));