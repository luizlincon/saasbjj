-- Checkmat Quest, Fase 6: baús de recompensas e coleção de itens cosméticos. Só ACRESCENTA (tabelas, funções e catálogo inicial);
-- não altera presença, GÁS, graduação, cobrança nem matrícula. Aplicar ANTES do deploy desta versão (depende de creditar_gas, da Fase 2).
-- Sem esta migration a tela do Quest continua funcionando e a seção Recompensas mostra "em breve".
--
-- Regras de ouro:
--  * Baús são liberados por MARCOS de GÁS acumulado e NÃO gastam GÁS (o saldo só sobe, então o nível nunca cai).
--  * Abrir é ATÔMICO (`abrir_bau`): confere o baú, grava o item na coleção e marca o baú como aberto na MESMA transação. Se algo falhar,
--    nada é consumido; se a resposta se perder, o item já está na coleção e a tela o mostra como "novo" (`revelado_em` nulo).
--  * Um baú abre uma única vez e o aluno nunca recebe o mesmo item duas vezes.
--  * Itens são cosméticos: nada aqui toca em faixa, grau ou graduação.

CREATE TABLE IF NOT EXISTS public.quest_bau_categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL CHECK (char_length(nome) BETWEEN 2 AND 60),
  raridade text NOT NULL DEFAULT 'bronze' CHECK (raridade IN ('bronze', 'prata', 'ouro', 'especial')),
  -- GÁS entre um baú e o próximo; NULL = categoria só concedida pela equipe.
  intervalo_gas integer CHECK (intervalo_gas IS NULL OR intervalo_gas >= 10),
  max_guardados integer NOT NULL DEFAULT 5 CHECK (max_guardados BETWEEN 1 AND 50),
  gas_consolo integer NOT NULL DEFAULT 10 CHECK (gas_consolo BETWEEN 0 AND 1000),
  ativa boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.quest_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL CHECK (char_length(nome) BETWEEN 2 AND 60),
  slot text NOT NULL CHECK (slot IN ('chapeu', 'oculos', 'broche', 'patch', 'acessorio', 'kimono', 'comemorativo')),
  raridade text NOT NULL DEFAULT 'bronze' CHECK (raridade IN ('bronze', 'prata', 'ouro', 'especial')),
  icone text NOT NULL DEFAULT 'star' CHECK (icone IN ('crown', 'glasses', 'sparkles', 'shirt', 'badge', 'star', 'shield', 'flame', 'award', 'medal', 'trophy', 'gem', 'target', 'swords')),
  -- Arte própria opcional (PNG transparente na Fase 7): só https ou caminho do próprio site.
  imagem text CHECK (imagem IS NULL OR imagem ~ '^(https://[^[:space:]"''<>]+|/[^[:space:]"''<>/][^[:space:]"''<>]*)$'),
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Quais itens cada categoria de baú pode dar e com que peso (peso 0 = fora do baú).
CREATE TABLE IF NOT EXISTS public.quest_bau_itens (
  categoria_id uuid NOT NULL REFERENCES public.quest_bau_categorias(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.quest_itens(id) ON DELETE CASCADE,
  peso integer NOT NULL DEFAULT 1 CHECK (peso BETWEEN 0 AND 1000),
  PRIMARY KEY (categoria_id, item_id)
);

-- Cada baú de cada aluno. 'marco': liberado pelo GÁS (numero = 1, 2, 3... dentro da categoria); 'manual': concedido pela equipe.
CREATE TABLE IF NOT EXISTS public.quest_baus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  -- RESTRICT: o histórico não some se alguém tentar apagar a categoria (desative-a no lugar).
  categoria_id uuid NOT NULL REFERENCES public.quest_bau_categorias(id) ON DELETE RESTRICT,
  numero integer CHECK (numero IS NULL OR numero >= 1),
  origem text NOT NULL DEFAULT 'marco' CHECK (origem IN ('marco', 'manual')),
  concedido_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  liberado_em timestamptz NOT NULL DEFAULT now(),
  aberto_em timestamptz,
  item_id uuid REFERENCES public.quest_itens(id) ON DELETE RESTRICT,
  gas_consolo integer NOT NULL DEFAULT 0,
  revelado_em timestamptz,
  -- Gerar o mesmo marco de novo (tela aberta duas vezes, chamada repetida) nunca duplica: NULLs (manuais) não colidem de propósito.
  UNIQUE (student_id, categoria_id, numero),
  CHECK ((origem = 'marco' AND numero IS NOT NULL) OR origem = 'manual')
);
CREATE INDEX IF NOT EXISTS quest_baus_student_idx ON public.quest_baus (student_id, aberto_em);

-- Coleção do aluno: um item só entra uma vez.
CREATE TABLE IF NOT EXISTS public.quest_itens_aluno (
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.quest_itens(id) ON DELETE RESTRICT,
  bau_id uuid REFERENCES public.quest_baus(id) ON DELETE SET NULL,
  obtido_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, item_id)
);

-- Abertura ATÔMICA. `_item` é o item sorteado pelo servidor; NULL só vale quando o aluno já tem TODOS os itens do baú (bônus de GÁS).
-- Devolve: 'ok' | 'nao_encontrado' | 'ja_aberto' | 'item_invalido' | 'item_repetido' | 'ainda_ha_itens'.
CREATE OR REPLACE FUNCTION public.abrir_bau(_student uuid, _bau uuid, _item uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _b public.quest_baus%ROWTYPE;
  _cat public.quest_bau_categorias%ROWTYPE;
  _linhas integer;
BEGIN
  -- Trava a linha do baú: duas aberturas ao mesmo tempo (clique duplo, duas telas) se enfileiram e só a primeira vence.
  SELECT * INTO _b FROM public.quest_baus WHERE id = _bau AND student_id = _student FOR UPDATE;
  IF NOT FOUND THEN RETURN 'nao_encontrado'; END IF;
  IF _b.aberto_em IS NOT NULL THEN RETURN 'ja_aberto'; END IF;
  SELECT * INTO _cat FROM public.quest_bau_categorias WHERE id = _b.categoria_id;

  IF _item IS NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.quest_bau_itens bi JOIN public.quest_itens i ON i.id = bi.item_id
      WHERE bi.categoria_id = _b.categoria_id AND bi.peso > 0 AND i.ativo
        AND NOT EXISTS (SELECT 1 FROM public.quest_itens_aluno ia WHERE ia.student_id = _student AND ia.item_id = i.id)
    ) THEN
      RETURN 'ainda_ha_itens';
    END IF;
    UPDATE public.quest_baus SET aberto_em = now(), gas_consolo = _cat.gas_consolo WHERE id = _bau;
    IF _cat.gas_consolo > 0 THEN
      PERFORM public.creditar_gas(_student, 'bau', _cat.gas_consolo, 'bau:' || _bau::text, 'Baú aberto: bônus de GÁS', _bau);
    END IF;
    RETURN 'ok';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.quest_bau_itens bi JOIN public.quest_itens i ON i.id = bi.item_id
    WHERE bi.categoria_id = _b.categoria_id AND bi.item_id = _item AND bi.peso > 0 AND i.ativo
  ) THEN
    RETURN 'item_invalido';
  END IF;

  INSERT INTO public.quest_itens_aluno (student_id, item_id, bau_id) VALUES (_student, _item, _bau) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS _linhas = ROW_COUNT;
  IF _linhas = 0 THEN RETURN 'item_repetido'; END IF;
  UPDATE public.quest_baus SET aberto_em = now(), item_id = _item WHERE id = _bau;
  RETURN 'ok';
END $$;

-- Marca que o aluno viu a revelação. Só visual: o item já está na coleção desde a abertura.
CREATE OR REPLACE FUNCTION public.revelar_bau(_student uuid, _bau uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _linhas integer;
BEGIN
  UPDATE public.quest_baus SET revelado_em = now()
  WHERE id = _bau AND student_id = _student AND aberto_em IS NOT NULL AND revelado_em IS NULL;
  GET DIAGNOSTICS _linhas = ROW_COUNT;
  RETURN _linhas = 1;
END $$;

-- Catálogo inicial (a administração ajusta tudo na tela do Quest). Não sobrescreve o que já existe.
INSERT INTO public.quest_bau_categorias (codigo, nome, raridade, intervalo_gas, max_guardados, gas_consolo, ordem) VALUES
  ('bronze', 'Baú de Bronze', 'bronze', 100, 5, 10, 10),
  ('prata', 'Baú de Prata', 'prata', 500, 5, 10, 20),
  ('ouro', 'Baú de Ouro', 'ouro', 1500, 5, 10, 30),
  ('especial', 'Baú Especial', 'especial', NULL, 5, 10, 40)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO public.quest_itens (codigo, nome, slot, raridade, icone, ordem) VALUES
  ('bone-progressive', 'Boné da academia', 'chapeu', 'bronze', 'crown', 10),
  ('oculos-retro', 'Óculos Retrô', 'oculos', 'bronze', 'glasses', 20),
  ('broche-do-gorila', 'Broche do Gorila', 'broche', 'bronze', 'badge', 30),
  ('patch-iniciante', 'Patch Iniciante', 'patch', 'bronze', 'shield', 40),
  ('faixa-de-cabeca', 'Faixa de Cabeça', 'acessorio', 'bronze', 'sparkles', 50),
  ('pulseira-de-treino', 'Pulseira de Treino', 'acessorio', 'bronze', 'flame', 60),
  ('bandana-preta', 'Bandana Preta', 'chapeu', 'bronze', 'crown', 70),
  ('chapeu-de-explorador', 'Chapéu de Explorador', 'chapeu', 'prata', 'crown', 110),
  ('oculos-de-campeao', 'Óculos de Campeão', 'oculos', 'prata', 'glasses', 120),
  ('broche-da-constancia', 'Broche da Constância', 'broche', 'prata', 'badge', 130),
  ('patch-guerreiro', 'Patch Guerreiro', 'patch', 'prata', 'swords', 140),
  ('colar-do-tatame', 'Colar do Tatame', 'acessorio', 'prata', 'medal', 150),
  ('detalhe-laranja-no-kimono', 'Detalhe Laranja no Kimono', 'kimono', 'prata', 'shirt', 160),
  ('capuz-do-mestre', 'Capuz do Mestre', 'chapeu', 'prata', 'crown', 170),
  ('coroa-de-ouro', 'Coroa de Ouro', 'chapeu', 'ouro', 'crown', 210),
  ('oculos-dourados', 'Óculos Dourados', 'oculos', 'ouro', 'glasses', 220),
  ('broche-diamante', 'Broche Diamante', 'broche', 'ouro', 'gem', 230),
  ('patch-lendario', 'Patch Lendário', 'patch', 'ouro', 'star', 240),
  ('capa-do-campeao', 'Capa do Campeão', 'acessorio', 'ouro', 'trophy', 250),
  ('bordado-dourado-no-kimono', 'Bordado Dourado no Kimono', 'kimono', 'ouro', 'shirt', 260),
  ('trofeu-de-evento', 'Troféu de Evento', 'comemorativo', 'especial', 'trophy', 310),
  ('medalha-comemorativa', 'Medalha Comemorativa', 'comemorativo', 'especial', 'award', 320),
  ('chapeu-de-festa', 'Chapéu de Festa', 'chapeu', 'especial', 'sparkles', 330),
  ('patch-aniversario', 'Patch Aniversário', 'patch', 'especial', 'badge', 340)
ON CONFLICT (codigo) DO NOTHING;

-- Quem sai de cada baú (pesos aproximados): Bronze 80% bronze / 20% prata; Prata ~68% prata, 18% ouro, 14% bronze; Ouro ~59% ouro / 41% prata.
INSERT INTO public.quest_bau_itens (categoria_id, item_id, peso)
SELECT c.id, i.id, w.peso
FROM (VALUES
  ('bronze', 'bronze', 8), ('bronze', 'prata', 2),
  ('prata', 'prata', 10), ('prata', 'bronze', 2), ('prata', 'ouro', 3),
  ('ouro', 'ouro', 10), ('ouro', 'prata', 6),
  ('especial', 'especial', 10)
) AS w(cat, rar, peso)
JOIN public.quest_bau_categorias c ON c.codigo = w.cat
JOIN public.quest_itens i ON i.raridade = w.rar
ON CONFLICT DO NOTHING;

-- Acesso: o aplicativo lê, libera e abre pelo servidor (service role). A administração gerencia o catálogo e consulta o histórico pela
-- regra de linha (RLS); ninguém abre baú nem mexe na coleção direto pelo navegador.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quest_bau_categorias', 'quest_itens', 'quest_bau_itens', 'quest_baus', 'quest_itens_aluno'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['quest_bau_categorias', 'quest_itens', 'quest_bau_itens'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_admin" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "%s_admin" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['quest_baus', 'quest_itens_aluno'] LOOP
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s_admin_le" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "%s_admin_le" ON public.%I FOR SELECT TO authenticated USING (public.is_admin())', t, t);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.abrir_bau(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revelar_bau(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.abrir_bau(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.revelar_bau(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
