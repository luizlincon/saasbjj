-- Checkmat Quest, Fase 9: parâmetros centrais, auditoria e ajuste de GÁS. ACRESCENTA tabelas e funções e ATUALIZA as duas funções de gatilho do
-- GÁS da Fase 2 (que passam a ler o valor por presença da configuração, em vez de um 10 fixo); não altera presença, graduação, cobrança nem matrícula.
-- Aplicar DEPOIS das migrations 20261205100000 a 20261205150000 e ANTES do deploy desta versão. Sem ela o jogo usa os padrões de sempre (10 GÁS,
-- ciclo de 4 meses, temporada de 4 meses) e as abas novas do /quest-admin avisam que falta aplicar.
--
-- Regras de ouro:
--  * O GÁS por presença vale só para presenças DEPOIS da mudança: o extrato (`gas_extrato`) é imutável e nunca é reescrito. O estorno de uma
--    presença apagada devolve EXATAMENTE o que ela creditou (e não o valor atual da configuração).
--  * A auditoria só cresce: gatilho impede alterar ou apagar qualquer registro dela (nem a administração, nem o servidor).
--  * Toda mudança de configuração é registrada por gatilho no banco, inclusive as feitas direto do navegador pela administração.
--  * Ajuste manual de GÁS exige motivo, tem limite por ajuste e nunca deixa o saldo negativo.

-- ============================================================ parâmetros
CREATE TABLE IF NOT EXISTS public.quest_parametros (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  gas_por_presenca integer NOT NULL DEFAULT 10 CHECK (gas_por_presenca BETWEEN 1 AND 100),
  meses_por_ciclo integer NOT NULL DEFAULT 4 CHECK (meses_por_ciclo BETWEEN 1 AND 12),
  -- A temporada precisa dividir o ano, senão atravessaria o réveillon.
  temporada_meses integer NOT NULL DEFAULT 4 CHECK (temporada_meses IN (3, 4, 6, 12)),
  ranking_tamanho integer NOT NULL DEFAULT 10 CHECK (ranking_tamanho BETWEEN 5 AND 50),
  ranking_kids_ativo boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.quest_parametros (id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.quest_parametros_autor() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS quest_parametros_autor ON public.quest_parametros;
CREATE TRIGGER quest_parametros_autor BEFORE UPDATE ON public.quest_parametros FOR EACH ROW EXECUTE FUNCTION public.quest_parametros_autor();

-- ============================================================ auditoria (só cresce)
-- Sem chave estrangeira em `ator`: apagar um usuário não pode tentar "limpar" o autor de um registro que não pode ser alterado.
CREATE TABLE IF NOT EXISTS public.quest_auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ocorreu_em timestamptz NOT NULL DEFAULT now(),
  ator uuid,
  acao text NOT NULL CHECK (acao IN ('criou', 'alterou', 'apagou', 'ajuste_gas')),
  entidade text NOT NULL,
  entidade_id text NOT NULL DEFAULT '',
  antes jsonb,
  depois jsonb,
  resumo text NOT NULL
);
CREATE INDEX IF NOT EXISTS quest_auditoria_em_idx ON public.quest_auditoria (ocorreu_em DESC);

CREATE OR REPLACE FUNCTION public.quest_auditoria_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A auditoria do FlowFight Quest só cresce: não pode ser alterada nem apagada.' USING ERRCODE = '42501';
END $$;
DROP TRIGGER IF EXISTS quest_auditoria_imutavel ON public.quest_auditoria;
CREATE TRIGGER quest_auditoria_imutavel BEFORE UPDATE OR DELETE ON public.quest_auditoria FOR EACH ROW EXECUTE FUNCTION public.quest_auditoria_imutavel();
DROP TRIGGER IF EXISTS quest_auditoria_imutavel_truncate ON public.quest_auditoria;
CREATE TRIGGER quest_auditoria_imutavel_truncate BEFORE TRUNCATE ON public.quest_auditoria FOR EACH STATEMENT EXECUTE FUNCTION public.quest_auditoria_imutavel();

-- Registra cada mudança de configuração: quem (login de quem editou), o quê, antes e depois. Mudança que só mexe em `updated_at` não gera registro.
CREATE OR REPLACE FUNCTION public.quest_auditar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _antes jsonb;
  _depois jsonb;
  _j jsonb;
  _id text;
  _nome text;
  _acao text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _depois := to_jsonb(NEW); _j := _depois; _acao := 'criou';
  ELSIF TG_OP = 'UPDATE' THEN
    _antes := to_jsonb(OLD); _depois := to_jsonb(NEW); _j := _depois; _acao := 'alterou';
    IF (_antes - 'updated_at' - 'updated_by') = (_depois - 'updated_at' - 'updated_by') THEN RETURN NEW; END IF;
  ELSE
    _antes := to_jsonb(OLD); _j := _antes; _acao := 'apagou';
  END IF;
  _id := COALESCE(_j->>'id', (_j->>'categoria_id') || ':' || (_j->>'item_id'), '');
  _nome := COALESCE(_j->>'nome', _j->>'titulo', _j->>'codigo');
  INSERT INTO public.quest_auditoria (ator, acao, entidade, entidade_id, antes, depois, resumo)
  VALUES (auth.uid(), _acao, TG_TABLE_NAME, _id, _antes, _depois, format('%s em %s%s', _acao, TG_TABLE_NAME, COALESCE(' (' || _nome || ')', '')));
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.quest_auditar() FROM PUBLIC, anon, authenticated;

-- Liga a auditoria em toda tabela de configuração do Quest que existir (cada fase criou as suas).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quest_parametros', 'quest_config', 'quest_tarefas', 'quest_medalhas', 'quest_bau_categorias', 'quest_itens', 'quest_bau_itens'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS quest_auditar ON public.%I', t);
      EXECUTE format('CREATE TRIGGER quest_auditar AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.quest_auditar()', t);
    END IF;
  END LOOP;
END $$;

-- ============================================================ ajuste manual de GÁS
-- Devolve: 'ok' | 'quantidade_invalida' | 'motivo_curto' | 'aluno_nao_encontrado' | 'saldo_insuficiente'.
CREATE OR REPLACE FUNCTION public.ajustar_gas(_student uuid, _quantidade integer, _motivo text, _ator uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _saldo integer;
  _m text := btrim(COALESCE(_motivo, ''));
BEGIN
  IF _quantidade IS NULL OR _quantidade = 0 OR abs(_quantidade) > 1000 THEN RETURN 'quantidade_invalida'; END IF;
  IF char_length(_m) < 5 THEN RETURN 'motivo_curto'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE id = _student) THEN RETURN 'aluno_nao_encontrado'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('gas:' || _student::text, 0));
  SELECT COALESCE(SUM(quantidade), 0) INTO _saldo FROM public.gas_extrato WHERE student_id = _student;
  IF _saldo + _quantidade < 0 THEN RETURN 'saldo_insuficiente'; END IF;
  PERFORM public.creditar_gas(_student, 'ajuste', _quantidade, 'ajuste:' || gen_random_uuid()::text, 'Ajuste da administração: ' || left(_m, 120));
  INSERT INTO public.quest_auditoria (ator, acao, entidade, entidade_id, depois, resumo)
  VALUES (_ator, 'ajuste_gas', 'gas_extrato', _student::text,
          jsonb_build_object('quantidade', _quantidade, 'motivo', _m, 'saldo_antes', _saldo, 'saldo_depois', _saldo + _quantidade),
          format('Ajuste de %s GÁS: %s', _quantidade, left(_m, 120)));
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.ajustar_gas(uuid, integer, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ajustar_gas(uuid, integer, text, uuid) TO service_role;

-- ============================================================ GÁS por presença configurável (substitui as funções da Fase 2)
CREATE OR REPLACE FUNCTION public.gas_ao_registrar_presenca() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _gas integer;
BEGIN
  BEGIN
    SELECT gas_por_presenca INTO _gas FROM public.quest_parametros LIMIT 1;
    PERFORM public.creditar_gas(NEW.student_id, 'presenca', COALESCE(_gas, 10), 'presenca:' || NEW.id::text, 'Presença confirmada', NEW.id, NEW.class_id, NEW.attended_on);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'gas: não creditou a presença %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;

-- Presença apagada (correção da recepção): estorna EXATAMENTE o que ela creditou, uma vez só (e não o valor atual da configuração).
CREATE OR REPLACE FUNCTION public.gas_ao_apagar_presenca() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _creditado integer;
BEGIN
  BEGIN
    SELECT quantidade INTO _creditado FROM public.gas_extrato WHERE chave = 'presenca:' || OLD.id::text;
    IF FOUND AND _creditado <> 0 THEN
      PERFORM public.creditar_gas(OLD.student_id, 'estorno', -_creditado, 'estorno:' || OLD.id::text, 'Presença removida', OLD.id, OLD.class_id, OLD.attended_on);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'gas: não estornou a presença %: %', OLD.id, SQLERRM;
  END;
  RETURN OLD;
END $$;

-- ============================================================ consulta unificada da auditoria
-- Junta a auditoria de configuração com os registros que já são imutáveis por natureza (extrato de GÁS, aprovações de desafio, baús,
-- medalhas, graduações): nada é gravado em dobro e os dois lados nunca divergem. Só a administração consulta. Cada fonte devolve até `_limite`
-- linhas mais novas que `_antes`; quem chama junta, ordena e fatia. Fonte que ainda não existe no banco é pulada.
CREATE OR REPLACE FUNCTION public.quest_auditoria_geral(_limite integer DEFAULT 50, _antes timestamptz DEFAULT NULL, _categoria text DEFAULT NULL)
RETURNS TABLE (ocorreu_em timestamptz, categoria text, ator uuid, ator_nome text, aluno_nome text, resumo text, detalhe jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _n integer := LEAST(GREATEST(COALESCE(_limite, 50), 1), 200);
  _ate timestamptz := COALESCE(_antes, 'infinity'::timestamptz);
BEGIN
  IF NOT COALESCE(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Só a administração consulta a auditoria.' USING ERRCODE = '42501';
  END IF;

  IF _categoria IS NULL OR _categoria IN ('configuracao', 'ajuste_gas') THEN
    RETURN QUERY
    SELECT a.ocorreu_em, CASE WHEN a.acao = 'ajuste_gas' THEN 'ajuste_gas' ELSE 'configuracao' END, a.ator,
           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.id = a.ator),
           (SELECT s.full_name FROM public.students s WHERE a.acao = 'ajuste_gas' AND s.id::text = a.entidade_id),
           a.resumo,
           jsonb_build_object('entidade', a.entidade, 'entidade_id', a.entidade_id, 'antes', a.antes, 'depois', a.depois)
    FROM public.quest_auditoria a
    WHERE a.ocorreu_em < _ate AND (_categoria IS NULL OR _categoria = CASE WHEN a.acao = 'ajuste_gas' THEN 'ajuste_gas' ELSE 'configuracao' END)
    ORDER BY a.ocorreu_em DESC LIMIT _n;
  END IF;

  IF (_categoria IS NULL OR _categoria = 'gas') AND to_regclass('public.gas_extrato') IS NOT NULL THEN
    RETURN QUERY
    SELECT g.created_at, 'gas', NULL::uuid, NULL::text, s.full_name,
           format('%s: %s (%s%s GÁS, saldo %s)', g.origem, g.descricao, CASE WHEN g.quantidade > 0 THEN '+' ELSE '' END, g.quantidade, g.saldo_apos),
           jsonb_build_object('origem', g.origem, 'quantidade', g.quantidade, 'saldo_apos', g.saldo_apos)
    FROM public.gas_extrato g JOIN public.students s ON s.id = g.student_id
    WHERE g.created_at < _ate AND g.origem <> 'ajuste'
    ORDER BY g.created_at DESC LIMIT _n;
  END IF;

  IF (_categoria IS NULL OR _categoria = 'desafio') AND to_regclass('public.quest_aprovacoes') IS NOT NULL THEN
    RETURN QUERY
    SELECT q.created_at, 'desafio', NULL::uuid, NULL::text, s.full_name, format('Desafio: %s', q.resultado), jsonb_build_object('resultado', q.resultado)
    FROM public.quest_aprovacoes q JOIN public.students s ON s.id = q.student_id
    WHERE q.created_at < _ate
    ORDER BY q.created_at DESC LIMIT _n;
  END IF;

  IF (_categoria IS NULL OR _categoria = 'bau') AND to_regclass('public.quest_baus') IS NOT NULL THEN
    RETURN QUERY
    SELECT b.aberto_em, 'bau', NULL::uuid, NULL::text, s.full_name,
           format('Baú aberto: %s → %s', c.nome, COALESCE(i.nome, format('bônus de %s GÁS', b.gas_consolo))),
           jsonb_build_object('categoria', c.nome, 'item', i.nome, 'gas_consolo', b.gas_consolo, 'origem', b.origem)
    FROM public.quest_baus b
    JOIN public.students s ON s.id = b.student_id
    JOIN public.quest_bau_categorias c ON c.id = b.categoria_id
    LEFT JOIN public.quest_itens i ON i.id = b.item_id
    WHERE b.aberto_em IS NOT NULL AND b.aberto_em < _ate
    ORDER BY b.aberto_em DESC LIMIT _n;
    RETURN QUERY
    SELECT b.liberado_em, 'bau', b.concedido_por,
           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.id = b.concedido_por),
           s.full_name, format('Baú concedido pela equipe: %s', c.nome), jsonb_build_object('categoria', c.nome)
    FROM public.quest_baus b
    JOIN public.students s ON s.id = b.student_id
    JOIN public.quest_bau_categorias c ON c.id = b.categoria_id
    WHERE b.origem = 'manual' AND b.liberado_em < _ate
    ORDER BY b.liberado_em DESC LIMIT _n;
  END IF;

  IF (_categoria IS NULL OR _categoria = 'medalha') AND to_regclass('public.quest_conquistas') IS NOT NULL THEN
    RETURN QUERY
    SELECT q.conquistada_em, 'medalha', q.concedida_por,
           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.id = q.concedida_por),
           s.full_name, format('Medalha %s: %s', CASE WHEN q.origem = 'manual' THEN 'concedida pela equipe' ELSE 'conquistada' END, m.nome),
           jsonb_build_object('medalha', m.nome, 'origem', q.origem)
    FROM public.quest_conquistas q
    JOIN public.students s ON s.id = q.student_id
    JOIN public.quest_medalhas m ON m.id = q.medalha_id
    WHERE q.conquistada_em < _ate
    ORDER BY q.conquistada_em DESC LIMIT _n;
  END IF;

  IF (_categoria IS NULL OR _categoria = 'graduacao') AND to_regclass('public.graduations') IS NOT NULL THEN
    RETURN QUERY
    SELECT g.created_at, 'graduacao', g.awarded_by,
           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.id = g.awarded_by),
           s.full_name, format('Graduação: %s, %sº grau (em %s)', g.belt, g.degree, g.graduated_on),
           jsonb_build_object('faixa', g.belt, 'grau', g.degree, 'data', g.graduated_on)
    FROM public.graduations g JOIN public.students s ON s.id = g.student_id
    WHERE g.created_at < _ate
    ORDER BY g.created_at DESC LIMIT _n;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.quest_auditoria_geral(integer, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quest_auditoria_geral(integer, timestamptz, text) TO authenticated, service_role;

-- ============================================================ acesso
-- Parâmetros: o aplicativo lê pelo servidor (service role); a administração edita pela regra de linha (RLS). A auditoria é só leitura para a
-- administração (e o próprio gatilho grava); ninguém escreve nela direto pelo navegador.
ALTER TABLE public.quest_parametros ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_parametros FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.quest_parametros TO service_role;
GRANT SELECT, UPDATE ON public.quest_parametros TO authenticated;
DROP POLICY IF EXISTS "quest_parametros_admin" ON public.quest_parametros;
CREATE POLICY "quest_parametros_admin" ON public.quest_parametros FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

ALTER TABLE public.quest_auditoria ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_auditoria FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.quest_auditoria TO service_role;
GRANT SELECT ON public.quest_auditoria TO authenticated;
DROP POLICY IF EXISTS "quest_auditoria_admin_le" ON public.quest_auditoria;
CREATE POLICY "quest_auditoria_admin_le" ON public.quest_auditoria FOR SELECT TO authenticated USING (public.is_admin());

NOTIFY pgrst, 'reload schema';
