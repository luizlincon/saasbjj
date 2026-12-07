-- +Progressive Shop: modelos (camiseta, moletom...) da mesma estampa agrupados.
-- Cada produto da loja continua sendo UMA cor de UM modelo. Produtos com a mesma `estampa` aparecem uma vez só na vitrine;
-- a página do produto deixa escolher o modelo (`modelo`) e a cor. Coluna opcional: sem ela tudo segue como antes.

ALTER TABLE public.loja_produtos
  ADD COLUMN IF NOT EXISTS modelo TEXT CHECK (modelo IS NULL OR char_length(modelo) BETWEEN 2 AND 80);

CREATE INDEX IF NOT EXISTS loja_produtos_estampa_modelo_idx ON public.loja_produtos (estampa, modelo) WHERE estampa IS NOT NULL;
