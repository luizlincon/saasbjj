-- Adicionar threshold de reconhecimento facial às configurações
ALTER TABLE public.academy_settings 
ADD COLUMN IF NOT EXISTS facial_match_threshold FLOAT DEFAULT 0.6;

-- Garantir que o valor esteja entre 0 e 1
ALTER TABLE public.academy_settings 
ADD CONSTRAINT facial_match_threshold_range 
CHECK (facial_match_threshold >= 0 AND facial_match_threshold <= 1);

-- Criar tabela de logs de tentativas de reconhecimento (Auditoria Técnica)
CREATE TABLE public.facial_attempts_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    terminal_id TEXT,
    result TEXT NOT NULL, -- 'match', 'no_match', 'uncertain', 'multiple_faces', 'no_face'
    inference_duration_ms INTEGER,
    face_count INTEGER DEFAULT 0,
    similarity_score FLOAT,
    student_id UUID REFERENCES public.students(id),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- RLS para logs de tentativas
ALTER TABLE public.facial_attempts_logs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.facial_attempts_logs TO authenticated;
GRANT ALL ON public.facial_attempts_logs TO service_role;

-- Apenas admins podem ver logs de tentativas
CREATE POLICY "Admins can view facial attempts logs"
ON public.facial_attempts_logs
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'admin_master'));

-- Qualquer staff autenticado (terminal) pode inserir logs
CREATE POLICY "Staff can insert facial attempts logs"
ON public.facial_attempts_logs
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'admin_master') OR public.has_role(auth.uid(), 'teacher'));
