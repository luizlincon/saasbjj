-- Compra coletiva com carrinho: um pedido (um PIX) pode ter várias peças, cada uma com seu modelo e tamanho
-- (ex.: eu em G e minha esposa em M). Uma peça por linha em `compras_coletivas_itens`.
-- A fila e o "mínimo de pagos" passam a contar PEÇAS. O aluno pode fazer vários pedidos na mesma lista (um por compra);
-- só um PIX aguardando pagamento por vez (gerar de novo troca o anterior).

create table if not exists public.compras_coletivas_itens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.compras_coletivas_pedidos (id) on delete cascade,
  modelo text check (modelo is null or char_length(modelo) <= 40),
  tamanho text check (tamanho is null or char_length(tamanho) <= 12),
  valor numeric(10,2) not null check (valor > 0),
  created_at timestamptz not null default now()
);
create index if not exists compras_coletivas_itens_pedido_idx on public.compras_coletivas_itens (pedido_id);

alter table public.compras_coletivas_itens enable row level security;
drop policy if exists compras_coletivas_itens_admin on public.compras_coletivas_itens;
create policy compras_coletivas_itens_admin on public.compras_coletivas_itens for select to authenticated using (public.is_admin());

-- Pedidos que já existem viram uma peça cada (uma vez só: quem já tem item é pulado).
insert into public.compras_coletivas_itens (pedido_id, modelo, tamanho, valor)
select p.id, p.modelo, p.tamanho, p.valor
from public.compras_coletivas_pedidos p
where not exists (select 1 from public.compras_coletivas_itens i where i.pedido_id = p.id);

-- Antes: um pedido ativo por aluno e lista. Agora: vários pagos, mas um só aguardando pagamento por vez.
drop index if exists public.compras_coletivas_pedidos_aluno_unico;
create unique index if not exists compras_coletivas_pedidos_aluno_aguardando
  on public.compras_coletivas_pedidos (lista_id, student_id)
  where status = 'aguardando_pagamento';
