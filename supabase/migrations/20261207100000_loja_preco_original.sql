-- +Progressive Shop: oferta. `preco` continua sendo o que o cliente PAGA (o servidor só cobra por ele); `preco_original` é só
-- o valor antigo, mostrado riscado ao lado. Sem valor (NULL) = sem oferta. A restrição impede "original" menor ou igual ao preço.

ALTER TABLE public.loja_produtos
  ADD COLUMN IF NOT EXISTS preco_original NUMERIC(10, 2) CHECK (preco_original IS NULL OR preco_original > preco);
