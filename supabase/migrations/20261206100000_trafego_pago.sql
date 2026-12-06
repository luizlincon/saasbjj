-- Tráfego pago: conexão com Meta Ads e Google Ads (uma linha por plataforma).
-- Só ACRESCENTA. IDs ficam em `publicos` (claro); tokens ficam em `segredos_cifrados` (AES-256-GCM, chave só no servidor).
-- A tabela NÃO tem política para o navegador: só o servidor (service role) lê e grava. Nem a administração lê o segredo.

CREATE TABLE IF NOT EXISTS public.trafego_conexoes (
  plataforma text PRIMARY KEY CHECK (plataforma IN ('meta', 'google')),
  publicos jsonb NOT NULL DEFAULT '{}'::jsonb,
  segredos_cifrados text,
  -- Quais segredos existem (só os nomes, para a tela saber o que está preenchido) e os 4 últimos caracteres de cada um.
  segredos_chaves text[] NOT NULL DEFAULT '{}',
  segredos_finais jsonb NOT NULL DEFAULT '{}'::jsonb,
  teste_ok boolean,
  teste_em timestamptz,
  teste_mensagem text,
  atualizado_por uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trafego_conexoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trafego_conexoes FROM anon, authenticated;
GRANT ALL ON public.trafego_conexoes TO service_role;
