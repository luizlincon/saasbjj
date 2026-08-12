-- Add manual payment methods to enum
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'dinheiro';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'debito';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'transferencia';

-- Add audit and origin columns to charges
ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS origin text DEFAULT 'public';
ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id);
ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS notes text;

-- Add index for audit
CREATE INDEX IF NOT EXISTS idx_charges_created_by ON public.charges(created_by);

-- Update RLS policies to ensure admins can set these fields
-- (The existing charges_admin policy already allows ALL for is_admin())

-- Grant permissions (though admins usually have them, better to be explicit)
GRANT UPDATE(origin, created_by, notes) ON public.charges TO authenticated;

-- Comment for documentation
COMMENT ON COLUMN public.charges.origin IS 'Origem da cobrança: public (wizard) ou admin (painel)';
COMMENT ON COLUMN public.charges.created_by IS 'Administrador que registrou a cobrança/pagamento manual';
