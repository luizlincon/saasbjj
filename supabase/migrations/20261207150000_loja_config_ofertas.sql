-- +Progressive Shop: chave geral das ofertas. Ligadas (padrão) = o cliente paga o preço promocional e vê o valor original riscado;
-- desligadas = todos os produtos com original voltam a custar o valor original (sem risco). Uma linha só (id = true).
-- Só o servidor lê e escreve (service role); sem política para o navegador, então ninguém mexe fora do portal.

create table if not exists public.loja_config (
  id boolean primary key default true check (id),
  ofertas_ativas boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.loja_config (id, ofertas_ativas) values (true, true) on conflict (id) do nothing;

alter table public.loja_config enable row level security;
drop policy if exists loja_config_admin on public.loja_config;
create policy loja_config_admin on public.loja_config for all to authenticated using (public.is_admin()) with check (public.is_admin());
