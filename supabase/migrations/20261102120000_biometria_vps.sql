-- Biometria na VPS: o reconhecimento passa a rodar no servico facial-vps (ArcFace).
-- Os vetores do face-api.js sao incompativeis com o ArcFace e todos os alunos serao recadastrados,
-- entao os descritores antigos sao descartados e os perfis antigos ficam inativos.
-- `facial_profiles` passa a ser apenas o VINCULO do aluno com a biometria que vive na VPS
-- (status, consentimento, quantas fotos). Vetores e recortes NAO ficam neste banco.

UPDATE public.facial_profiles
SET descriptor = NULL,
    active = false,
    status = 'pendente_recadastro';

ALTER TABLE public.facial_profiles
  ADD COLUMN IF NOT EXISTS rostos INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS engine TEXT NOT NULL DEFAULT 'arcface-vps';

-- Novas colunas entram no fim da view (exigencia do CREATE OR REPLACE VIEW).
CREATE OR REPLACE VIEW public.student_facial_status AS
SELECT
    id,
    student_id,
    active,
    status,
    consent_given,
    consent_at,
    quality_score,
    algorithm_version,
    photo_url,
    created_at,
    updated_at,
    rostos,
    engine
FROM public.facial_profiles;

GRANT SELECT ON public.student_facial_status TO authenticated;
