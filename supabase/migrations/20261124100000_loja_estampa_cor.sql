-- +Progressive Shop: cores da mesma estampa agrupadas.
-- Cada produto da loja continua sendo UMA cor (preço, tamanhos, fotos e SKUs da YouDraw próprios). Produtos com a mesma
-- `estampa` aparecem uma vez só na vitrine, e a página do produto mostra as cores para o cliente escolher.

ALTER TABLE public.loja_produtos
  ADD COLUMN estampa TEXT CHECK (estampa IS NULL OR char_length(estampa) BETWEEN 2 AND 120),
  ADD COLUMN cor TEXT CHECK (cor IS NULL OR char_length(cor) BETWEEN 1 AND 40),
  ADD COLUMN cor_hex TEXT CHECK (cor_hex IS NULL OR cor_hex ~ '^#[0-9a-fA-F]{6}$');

CREATE INDEX loja_produtos_estampa_idx ON public.loja_produtos (estampa) WHERE estampa IS NOT NULL;
