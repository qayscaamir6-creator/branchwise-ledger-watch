REVOKE UPDATE ON public.accounting_entries FROM authenticated;
GRANT UPDATE (entry_date, income, expense, notes) ON public.accounting_entries TO authenticated;