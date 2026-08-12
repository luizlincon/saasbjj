-- Add audit and origin columns to charges (these are DDL but maybe work without ALTER TYPE)
ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS origin text DEFAULT 'public';
ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id);
ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS notes text;

-- Add index for audit
CREATE INDEX IF NOT EXISTS idx_charges_created_by ON public.charges(created_by);

-- Comment for documentation
COMMENT ON COLUMN public.charges.origin IS 'Origem da cobrança: public (wizard) ou admin (painel)';
COMMENT ON COLUMN public.charges.created_by IS 'Administrador que registrou a cobrança/pagamento manual';
