-- Cancelamento de matrícula pedido pelo aluno (administração): guarda quando, por quem, o motivo e o que foi cancelado.
-- Serve para o histórico da ficha do aluno e para entender por que os alunos saem.

CREATE TABLE public.matricula_cancelamentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  cancelado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelado_por UUID,
  motivo TEXT CHECK (motivo IS NULL OR char_length(motivo) <= 300),
  vencidas TEXT NOT NULL DEFAULT 'manter' CHECK (vencidas IN ('liquidar', 'manter')),
  cobrancas_canceladas INTEGER NOT NULL DEFAULT 0 CHECK (cobrancas_canceladas >= 0),
  valor_cancelado NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (valor_cancelado >= 0)
);
CREATE INDEX matricula_cancelamentos_student_idx ON public.matricula_cancelamentos (student_id, cancelado_em DESC);

ALTER TABLE public.matricula_cancelamentos ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.matricula_cancelamentos TO authenticated;
GRANT ALL ON public.matricula_cancelamentos TO service_role;
CREATE POLICY "matricula_cancelamentos_admin" ON public.matricula_cancelamentos
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
