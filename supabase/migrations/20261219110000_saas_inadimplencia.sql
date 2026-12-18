-- SaaS FASE 5b: desde quando a academia está inadimplente (carência até virar somente leitura). Idempotente.
ALTER TABLE public.academias ADD COLUMN IF NOT EXISTS inadimplente_desde TIMESTAMPTZ;
