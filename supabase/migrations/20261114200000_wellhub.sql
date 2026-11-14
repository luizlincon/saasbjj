-- Wellhub (ex-Gympass): agendamentos feitos por usuários do Wellhub nas aulas da academia, avisados aos professores.
-- O Wellhub chama o portal (webhook assinado); o portal guarda o evento, liga à turma e avisa os professores.

-- 1) Quais turmas estão publicadas no Wellhub (ligação turma do sistema <-> aula/horário do Wellhub)
CREATE TABLE public.wellhub_turmas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE UNIQUE,
  wellhub_class_id TEXT CHECK (wellhub_class_id IS NULL OR char_length(wellhub_class_id) <= 80),
  vagas INTEGER NOT NULL DEFAULT 5 CHECK (vagas BETWEEN 0 AND 200),
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX wellhub_turmas_wellhub_class_uidx ON public.wellhub_turmas (wellhub_class_id) WHERE wellhub_class_id IS NOT NULL;
CREATE TRIGGER wellhub_turmas_updated_at BEFORE UPDATE ON public.wellhub_turmas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Eventos recebidos (um por agendamento/cancelamento/check-in; `evento_id` é a idempotência: o Wellhub reenvia se demorar)
CREATE TABLE public.wellhub_agendamentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id TEXT NOT NULL UNIQUE CHECK (char_length(evento_id) <= 200),
  tipo TEXT NOT NULL CHECK (char_length(tipo) <= 60),
  booking_number TEXT,
  wellhub_user TEXT,
  usuario_nome TEXT,
  wellhub_class_id TEXT,
  wellhub_slot_id TEXT,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  inicio TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'recebido' CHECK (status IN ('recebido', 'cancelado', 'compareceu', 'outro')),
  payload JSONB NOT NULL,
  avisado_em TIMESTAMPTZ,
  recebido_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX wellhub_agendamentos_inicio_idx ON public.wellhub_agendamentos (inicio DESC NULLS LAST);
CREATE INDEX wellhub_agendamentos_booking_idx ON public.wellhub_agendamentos (booking_number) WHERE booking_number IS NOT NULL;

-- 3) Só a administração mexe (o portal escreve pelo cliente de serviço; o visitante nunca fala com o banco)
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['wellhub_turmas', 'wellhub_agendamentos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('CREATE POLICY "%s_admin" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t, t);
  END LOOP;
END $$;

-- 4) Aviso ao professor na fila de avisos
ALTER TABLE public.notificacoes DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;
ALTER TABLE public.notificacoes ADD CONSTRAINT notificacoes_tipo_check CHECK (tipo IN (
  'lembrete_vespera', 'vencimento', 'atraso', 'aviso_professor_atraso', 'matricula_confirmada', 'cobranca_avulsa', 'graduacao', 'ausencia',
  'experimental_agendada', 'experimental_professor', 'experimental_lembrete', 'experimental_lembrete_professor', 'experimental_pos',
  'wellhub_professor'
));

INSERT INTO public.whatsapp_templates (key, name, body) VALUES
  ('wellhub_professor', 'Wellhub: aviso ao professor',
   'Wellhub: aula experimental agendada. {{aluno}} vem na turma {{turma}}, {{data}} às {{hora}}.')
ON CONFLICT (key) DO NOTHING;

NOTIFY pgrst, 'reload schema';
