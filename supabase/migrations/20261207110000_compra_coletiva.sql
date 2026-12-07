-- Compra coletiva ("lista de rashguard"): o super admin abre uma lista com produto, preço, tamanhos, mínimo de pagos e data limite.
-- Os alunos pagam por PIX (Asaas, referência `lista:<pedido>`) e entram na lista na ordem do pagamento. Bateu o mínimo, o super admin
-- fecha a lista e faz o pedido de uma vez ao fornecedor. Nada aqui toca `charges`, mensalidades ou presença.
-- Leitura e escrita pelo navegador: só administração (is_admin). O aluno passa por server functions (service role).

create table if not exists public.compras_coletivas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 3 and 120),
  descricao text check (descricao is null or char_length(descricao) <= 1000),
  preco numeric(10,2) not null check (preco >= 5),
  tamanhos text[] not null default '{}',
  imagem_url text check (imagem_url is null or imagem_url ~ '^(https://|/)'),
  minimo integer not null default 10 check (minimo >= 1 and minimo <= 1000),
  data_limite date not null,
  ativa boolean not null default false,
  status text not null default 'aberta' check (status in ('aberta', 'fechada', 'cancelada')),
  fechada_em timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.compras_coletivas_pedidos (
  id uuid primary key default gen_random_uuid(),
  lista_id uuid not null references public.compras_coletivas (id) on delete restrict,
  student_id uuid not null references public.students (id) on delete restrict,
  comprador_nome text not null,
  tamanho text,
  valor numeric(10,2) not null check (valor > 0),
  status text not null default 'aguardando_pagamento' check (status in ('aguardando_pagamento', 'pago', 'cancelado', 'reembolsado')),
  asaas_payment_id text unique,
  pago_em timestamptz,
  created_at timestamptz not null default now()
);

-- Uma vaga por aluno em cada lista (cancelado/reembolsado libera para tentar de novo).
create unique index if not exists compras_coletivas_pedidos_aluno_unico
  on public.compras_coletivas_pedidos (lista_id, student_id)
  where status in ('aguardando_pagamento', 'pago');
create index if not exists compras_coletivas_pedidos_lista_idx on public.compras_coletivas_pedidos (lista_id, status);

alter table public.compras_coletivas enable row level security;
alter table public.compras_coletivas_pedidos enable row level security;
create policy compras_coletivas_admin on public.compras_coletivas for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy compras_coletivas_pedidos_admin on public.compras_coletivas_pedidos for select to authenticated using (public.is_admin());
