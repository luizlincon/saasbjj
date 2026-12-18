-- SaaS multi-academia, FASE 4 (banco): marca, criação de academia e integrações por academia.
-- Depende das migrations 20261218100000..130000. Idempotente.

-- 0. Chaves primárias NATURAIS que ainda eram globais (a fase 2 só tratou as de linha única): passam a ser por academia.
DO $$
DECLARE
  par TEXT[];
  pk TEXT;
BEGIN
  FOREACH par SLICE 1 IN ARRAY ARRAY[['avisos_chaves','chave'],['graduation_rules','belt'],['trafego_conexoes','plataforma']]
  LOOP
    SELECT k.conname INTO pk FROM pg_constraint k WHERE k.conrelid = format('public.%I', par[1])::regclass AND k.contype = 'p';
    IF pk IS NOT NULL AND pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = pk AND conrelid = format('public.%I', par[1])::regclass)) !~ 'academia_id' THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', par[1], pk);
      EXECUTE format('ALTER TABLE public.%I ADD PRIMARY KEY (academia_id, %I)', par[1], par[2]);
    END IF;
  END LOOP;
END $$;

-- 1. Marca da academia (as páginas públicas e o painel usam).
ALTER TABLE public.academias ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE public.academias ADD COLUMN IF NOT EXISTS cor_primaria TEXT;
ALTER TABLE public.academias DROP CONSTRAINT IF EXISTS academias_cor_primaria_chk;
ALTER TABLE public.academias ADD CONSTRAINT academias_cor_primaria_chk
  CHECK (cor_primaria IS NULL OR cor_primaria ~ '^#[0-9a-fA-F]{6}$');
ALTER TABLE public.academias DROP CONSTRAINT IF EXISTS academias_logo_url_chk;
ALTER TABLE public.academias ADD CONSTRAINT academias_logo_url_chk
  CHECK (logo_url IS NULL OR logo_url ~ '^(https://|/)');

-- 2. Integrações por academia (Asaas, WhatsApp...). Segredos CIFRADOS (AES-256-GCM, chave só no servidor);
-- o navegador nunca lê esta tabela (sem GRANT e sem política para anon/authenticated).
CREATE TABLE IF NOT EXISTS public.academia_integracoes (
  academia_id UUID NOT NULL REFERENCES public.academias(id) ON DELETE CASCADE,
  provedor TEXT NOT NULL CHECK (provedor IN ('asaas','whatsapp')),
  segredos_cifrados TEXT,
  publicos JSONB NOT NULL DEFAULT '{}',
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (academia_id, provedor)
);
ALTER TABLE public.academia_integracoes ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.academia_integracoes TO service_role;
-- Quem envia o webhook do Asaas só sabe o token: precisa achar a academia por ele sem ler segredos em claro.
-- Guarda só o HASH (sha256) do token do webhook, com índice único.
ALTER TABLE public.academia_integracoes ADD COLUMN IF NOT EXISTS token_webhook_hash TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS academia_integracoes_token_webhook_uidx
  ON public.academia_integracoes (token_webhook_hash) WHERE token_webhook_hash IS NOT NULL;

-- 3. Novo usuário: a academia vem de `raw_app_meta_data.academia_id` (só o servidor escreve; `user_meta_data` é do
-- navegador e NUNCA vale). Sem ela, só se existir UMA academia. Senão, recusa (cadastro sem academia não existe).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _ac UUID;
BEGIN
  BEGIN
    _ac := NULLIF(NEW.raw_app_meta_data ->> 'academia_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    _ac := NULL;
  END;
  IF _ac IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academias WHERE id = _ac) THEN
    RAISE EXCEPTION 'academia_inexistente';
  END IF;
  _ac := COALESCE(_ac, public.academia_unica());
  IF _ac IS NULL THEN
    RAISE EXCEPTION 'academia_obrigatoria' USING HINT = 'Crie o usuário pelo servidor com app_metadata.academia_id.';
  END IF;

  INSERT INTO public.academia_membros (academia_id, user_id) VALUES (_ac, NEW.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.profiles (id, full_name, email, phone, academia_id)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name',''), NEW.email, NEW.raw_user_meta_data->>'phone', _ac)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'student') ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;

-- O gatilho de "academia padrão" da fase 1 é substituído pelo de cima.
DROP TRIGGER IF EXISTS saas_novo_usuario_na_academia_padrao ON auth.users;
DROP FUNCTION IF EXISTS public.saas_novo_usuario_na_academia_padrao();

-- 4. Criar uma academia (atômico) já com a configuração mínima e os modelos copiados da academia nº 1.
-- Chamada só pelo servidor (service role).
CREATE OR REPLACE FUNCTION public.saas_criar_academia(_nome TEXT, _slug TEXT, _trial_dias INT DEFAULT 14)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _id UUID;
  _modelo CONSTANT UUID := '00000000-0000-0000-0000-000000000001';
  t TEXT;
  cols TEXT;
BEGIN
  INSERT INTO public.academias (nome, slug, status, trial_ate)
  VALUES (btrim(_nome), _slug, 'trial', now() + make_interval(days => GREATEST(_trial_dias, 0)))
  RETURNING id INTO _id;

  -- Linhas únicas de configuração (valores padrão das colunas).
  INSERT INTO public.academy_settings (academia_id, name) VALUES (_id, btrim(_nome));
  INSERT INTO public.payment_settings (academia_id) VALUES (_id);
  INSERT INTO public.quest_config (academia_id) VALUES (_id);
  INSERT INTO public.quest_parametros (academia_id) VALUES (_id);
  INSERT INTO public.loja_config (academia_id) VALUES (_id);

  -- Modelos editáveis copiados da academia nº 1 (textos dos avisos, regras de graduação, tarefas e medalhas do Quest).
  FOREACH t IN ARRAY ARRAY['whatsapp_templates','graduation_rules','quest_tarefas','quest_medalhas']
  LOOP
    SELECT string_agg(format('%I', column_name), ', ' ORDER BY ordinal_position) INTO cols
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = t AND column_name NOT IN ('id', 'academia_id');
    IF cols IS NOT NULL THEN
      EXECUTE format(
        'INSERT INTO public.%I (%s, academia_id) SELECT %s, $1 FROM public.%I WHERE academia_id = $2',
        t, cols, cols, t) USING _id, _modelo;
    END IF;
  END LOOP;

  RETURN _id;
END $$;

REVOKE ALL ON FUNCTION public.saas_criar_academia(TEXT, TEXT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saas_criar_academia(TEXT, TEXT, INT) TO service_role;

-- 5. A auditoria do Quest grava a academia da linha auditada (criar uma academia nova dispara o gatilho sem usuário logado).
CREATE OR REPLACE FUNCTION public.quest_auditar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  INSERT INTO public.quest_auditoria (ator, acao, entidade, entidade_id, antes, depois, resumo, academia_id)
  VALUES (auth.uid(), _acao, TG_TABLE_NAME, _id, _antes, _depois, format('%s em %s%s', _acao, TG_TABLE_NAME, COALESCE(' (' || _nome || ')', '')), (_j->>'academia_id')::uuid);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $function$;
