-- Checkmat Quest, Fase 7: personalização do Gorila. Só ACRESCENTA (coluna opcional, tabela e funções novas); não altera presença, GÁS,
-- graduação, cobrança nem a coleção. Aplicar DEPOIS da migration dos baús (20261205130000). Sem esta migration o Gorila aparece com a
-- faixa real e sem acessórios, e o botão Personalizar fica escondido.
--
-- Regras de ouro:
--  * Só se equipa o que o aluno TEM: chave estrangeira composta com `quest_itens_aluno` (e a função confere de novo).
--  * UMA peça por tipo (chave primária aluno+tipo): equipar outra do mesmo tipo troca a anterior.
--  * Acessórios são cosméticos: nada aqui toca em faixa, grau ou graduação. A faixa real do Gorila vem de `students` e é desenhada pelo
--    aplicativo sempre por cima de qualquer item.

-- Imagem de camada: PNG transparente 441×720 (mesmo quadro do Frenzy) que substitui o desenho vetorial do item. Só https ou caminho do site.
ALTER TABLE public.quest_itens
  ADD COLUMN IF NOT EXISTS camada_imagem text
  CHECK (camada_imagem IS NULL OR camada_imagem ~ '^(https://[^[:space:]"''<>]+|/[^[:space:]"''<>/][^[:space:]"''<>]*)$');

CREATE TABLE IF NOT EXISTS public.quest_itens_equipados (
  student_id uuid NOT NULL,
  slot text NOT NULL CHECK (slot IN ('chapeu', 'oculos', 'broche', 'patch', 'acessorio', 'kimono', 'comemorativo')),
  item_id uuid NOT NULL,
  equipado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, slot),
  -- Só equipa o que está na coleção; se o item sair da coleção, sai também do Gorila.
  FOREIGN KEY (student_id, item_id) REFERENCES public.quest_itens_aluno (student_id, item_id) ON DELETE CASCADE
);

-- Equipa UM item (o tipo vem do próprio item, nunca do navegador). Devolve 'ok' | 'item_invalido' | 'nao_possui'.
CREATE OR REPLACE FUNCTION public.equipar_item(_student uuid, _item uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _slot text;
BEGIN
  SELECT i.slot INTO _slot FROM public.quest_itens i WHERE i.id = _item;
  IF NOT FOUND THEN RETURN 'item_invalido'; END IF;
  -- Duas trocas ao mesmo tempo (duas telas) se enfileiram: vale a última, sem erro de chave duplicada.
  PERFORM pg_advisory_xact_lock(hashtextextended('equipar:' || _student::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.quest_itens_aluno ia WHERE ia.student_id = _student AND ia.item_id = _item) THEN
    RETURN 'nao_possui';
  END IF;
  INSERT INTO public.quest_itens_equipados (student_id, slot, item_id) VALUES (_student, _slot, _item)
  ON CONFLICT (student_id, slot) DO UPDATE SET item_id = EXCLUDED.item_id, equipado_em = now();
  RETURN 'ok';
END $$;

-- Tira a peça de um tipo. Devolve true se havia algo equipado (repetir é inofensivo).
CREATE OR REPLACE FUNCTION public.desequipar_slot(_student uuid, _slot text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _linhas integer;
BEGIN
  DELETE FROM public.quest_itens_equipados WHERE student_id = _student AND slot = _slot;
  GET DIAGNOSTICS _linhas = ROW_COUNT;
  RETURN _linhas > 0;
END $$;

-- Acesso: o aplicativo lê e grava pelo servidor (service role); a administração só consulta pela regra de linha (RLS).
ALTER TABLE public.quest_itens_equipados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_itens_equipados FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.quest_itens_equipados TO service_role;
GRANT SELECT ON public.quest_itens_equipados TO authenticated;
DROP POLICY IF EXISTS "quest_itens_equipados_admin_le" ON public.quest_itens_equipados;
CREATE POLICY "quest_itens_equipados_admin_le" ON public.quest_itens_equipados FOR SELECT TO authenticated USING (public.is_admin());

REVOKE ALL ON FUNCTION public.equipar_item(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.desequipar_slot(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.equipar_item(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.desequipar_slot(uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
