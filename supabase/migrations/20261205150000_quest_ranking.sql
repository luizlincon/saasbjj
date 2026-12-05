-- Checkmat Quest, Fase 8: ranking Kids (com autorização do responsável) e meta individual de treinos. Só ACRESCENTA (colunas com padrão
-- desligado e uma tabela nova); não altera presença, GÁS, graduação, cobrança nem matrícula. Aplicar ANTES do deploy desta versão.
-- Sem esta migration o ranking dos adultos continua igual e as crianças ficam fora do ranking (sem autorização gravada, ninguém entra).
--
-- Regras de ouro:
--  * Criança só aparece no ranking Kids se o RESPONSÁVEL autorizar. A autorização fica em colunas PRÓPRIAS (não em `ranking_visivel`, que
--    pode ter ficado ligado para algum menor), com quem autorizou e quando. Padrão: desligado.
--  * Só o servidor (ou a administração) grava a autorização: a regra `students_self_update` deixa o aluno editar a própria linha pelo
--    navegador, então um gatilho barra qualquer outra pessoa de mexer nessas colunas (senão uma criança com login se autorizaria sozinha).
--  * A meta individual é só para acompanhar: não dá ponto e não entra em nenhuma conta do ranking.

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS ranking_responsavel_ok boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ranking_responsavel_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ranking_responsavel_em timestamptz;
COMMENT ON COLUMN public.students.ranking_responsavel_ok IS 'O responsável autorizou o menor a aparecer no ranking Kids (nome abreviado, sem foto). Só o servidor ou a administração gravam.';

CREATE OR REPLACE FUNCTION public.proteger_autorizacao_ranking() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Servidor (service role), manutenção do banco e administração podem; o resto, não.
  IF current_user IN ('service_role', 'postgres', 'supabase_admin') OR COALESCE(public.is_admin(), false) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ranking_responsavel_ok OR NEW.ranking_responsavel_por IS NOT NULL OR NEW.ranking_responsavel_em IS NOT NULL THEN
      RAISE EXCEPTION 'A autorização do ranking Kids só pode ser dada pelo responsável, pelo aplicativo.' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.ranking_responsavel_ok IS DISTINCT FROM OLD.ranking_responsavel_ok
     OR NEW.ranking_responsavel_por IS DISTINCT FROM OLD.ranking_responsavel_por
     OR NEW.ranking_responsavel_em IS DISTINCT FROM OLD.ranking_responsavel_em THEN
    RAISE EXCEPTION 'A autorização do ranking Kids só pode ser dada pelo responsável, pelo aplicativo.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS students_proteger_ranking ON public.students;
CREATE TRIGGER students_proteger_ranking
  BEFORE INSERT OR UPDATE OF ranking_responsavel_ok, ranking_responsavel_por, ranking_responsavel_em ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.proteger_autorizacao_ranking();

-- Meta individual de treinos por mês (escolhida pelo aluno ou pelo responsável). Só acompanhamento: não dá ponto.
CREATE TABLE IF NOT EXISTS public.quest_metas (
  student_id uuid PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
  treinos_por_mes integer NOT NULL CHECK (treinos_por_mes BETWEEN 1 AND 31),
  atualizado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Acesso: o aplicativo lê e grava pelo servidor (service role); a administração só consulta pela regra de linha (RLS).
ALTER TABLE public.quest_metas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_metas FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.quest_metas TO service_role;
GRANT SELECT ON public.quest_metas TO authenticated;
DROP POLICY IF EXISTS "quest_metas_admin_le" ON public.quest_metas;
CREATE POLICY "quest_metas_admin_le" ON public.quest_metas FOR SELECT TO authenticated USING (public.is_admin());

NOTIFY pgrst, 'reload schema';
