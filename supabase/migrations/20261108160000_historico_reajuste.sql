-- Histórico de reajustes de preço dos planos (quem, quando, de quanto para quanto, quantos alunos).
CREATE TABLE IF NOT EXISTS public.plan_price_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  cycle public.billing_cycle NOT NULL,
  valor_antigo numeric(10,2) NOT NULL,
  valor_novo numeric(10,2) NOT NULL,
  alunos_afetados integer NOT NULL DEFAULT 0,
  aplicou_aos_alunos boolean NOT NULL DEFAULT false,
  changed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.plan_price_changes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "plan_price_changes_admin" ON public.plan_price_changes;
CREATE POLICY "plan_price_changes_admin" ON public.plan_price_changes FOR SELECT TO authenticated USING (public.is_admin());
GRANT SELECT ON public.plan_price_changes TO authenticated;
GRANT ALL ON public.plan_price_changes TO service_role;
