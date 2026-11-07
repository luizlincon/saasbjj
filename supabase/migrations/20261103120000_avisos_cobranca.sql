-- Avisos e cobranca multicanal (etapa 1).
-- `notificacoes` e a fila: uma linha por (aviso, destinatario, canal). So o servidor (service role) insere;
-- a administracao le/atualiza (reenvio) e o professor le os avisos de painel dele.
-- A coluna `chave` (UNIQUE) e a chave de idempotencia: impede aviso duplicado mesmo com job rodando 2x,
-- webhook repetido ou retentativa.

CREATE TABLE public.notificacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chave TEXT NOT NULL UNIQUE,
  tipo TEXT NOT NULL CHECK (tipo IN ('lembrete_vespera', 'vencimento', 'atraso', 'aviso_professor_atraso')),
  canal TEXT NOT NULL CHECK (canal IN ('whatsapp', 'email', 'painel')),
  destinatario_tipo TEXT NOT NULL CHECK (destinatario_tipo IN ('aluno', 'responsavel', 'professor', 'admin')),
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  guardian_id UUID REFERENCES public.guardians(id) ON DELETE SET NULL,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  charge_id UUID REFERENCES public.charges(id) ON DELETE SET NULL,
  destino TEXT,
  template_key TEXT NOT NULL,
  variaveis JSONB NOT NULL DEFAULT '{}'::jsonb,
  assunto TEXT,
  texto TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'enviando', 'enviada', 'falhou', 'cancelada', 'expirada', 'sem_destino', 'lida')),
  tentativas INTEGER NOT NULL DEFAULT 0,
  enviar_apos TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em TIMESTAMPTZ NOT NULL,
  erro TEXT,
  id_externo TEXT,
  enviado_em TIMESTAMPTZ,
  lida_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER notificacoes_updated_at
  BEFORE UPDATE ON public.notificacoes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX notificacoes_status_enviar_idx ON public.notificacoes (status, enviar_apos);
CREATE INDEX notificacoes_student_idx ON public.notificacoes (student_id);
CREATE INDEX notificacoes_teacher_painel_idx ON public.notificacoes (teacher_id, canal, status);

GRANT SELECT, UPDATE ON public.notificacoes TO authenticated;
GRANT ALL ON public.notificacoes TO service_role;
ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;

-- Sem politica de INSERT: apenas o servidor (service role, que ignora RLS) cria avisos.
CREATE POLICY "notificacoes_admin_select" ON public.notificacoes FOR SELECT TO authenticated
  USING (public.is_admin());
CREATE POLICY "notificacoes_admin_update" ON public.notificacoes FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "notificacoes_professor_painel" ON public.notificacoes FOR SELECT TO authenticated
  USING (canal = 'painel' AND teacher_id = public.current_teacher_id());

-- O professor nao tem UPDATE direto (RLS nao restringe colunas); marca como lido so por esta funcao.
CREATE OR REPLACE FUNCTION public.marcar_aviso_lido(_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.notificacoes
  SET status = 'lida', lida_em = now()
  WHERE id = _id
    AND canal = 'painel'
    AND (teacher_id = public.current_teacher_id() OR public.is_admin());
$$;
REVOKE ALL ON FUNCTION public.marcar_aviso_lido(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_aviso_lido(uuid) TO authenticated;

-- Modelos de mensagem. DO NOTHING: nao sobrescreve texto que a administracao ja tenha editado.
-- Os de cobranca sempre levam o link; o do professor nunca leva valor.
INSERT INTO public.whatsapp_templates (key, name, body) VALUES
  ('lembrete_vespera', 'Lembrete: vence amanhã',
   'Olá, {{nome}}. A mensalidade de {{aluno}} (plano {{plano}}) vence amanhã, {{data_vencimento}}. Pague pelo link e mantenha tudo em dia: {{link_regularizacao}}'),
  ('vencimento', 'Vence hoje',
   'Olá, {{nome}}. A mensalidade de {{aluno}} (plano {{plano}}) vence hoje, {{data_vencimento}}. Pague pelo link: {{link_regularizacao}}'),
  ('atraso', 'Em atraso',
   'Olá, {{nome}}. A cobrança de {{aluno}} está em atraso há {{dias_atraso}} dia(s). Regularize pelo link para evitar juros e manter tudo em dia: {{link_regularizacao}}'),
  ('aviso_professor_atraso', 'Aviso ao professor: aluno com pendência',
   '{{aluno}} chegou na turma {{turma}} com pendência financeira. Oriente-o a falar com a recepção.')
ON CONFLICT (key) DO NOTHING;
