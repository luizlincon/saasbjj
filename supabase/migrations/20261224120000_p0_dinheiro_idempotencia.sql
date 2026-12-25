-- P0 dinheiro (revisão 2026-12-24): idempotência da cobrança do SaaS.
-- 1. saas_eventos_cobranca: dedup/claim dos eventos do webhook da plataforma (replay e concorrente não
--    reativam nem rebaixam de novo; falhou pode ser reprocessado no retry do Asaas).
-- 2. academia_assinaturas ganha intenção (plano que está sendo assinado / assinatura a cancelar ao ir para o
--    grátis) gravada ANTES de falar com o Asaas, para retry reconciliar órfão em vez de cobrar em dobro, e
--    ultimo_pagamento_em para reconhecer atraso de fatura antiga.
-- Idempotente. Só o servidor acessa (sem GRANT para navegador).

CREATE TABLE IF NOT EXISTS public.saas_eventos_cobranca (
  evento_id TEXT PRIMARY KEY,
  academia_id UUID REFERENCES public.academias(id) ON DELETE CASCADE,
  evento TEXT NOT NULL,
  pagamento_id TEXT,
  assinatura_id TEXT,
  status TEXT NOT NULL DEFAULT 'processando' CHECK (status IN ('processando','processado','falhou')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.saas_eventos_cobranca ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.saas_eventos_cobranca TO service_role;
-- Default privileges do Supabase concedem ALL a anon/authenticated em tabela nova (inclusive TRUNCATE,
-- que RLS não cobre): revogar explicitamente para valer o "só o servidor acessa".
REVOKE ALL ON public.saas_eventos_cobranca FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS saas_eventos_cobranca_academia_idx
  ON public.saas_eventos_cobranca (academia_id, criado_em DESC);

-- A2: plano_codigo NULL = só intenção gravada, nenhum plano vigente concedido (trial/grátis segue valendo
-- no limite de alunos) até a assinatura ser gravada/paga. Sem isto, assinar Ilimitado liberava o limite na intenção.
ALTER TABLE public.academia_assinaturas ALTER COLUMN plano_codigo DROP NOT NULL;

ALTER TABLE public.academia_assinaturas
  ADD COLUMN IF NOT EXISTS intencao_plano_codigo TEXT,
  ADD COLUMN IF NOT EXISTS intencao_assinatura_cancelar TEXT,
  ADD COLUMN IF NOT EXISTS intencao_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ultimo_pagamento_em DATE;
