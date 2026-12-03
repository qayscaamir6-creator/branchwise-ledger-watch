ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS target_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (target_amount >= 0);
