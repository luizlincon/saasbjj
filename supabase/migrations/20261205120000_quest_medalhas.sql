-- Checkmat Quest, Fase 5: medalhas e conquistas. Só ACRESCENTA (tabelas novas e catálogo inicial); não altera presença, GÁS, graduação, cobrança nem matrícula.
-- Aplicar ANTES do deploy desta versão. Sem esta migration a tela do Quest continua funcionando e a seção Conquistas mostra "em breve".
--
-- Medalha é reconhecimento: `gas_recompensa` vem 0 (a recompensa de verdade são os baús da Fase 6) e a equipe pode ajustar por medalha.
-- Idempotência: UNIQUE (student_id, medalha_id), então conceder de novo (tela aberta duas vezes, clique duplo) nunca duplica.

CREATE TABLE IF NOT EXISTS public.quest_medalhas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL CHECK (char_length(nome) BETWEEN 2 AND 60),
  descricao text NOT NULL CHECK (char_length(descricao) BETWEEN 2 AND 200),
  icone text NOT NULL DEFAULT 'medal' CHECK (icone IN ('medal', 'trophy', 'shield', 'flame', 'target', 'star', 'award', 'swords', 'calendar-check', 'crown')),
  -- Arte própria opcional: só https ou caminho do próprio site. Sem ela o emblema padrão é desenhado pelo aplicativo.
  imagem text CHECK (imagem IS NULL OR imagem ~ '^(https://[^[:space:]"''<>]+|/[^[:space:]"''<>/][^[:space:]"''<>]*)$'),
  raridade text NOT NULL DEFAULT 'bronze' CHECK (raridade IN ('bronze', 'prata', 'ouro', 'especial')),
  criterio_tipo text NOT NULL CHECK (criterio_tipo IN ('presencas_total', 'sequencia_semanas', 'desafios_aprovados', 'presencas_no_mes', 'graduacoes', 'manual')),
  criterio_valor integer NOT NULL DEFAULT 1 CHECK (criterio_valor >= 1),
  perfil text NOT NULL DEFAULT 'todos' CHECK (perfil IN ('todos', 'kids', 'adulto')),
  gas_recompensa integer NOT NULL DEFAULT 0 CHECK (gas_recompensa BETWEEN 0 AND 1000),
  ativa boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.quest_conquistas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  -- RESTRICT: o histórico de conquistas não some se alguém tentar apagar a medalha (desative-a no lugar).
  medalha_id uuid NOT NULL REFERENCES public.quest_medalhas(id) ON DELETE RESTRICT,
  origem text NOT NULL DEFAULT 'automatica' CHECK (origem IN ('automatica', 'manual')),
  concedida_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  conquistada_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, medalha_id)
);
CREATE INDEX IF NOT EXISTS quest_conquistas_student_idx ON public.quest_conquistas (student_id, conquistada_em DESC);
CREATE INDEX IF NOT EXISTS quest_conquistas_medalha_idx ON public.quest_conquistas (medalha_id);

-- Catálogo inicial (a administração ajusta nomes, números, raridade e GÁS na tela do Quest). Não sobrescreve o que já existe.
INSERT INTO public.quest_medalhas (codigo, nome, descricao, icone, raridade, criterio_tipo, criterio_valor, perfil, ordem) VALUES
  ('primeira-conquista', 'Primeira Conquista', 'Você deu o primeiro passo no tatame: a sua primeira presença está registrada.', 'star', 'bronze', 'presencas_total', 1, 'todos', 10),
  ('guerreiro-da-presenca', 'Guerreiro da Presença', 'Quem aparece, evolui. Você chegou a 25 presenças.', 'swords', 'bronze', 'presencas_total', 25, 'todos', 20),
  ('guardiao-do-tatame', 'Guardião do Tatame', 'Cem presenças: o tatame já é a sua segunda casa.', 'shield', 'ouro', 'presencas_total', 100, 'todos', 30),
  ('mestre-da-constancia', 'Mestre da Constância', 'Oito semanas seguidas treinando, sem faltar a semana inteira.', 'flame', 'prata', 'sequencia_semanas', 8, 'todos', 40),
  ('disciplina-de-ouro', 'Disciplina de Ouro', 'Doze presenças em um mesmo mês: disciplina de campeão.', 'calendar-check', 'ouro', 'presencas_no_mes', 12, 'todos', 50),
  ('conquistador-de-desafios', 'Conquistador de Desafios', 'Dez desafios da Progressive cumpridos e aprovados pelo responsável.', 'target', 'prata', 'desafios_aprovados', 10, 'kids', 60),
  ('evolucao-progressiva', 'Evolução Progressiva', 'Um grau ou uma faixa confirmado pelo professor: a sua evolução é de verdade.', 'award', 'prata', 'graduacoes', 1, 'todos', 70),
  ('presenca-em-evento', 'Presença em Evento', 'Você participou de um evento da Progressive.', 'trophy', 'especial', 'manual', 1, 'todos', 80)
ON CONFLICT (codigo) DO NOTHING;

-- Acesso: o aplicativo lê e concede pelo servidor (service role). A administração gerencia o catálogo e consulta as conquistas pela
-- regra de linha (RLS); ninguém concede medalha direto pelo navegador, para a regra e o GÁS passarem sempre pelo servidor.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quest_medalhas', 'quest_conquistas'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
  GRANT SELECT, INSERT, UPDATE ON public.quest_medalhas TO authenticated;
  DROP POLICY IF EXISTS "quest_medalhas_admin" ON public.quest_medalhas;
  CREATE POLICY "quest_medalhas_admin" ON public.quest_medalhas FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
  GRANT SELECT ON public.quest_conquistas TO authenticated;
  DROP POLICY IF EXISTS "quest_conquistas_admin_le" ON public.quest_conquistas;
  CREATE POLICY "quest_conquistas_admin_le" ON public.quest_conquistas FOR SELECT TO authenticated USING (public.is_admin());
END $$;

NOTIFY pgrst, 'reload schema';
