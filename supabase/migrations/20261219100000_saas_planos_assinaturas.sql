-- SaaS multi-academia, FASE 5a: planos do SaaS e assinatura por academia. Só ADICIONA. Idempotente.
-- Cobrança das academias pela conta Asaas do DONO DO SAAS (separada da conta Asaas de cada academia).
-- ATENÇÃO: os preços abaixo são PROVISÓRIOS. Ajuste em saas_planos antes de vender.

CREATE TABLE IF NOT EXISTS public.saas_planos (
  codigo TEXT PRIMARY KEY CHECK (codigo ~ '^[a-z0-9_]+$'),
  nome TEXT NOT NULL,
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
  limite_alunos INTEGER CHECK (limite_alunos IS NULL OR limite_alunos > 0), -- NULL = ilimitado
  ordem INTEGER NOT NULL DEFAULT 0,
  ativo BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO public.saas_planos (codigo, nome, preco_centavos, limite_alunos, ordem) VALUES
  ('inicial',   'Inicial',   9900,  50,   1),
  ('pro',       'Pro',       19900, 150,  2),
  ('ilimitado', 'Ilimitado', 34900, NULL, 3)
ON CONFLICT (codigo) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.academia_assinaturas (
  academia_id UUID PRIMARY KEY REFERENCES public.academias(id) ON DELETE CASCADE,
  plano_codigo TEXT NOT NULL REFERENCES public.saas_planos(codigo),
  asaas_customer_id TEXT,
  asaas_subscription_id TEXT,
  proximo_vencimento DATE,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS academia_assinaturas_asaas_sub_uidx
  ON public.academia_assinaturas (asaas_subscription_id) WHERE asaas_subscription_id IS NOT NULL;

ALTER TABLE public.saas_planos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academia_assinaturas ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.saas_planos TO anon, authenticated;
GRANT ALL ON public.saas_planos, public.academia_assinaturas TO service_role;
GRANT SELECT ON public.academia_assinaturas TO authenticated;

DROP POLICY IF EXISTS saas_planos_ler ON public.saas_planos;
CREATE POLICY saas_planos_ler ON public.saas_planos FOR SELECT TO anon, authenticated USING (ativo);

-- A academia lê a PRÓPRIA assinatura; o dono do SaaS lê todas. Escrita só pelo servidor.
DROP POLICY IF EXISTS academia_assinaturas_ler ON public.academia_assinaturas;
CREATE POLICY academia_assinaturas_ler ON public.academia_assinaturas FOR SELECT TO authenticated
  USING (academia_id = public.academia_atual() OR public.eh_dono_saas());

-- Para a RLS bloquear escrita direta do navegador quando a academia estiver suspensa (usar nas políticas, tabela a tabela).
CREATE OR REPLACE FUNCTION public.academia_pode_escrever()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT a.status IN ('ativa','inadimplente')
        OR (a.status = 'trial' AND (a.trial_ate IS NULL OR a.trial_ate > now()))
    FROM public.academias a WHERE a.id = public.academia_atual()
  ), false)
$$;
REVOKE ALL ON FUNCTION public.academia_pode_escrever() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.academia_pode_escrever() TO authenticated, service_role;
