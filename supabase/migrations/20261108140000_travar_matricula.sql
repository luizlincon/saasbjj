-- Histórico de travas de matrícula: quando travou, quando destravou e por quê. Alimenta o CRM de reativação
-- (dias parado = hoje - travada_em enquanto não destravada).
CREATE TABLE IF NOT EXISTS public.matricula_travas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id uuid NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  travada_em timestamptz NOT NULL DEFAULT now(),
  travada_por uuid,
  motivo text,
  -- O que foi feito com as cobranças vencidas na hora de travar: 'liquidar' (canceladas) ou 'manter' (continuam devidas).
  vencidas text NOT NULL DEFAULT 'manter' CHECK (vencidas IN ('liquidar', 'manter')),
  destravada_em timestamptz,
  destravada_por uuid
);

-- No máximo uma trava aberta por matrícula.
CREATE UNIQUE INDEX IF NOT EXISTS matricula_travas_aberta_uidx
  ON public.matricula_travas (enrollment_id) WHERE destravada_em IS NULL;
CREATE INDEX IF NOT EXISTS matricula_travas_student_idx ON public.matricula_travas (student_id, travada_em DESC);

ALTER TABLE public.matricula_travas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin le travas" ON public.matricula_travas;
CREATE POLICY "admin le travas" ON public.matricula_travas FOR SELECT TO authenticated
  USING (public.is_admin());

GRANT SELECT ON public.matricula_travas TO authenticated;

-- Cobranças canceladas só porque a matrícula foi travada: o gerador de mensalidades ignora essas ao decidir o próximo
-- vencimento, para retomar do mês certo quando a matrícula for destravada.
ALTER TABLE public.charges ADD COLUMN IF NOT EXISTS cancelada_por_trava boolean NOT NULL DEFAULT false;
