-- +Progressive Shop × YouDraw: produtos fabricados e entregues pela YouDraw (print on demand), com a marca da Progressive.
-- O cliente nunca fala com a YouDraw: paga a Progressive (PIX no Asaas) e o servidor cria o pedido na YouDraw por API.

-- Produto ligado à YouDraw: tamanho da loja -> SKU da variante na YouDraw (cada produto da loja é UMA cor).
-- Produto sem tamanhos usa a chave "" (string vazia). Mapa vazio = produto da academia (retirada, como antes).
ALTER TABLE public.loja_produtos
  ADD COLUMN youdraw_skus JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(youdraw_skus) = 'object');

-- Entrega em casa (itens YouDraw) e o espelho do pedido na YouDraw.
ALTER TABLE public.loja_pedidos
  ADD COLUMN entrega TEXT NOT NULL DEFAULT 'retirada' CHECK (entrega IN ('retirada', 'domicilio')),
  ADD COLUMN endereco JSONB,
  ADD COLUMN frete NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (frete >= 0),
  ADD COLUMN prazo_dias INTEGER,
  -- Idempotency-Key do POST /orders: a MESMA chave em toda tentativa, então reenviar nunca duplica o pedido na YouDraw.
  ADD COLUMN youdraw_chave UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN youdraw_pedido_id TEXT UNIQUE,
  ADD COLUMN youdraw_codigo TEXT,
  ADD COLUMN youdraw_status TEXT,
  ADD COLUMN youdraw_custo NUMERIC(10, 2),
  ADD COLUMN youdraw_erro TEXT,
  ADD COLUMN youdraw_enviado_em TIMESTAMPTZ,
  ADD COLUMN rastreio_codigo TEXT,
  ADD COLUMN rastreio_url TEXT,
  ADD COLUMN rastreio_transportadora TEXT,
  ADD CONSTRAINT loja_pedidos_endereco_da_entrega CHECK (entrega = 'retirada' OR endereco IS NOT NULL);

-- Item guarda o SKU usado (o mapa do produto pode mudar depois do pedido).
ALTER TABLE public.loja_pedido_itens ADD COLUMN youdraw_sku TEXT;

-- Avisos recebidos da YouDraw: X-YouDraw-Delivery é único, então reentrega não é processada duas vezes.
CREATE TABLE public.youdraw_eventos (
  entrega_id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  pedido_id UUID REFERENCES public.loja_pedidos(id) ON DELETE SET NULL,
  payload JSONB NOT NULL,
  recebido_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.youdraw_eventos ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.youdraw_eventos TO authenticated;
GRANT ALL ON public.youdraw_eventos TO service_role;
CREATE POLICY "youdraw_eventos_admin" ON public.youdraw_eventos FOR SELECT TO authenticated USING (public.is_admin());

CREATE INDEX loja_pedidos_youdraw_pendente_idx ON public.loja_pedidos (status) WHERE entrega = 'domicilio' AND youdraw_pedido_id IS NULL;
