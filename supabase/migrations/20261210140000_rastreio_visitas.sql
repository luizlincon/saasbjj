-- Funil de tráfego pago, topo: uma linha por visitante por dia que CHEGOU por um link com UTM ou clique de anúncio (fbclid).
-- O mesmo aparelho voltando no dia não conta de novo. Escrita só pelo servidor; a administração lê pelo navegador (RLS).
create table if not exists public.rastreio_visitas (
  id uuid primary key default gen_random_uuid(),
  visitante text not null check (char_length(visitante) between 8 and 64),
  dia date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  veio_de_anuncio boolean not null default false,
  pagina text,
  created_at timestamptz not null default now()
);
create unique index if not exists rastreio_visitas_unico_uidx on public.rastreio_visitas (visitante, dia);
create index if not exists rastreio_visitas_dia_idx on public.rastreio_visitas (dia desc);
create index if not exists rastreio_visitas_campanha_idx on public.rastreio_visitas (utm_campaign);

alter table public.rastreio_visitas enable row level security;
grant select on public.rastreio_visitas to authenticated;
grant all on public.rastreio_visitas to service_role;
drop policy if exists "rastreio_visitas_admin_le" on public.rastreio_visitas;
create policy "rastreio_visitas_admin_le" on public.rastreio_visitas for select to authenticated using (public.is_admin());
