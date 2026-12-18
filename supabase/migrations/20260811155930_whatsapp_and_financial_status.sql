-- 1. Assegurar que as tabelas necessárias existam (baseado na auditoria anterior)
-- A tabela whatsapp_templates e whatsapp_logs já foram criadas na migração inicial, 
-- mas vamos garantir as permissões RLS e Grants conforme as regras da Camada 2B.

-- 2. Garantir Grants
GRANT SELECT ON public.whatsapp_templates TO authenticated;
GRANT INSERT, SELECT ON public.whatsapp_logs TO authenticated;
GRANT ALL ON public.whatsapp_templates TO service_role;
GRANT ALL ON public.whatsapp_logs TO service_role;

-- 3. Habilitar RLS
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_logs ENABLE ROW LEVEL SECURITY;

-- 4. Políticas para whatsapp_templates
DROP POLICY IF EXISTS "Admins can manage templates" ON public.whatsapp_templates;
CREATE POLICY "Admins can manage templates" 
ON public.whatsapp_templates 
FOR ALL 
TO authenticated 
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Teachers and students can read active templates" ON public.whatsapp_templates;
CREATE POLICY "Teachers and students can read active templates" 
ON public.whatsapp_templates 
FOR SELECT 
TO authenticated 
USING (active = true);

-- 5. Políticas para whatsapp_logs
DROP POLICY IF EXISTS "Admins can view all logs" ON public.whatsapp_logs;
CREATE POLICY "Admins can view all logs" 
ON public.whatsapp_logs 
FOR SELECT 
TO authenticated 
USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Staff can insert logs" ON public.whatsapp_logs;
CREATE POLICY "Staff can insert logs" 
ON public.whatsapp_logs 
FOR INSERT 
TO authenticated 
WITH CHECK (
  public.has_role(auth.uid(), 'admin') OR 
  public.has_role(auth.uid(), 'teacher')
);

DROP POLICY IF EXISTS "Teachers can view logs for their students" ON public.whatsapp_logs;
CREATE POLICY "Teachers can view logs for their students" 
ON public.whatsapp_logs 
FOR SELECT 
TO authenticated 
USING (
  public.has_role(auth.uid(), 'teacher') AND (
    EXISTS (
      SELECT 1 FROM public.class_enrollments ce
      JOIN public.classes c ON ce.class_id = c.id
      WHERE ce.student_id = public.whatsapp_logs.student_id
      AND c.teacher_id = (SELECT id FROM public.teachers WHERE user_id = auth.uid())
    )
  )
);

-- 6. Reforçar a view student_financial_status para ocultar valores de professores
-- A view já existe, mas vamos garantir que ela retorne o que é necessário para o Dashboard de Inadimplência
-- sem expor valores monetários.

-- 7. Inserir Templates Padrão se não existirem
INSERT INTO public.whatsapp_templates (key, name, body, active)
VALUES 
('cobranca_preventiva', '3 Dias Antes', 'Olá, {{nome}}. Passando para lembrar que sua mensalidade do plano {{plano}} vence em {{data_vencimento}}. Antecipe o pagamento para manter tudo em dia!', true),
('cobranca_vencimento', 'Dia do Vencimento', 'Olá, {{nome}}. Sua mensalidade vence hoje! Regularize pelo link para evitar juros: {{link_regularizacao}}', true),
('cobranca_atraso', 'Inadimplência', 'Olá, {{nome}}. Identificamos que sua mensalidade está em atraso há {{dias_atraso}} dias. Para evitar a incidência de juros e manter seu acesso à academia, recomendamos regularizar o pagamento o quanto antes. Regularize pelo link: {{link_regularizacao}}', true),
('bloqueio_acesso', 'Bloqueio', 'Olá, {{nome}}. Devido ao atraso prolongado, seu acesso aos treinos foi temporariamente suspenso. Por favor, regularize sua situação: {{link_regularizacao}}', true)
ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body;

