-- +Progressive Shop: loja pública (retirada na academia, pagamento por PIX).
-- Separada de `products` (itens que a academia cobra dos alunos). O visitante nunca fala com o banco:
-- leitura e pedido passam por server functions (service role); a administração gerencia pelo painel.

CREATE TABLE public.loja_produtos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nome TEXT NOT NULL CHECK (char_length(nome) BETWEEN 2 AND 120),
  categoria TEXT NOT NULL DEFAULT 'Outros' CHECK (char_length(categoria) BETWEEN 2 AND 40),
  descricao TEXT CHECK (descricao IS NULL OR char_length(descricao) <= 2000),
  preco NUMERIC(10, 2) NOT NULL CHECK (preco >= 5),
  tamanhos TEXT[] NOT NULL DEFAULT '{}',
  tamanhos_esgotados TEXT[] NOT NULL DEFAULT '{}',
  esgotado BOOLEAN NOT NULL DEFAULT false,
  ativo BOOLEAN NOT NULL DEFAULT true,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER loja_produtos_updated_at BEFORE UPDATE ON public.loja_produtos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.loja_imagens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES public.loja_produtos(id) ON DELETE CASCADE,
  ordem INTEGER NOT NULL DEFAULT 0,
  -- JPEG já reduzido no navegador, em data URL; servido por /api/public/loja-imagem/<id>.
  dados TEXT NOT NULL CHECK (dados LIKE 'data:image/jpeg;base64,%' AND char_length(dados) <= 900000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX loja_imagens_produto_idx ON public.loja_imagens (produto_id, ordem);

CREATE TABLE public.loja_pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  cpf TEXT NOT NULL,
  telefone TEXT NOT NULL,
  email TEXT,
  total NUMERIC(10, 2) NOT NULL CHECK (total > 0),
  status TEXT NOT NULL DEFAULT 'aguardando_pagamento'
    CHECK (status IN ('aguardando_pagamento', 'pago', 'entregue', 'cancelado')),
  asaas_payment_id TEXT UNIQUE,
  pago_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER loja_pedidos_updated_at BEFORE UPDATE ON public.loja_pedidos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX loja_pedidos_status_idx ON public.loja_pedidos (status, created_at DESC);

CREATE TABLE public.loja_pedido_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES public.loja_pedidos(id) ON DELETE CASCADE,
  produto_id UUID REFERENCES public.loja_produtos(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  tamanho TEXT,
  quantidade INTEGER NOT NULL CHECK (quantidade BETWEEN 1 AND 10),
  preco_unitario NUMERIC(10, 2) NOT NULL CHECK (preco_unitario > 0)
);
CREATE INDEX loja_pedido_itens_pedido_idx ON public.loja_pedido_itens (pedido_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['loja_produtos', 'loja_imagens', 'loja_pedidos', 'loja_pedido_itens'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('CREATE POLICY "%s_admin" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t, t);
  END LOOP;
END $$;
