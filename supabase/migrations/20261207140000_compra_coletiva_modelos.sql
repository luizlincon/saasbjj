-- Compra coletiva: modelos com preço próprio (ex.: manga longa e manga curta). Lista sem modelos continua cobrando `preco`.
-- Com modelos, `preco` guarda o menor valor (vitrine "a partir de") e a cobrança vem do modelo escolhido. Só acrescenta colunas.

alter table public.compras_coletivas
  add column if not exists modelos jsonb not null default '[]'::jsonb;
alter table public.compras_coletivas
  drop constraint if exists compras_coletivas_modelos_array;
alter table public.compras_coletivas
  add constraint compras_coletivas_modelos_array check (jsonb_typeof(modelos) = 'array');

alter table public.compras_coletivas_pedidos
  add column if not exists modelo text check (modelo is null or char_length(modelo) <= 40);
