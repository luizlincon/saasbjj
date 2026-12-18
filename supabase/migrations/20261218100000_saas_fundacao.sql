-- SaaS multi-academia, FASE 1 (fundação). Só ADICIONA: nenhuma tabela existente é alterada,
-- nenhuma política muda. A Progressive atual vira a academia nº 1 e todo usuário existente
-- vira membro dela. Desenho: docs/superpowers/specs/2026-12-18-saas-multi-academia-design.md
-- Idempotente: pode ser aplicada mais de uma vez.

CREATE TABLE IF NOT EXISTS public.academias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL CHECK (length(btrim(nome)) BETWEEN 2 AND 120),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 2 AND 50),
  status TEXT NOT NULL DEFAULT 'trial'
    CHECK (status IN ('trial','ativa','inadimplente','suspensa','cancelada')),
  trial_ate TIMESTAMPTZ,
  criada_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.academia_membros (
  academia_id UUID NOT NULL REFERENCES public.academias(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (academia_id, user_id)
);
CREATE INDEX IF NOT EXISTS academia_membros_user_idx ON public.academia_membros (user_id, criado_em);

-- Donos da plataforma (você). Só o servidor escreve.
CREATE TABLE IF NOT EXISTS public.saas_donos (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Academia nº 1: a academia de demonstração do próprio SaaS (id fixo, usado no backfill das fases seguintes).
INSERT INTO public.academias (id, nome, slug, status)
VALUES ('00000000-0000-0000-0000-000000000001', 'FlowFight Academy', 'flowfight', 'ativa')
ON CONFLICT (id) DO NOTHING;

-- Todo usuário existente passa a ser membro da academia nº 1.
INSERT INTO public.academia_membros (academia_id, user_id)
SELECT '00000000-0000-0000-0000-000000000001', u.id FROM auth.users u
ON CONFLICT DO NOTHING;

-- Quem se cadastrar daqui até a fase de cadastro por academia entra na nº 1 (comportamento de hoje).
CREATE OR REPLACE FUNCTION public.saas_novo_usuario_na_academia_padrao()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.academia_membros (academia_id, user_id)
  VALUES ('00000000-0000-0000-0000-000000000001', NEW.id)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS saas_novo_usuario_na_academia_padrao ON auth.users;
CREATE TRIGGER saas_novo_usuario_na_academia_padrao
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.saas_novo_usuario_na_academia_padrao();

-- Academia do usuário logado (a mais antiga em que ele é membro). Base das políticas da fase 2.
CREATE OR REPLACE FUNCTION public.academia_atual()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT academia_id FROM public.academia_membros
  WHERE user_id = auth.uid()
  ORDER BY criado_em, academia_id
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.eh_dono_saas()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.saas_donos WHERE user_id = auth.uid())
$$;

REVOKE ALL ON FUNCTION public.academia_atual() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.eh_dono_saas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.academia_atual() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.eh_dono_saas() TO authenticated, service_role;

-- RLS: o navegador só LÊ o que é seu; toda escrita passa pelo servidor (service role).
ALTER TABLE public.academias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academia_membros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saas_donos ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.academias, public.academia_membros TO authenticated;
GRANT ALL ON public.academias, public.academia_membros, public.saas_donos TO service_role;

DROP POLICY IF EXISTS academias_ler ON public.academias;
CREATE POLICY academias_ler ON public.academias FOR SELECT TO authenticated
  USING (
    public.eh_dono_saas()
    OR EXISTS (SELECT 1 FROM public.academia_membros m
               WHERE m.academia_id = academias.id AND m.user_id = auth.uid())
  );

DROP POLICY IF EXISTS academia_membros_ler ON public.academia_membros;
CREATE POLICY academia_membros_ler ON public.academia_membros FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.eh_dono_saas());

-- saas_donos: sem política e sem GRANT para o navegador (só o servidor e as funções acima).
