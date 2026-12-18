-- SaaS multi-academia, FASE 2 (isolamento no banco). Depende de 20261218100000_saas_fundacao.sql.
-- Este projeto é um SaaS INDEPENDENTE da Progressive em produção (banco novo): não há migração de dados vivos.
--
-- O que faz:
--  1. `academia_id` (NOT NULL, FK) em toda tabela de dados, com DEFAULT = academia do usuário logado.
--  2. Política RESTRICTIVE `tenant_isolamento` em cada uma: soma-se (AND) às políticas que já existem, então as regras
--     de papel continuam valendo e nenhuma academia enxerga outra pelo navegador.
--  3. Chaves "únicas" que são de negócio (CPF, código, slug...) passam a ser únicas POR academia.
--  4. Tabelas de linha única (`id boolean`) passam a ter uma linha POR academia.
--
-- ATENÇÃO: o service role ignora RLS. Código de servidor que usa `supabaseAdmin` PRECISA filtrar por academia (fase 3).
-- Por isso NÃO crie uma 2ª academia antes de a fase 3 estar pronta (ver `academia_unica()` abaixo).

-- Id da única academia existente (NULL quando há 0 ou 2+). Enquanto só há uma, inserts do servidor sem academia
-- explícita caem nela (transição); com 2+ academias eles FALHAM de propósito (NOT NULL) em vez de gravar na errada.
CREATE OR REPLACE FUNCTION public.academia_unica()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN count(*) = 1 THEN min(id::text)::uuid END FROM public.academias
$$;

CREATE OR REPLACE FUNCTION public.academia_para_insercao()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.academia_atual(), public.academia_unica())
$$;

REVOKE ALL ON FUNCTION public.academia_unica() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.academia_para_insercao() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.academia_unica(), public.academia_para_insercao() TO anon, authenticated, service_role;

DO $$
DECLARE
  t TEXT;
  -- Fora do isolamento: o próprio cadastro de academias/donos, e os papéis (que são do USUÁRIO, e o usuário pertence a uma academia).
  excecoes TEXT[] := ARRAY['academias','academia_membros','saas_donos','user_roles','admin_bootstrap'];
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT (c.relname = ANY (excecoes))
    ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS academia_id UUID REFERENCES public.academias(id) ON DELETE CASCADE', t);
    EXECUTE format('UPDATE public.%I SET academia_id = %L WHERE academia_id IS NULL', t, '00000000-0000-0000-0000-000000000001');
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN academia_id SET DEFAULT public.academia_para_insercao()', t);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN academia_id SET NOT NULL', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (academia_id)', t || '_academia_idx', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    EXECUTE format('DROP POLICY IF EXISTS tenant_isolamento ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolamento ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      || 'USING (academia_id = public.academia_atual() OR public.eh_dono_saas()) '
      || 'WITH CHECK (academia_id = public.academia_atual() OR public.eh_dono_saas())', t);
    -- Visitante sem login: só enxerga a academia quando ela é a ÚNICA. Com 2+ academias, as páginas públicas
    -- passam pelo servidor, que sabe a academia pelo endereço (slug).
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolamento_anon ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolamento_anon ON public.%I AS RESTRICTIVE FOR ALL TO anon '
      || 'USING (academia_id = public.academia_unica()) WITH CHECK (academia_id = public.academia_unica())', t);
  END LOOP;
END $$;

-- 3. Unicidade de negócio POR ACADEMIA (ids do Asaas, tokens e chaves de idempotência com uuid continuam globais).
ALTER TABLE public.people DROP CONSTRAINT IF EXISTS people_cpf_key;
CREATE UNIQUE INDEX IF NOT EXISTS people_cpf_academia_uidx ON public.people (academia_id, cpf);

DROP INDEX IF EXISTS public.students_cpf_uidx;
CREATE UNIQUE INDEX students_cpf_uidx ON public.students (academia_id, cpf) WHERE cpf IS NOT NULL;

DROP INDEX IF EXISTS public.profiles_cpf_uidx;
CREATE UNIQUE INDEX profiles_cpf_uidx ON public.profiles (academia_id, cpf) WHERE cpf IS NOT NULL;

DROP INDEX IF EXISTS public.guardians_cpf_uidx;
CREATE UNIQUE INDEX guardians_cpf_uidx ON public.guardians (academia_id, cpf) WHERE cpf IS NOT NULL;

ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS plans_code_academia_uidx ON public.plans (academia_id, code);

ALTER TABLE public.loja_produtos DROP CONSTRAINT IF EXISTS loja_produtos_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS loja_produtos_slug_academia_uidx ON public.loja_produtos (academia_id, slug);

DROP INDEX IF EXISTS public.cupons_codigo_uidx;
CREATE UNIQUE INDEX cupons_codigo_uidx ON public.cupons (academia_id, upper(codigo));

DROP INDEX IF EXISTS public.afiliados_codigo_uidx;
CREATE UNIQUE INDEX afiliados_codigo_uidx ON public.afiliados (academia_id, codigo);
DROP INDEX IF EXISTS public.afiliados_cpf_uidx;
CREATE UNIQUE INDEX afiliados_cpf_uidx ON public.afiliados (academia_id, cpf);

ALTER TABLE public.consortium_groups DROP CONSTRAINT IF EXISTS consortium_groups_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS consortium_groups_code_academia_uidx ON public.consortium_groups (academia_id, code);

ALTER TABLE public.quest_bau_categorias DROP CONSTRAINT IF EXISTS quest_bau_categorias_codigo_key;
CREATE UNIQUE INDEX IF NOT EXISTS quest_bau_categorias_codigo_academia_uidx ON public.quest_bau_categorias (academia_id, codigo);
ALTER TABLE public.quest_itens DROP CONSTRAINT IF EXISTS quest_itens_codigo_key;
CREATE UNIQUE INDEX IF NOT EXISTS quest_itens_codigo_academia_uidx ON public.quest_itens (academia_id, codigo);
ALTER TABLE public.quest_medalhas DROP CONSTRAINT IF EXISTS quest_medalhas_codigo_key;
CREATE UNIQUE INDEX IF NOT EXISTS quest_medalhas_codigo_academia_uidx ON public.quest_medalhas (academia_id, codigo);

ALTER TABLE public.whatsapp_templates DROP CONSTRAINT IF EXISTS whatsapp_templates_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_templates_key_academia_uidx ON public.whatsapp_templates (academia_id, key);

ALTER TABLE public.repasses DROP CONSTRAINT IF EXISTS repasses_data_ref_key;
CREATE UNIQUE INDEX IF NOT EXISTS repasses_data_ref_academia_uidx ON public.repasses (academia_id, data_ref);

-- Regras por academia que o código usa como `onConflict`: passam a ser por (academia_id, ...).
ALTER TABLE public.graduation_rules DROP CONSTRAINT IF EXISTS graduation_rules_belt_key;
CREATE UNIQUE INDEX IF NOT EXISTS graduation_rules_belt_academia_uidx ON public.graduation_rules (academia_id, belt);
ALTER TABLE public.trafego_conexoes DROP CONSTRAINT IF EXISTS trafego_conexoes_plataforma_key;
CREATE UNIQUE INDEX IF NOT EXISTS trafego_conexoes_plataforma_academia_uidx ON public.trafego_conexoes (academia_id, plataforma);

-- 4. Linha única por academia: a chave primária passa de (id) para (academia_id, id).
DO $$
DECLARE
  t TEXT;
  pk TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['academy_settings','payment_settings','quest_config','quest_parametros','loja_config']
  LOOP
    SELECT k.conname INTO pk FROM pg_constraint k
    WHERE k.conrelid = format('public.%I', t)::regclass AND k.contype = 'p';
    IF pk IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t, pk);
      EXECUTE format('ALTER TABLE public.%I ADD PRIMARY KEY (academia_id, id)', t);
    END IF;
  END LOOP;
END $$;
