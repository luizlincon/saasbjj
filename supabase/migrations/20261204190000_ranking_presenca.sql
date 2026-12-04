-- Ranking de presença (adultos): o aluno escolhe aparecer. Sem autorização, nada dele (nome, foto, pontos) é mostrado a outros alunos.
-- Aplicar ANTES do deploy desta versão (a tela de ranking lê esta coluna).
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS ranking_visivel boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.students.ranking_visivel IS 'Aluno autorizou aparecer no ranking de presença (nome abreviado, foto e pontos).';
NOTIFY pgrst, 'reload schema';
