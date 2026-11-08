-- Regra de desistência por grupo (vai também no regulamento): prazo sem custo e % retido do que já foi pago.
ALTER TABLE public.consortium_groups
  ADD COLUMN IF NOT EXISTS cancel_free_days integer NOT NULL DEFAULT 7 CHECK (cancel_free_days BETWEEN 0 AND 90),
  ADD COLUMN IF NOT EXISTS cancel_retention_pct numeric(5,2) NOT NULL DEFAULT 30 CHECK (cancel_retention_pct BETWEEN 0 AND 100);
