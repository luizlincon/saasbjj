-- Pagamento agrupado: o titular junta as cobranças em aberto (ex.: a dele e a do filho) e paga com UM único PIX.
-- O valor é a soma. Quando o PIX único é pago, o sistema dá baixa em todas as cobranças juntas e cancela os PIX individuais no Asaas.
-- Só o servidor grava; o titular só lê os próprios.

create table if not exists public.pagamentos_agrupados (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users (id) on delete cascade,
  asaas_payment_id text unique,
  valor_total numeric(12, 2) not null check (valor_total > 0),
  status text not null default 'aberto' check (status in ('aberto', 'pago', 'cancelado')),
  pix_copy_paste text,
  pix_qr_code text,
  invoice_url text,
  vence_em date not null,
  observacao text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.pagamentos_agrupados_itens (
  id uuid primary key default gen_random_uuid(),
  grupo_id uuid not null references public.pagamentos_agrupados (id) on delete cascade,
  charge_id uuid not null references public.charges (id) on delete restrict,
  valor numeric(12, 2) not null check (valor > 0),
  -- verdadeiro enquanto o grupo está aberto: uma cobrança só pode estar em UM pagamento agrupado aberto por vez
  ativo boolean not null default true,
  unique (grupo_id, charge_id)
);

create unique index if not exists pagamentos_agrupados_itens_um_grupo_aberto on public.pagamentos_agrupados_itens (charge_id) where ativo;
create index if not exists pagamentos_agrupados_dono_idx on public.pagamentos_agrupados (created_by, status);

-- Grupo que deixa de estar aberto libera as cobranças.
create or replace function public.pagamentos_agrupados_liberar_itens()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status <> 'aberto' then
    update public.pagamentos_agrupados_itens set ativo = false where grupo_id = new.id and ativo;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists t_pagamentos_agrupados_liberar on public.pagamentos_agrupados;
create trigger t_pagamentos_agrupados_liberar before update on public.pagamentos_agrupados
  for each row execute function public.pagamentos_agrupados_liberar_itens();
revoke execute on function public.pagamentos_agrupados_liberar_itens() from public, anon, authenticated;

alter table public.pagamentos_agrupados enable row level security;
alter table public.pagamentos_agrupados_itens enable row level security;

create policy pagamentos_agrupados_ver on public.pagamentos_agrupados
  for select to authenticated using (created_by = auth.uid() or public.is_admin());
create policy pagamentos_agrupados_itens_ver on public.pagamentos_agrupados_itens
  for select to authenticated using (
    exists (select 1 from public.pagamentos_agrupados g where g.id = grupo_id and (g.created_by = auth.uid() or public.is_admin()))
  );

revoke all on public.pagamentos_agrupados, public.pagamentos_agrupados_itens from anon, authenticated;
grant select on public.pagamentos_agrupados, public.pagamentos_agrupados_itens to authenticated;

notify pgrst, 'reload schema';
