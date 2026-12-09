-- Tráfego pago: de onde veio cada matrícula / aula experimental (cliques de anúncio, UTM e ids do navegador) e quais eventos de
-- conversão já foram mandados ao Meta. Escrita só pelo servidor (service role); a administração lê pelo navegador (RLS).
create table if not exists public.rastreio_atribuicoes (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid references public.enrollments (id) on delete cascade,
  experimental_id uuid references public.aulas_experimentais (id) on delete cascade,
  student_id uuid references public.students (id) on delete set null,
  fbp text,
  fbc text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  pagina text,
  ip text,
  user_agent text,
  evento_lead_em timestamptz,
  evento_checkout_em timestamptz,
  evento_compra_em timestamptz,
  created_at timestamptz not null default now(),
  constraint rastreio_atribuicoes_um_alvo check (num_nonnulls(enrollment_id, experimental_id) = 1)
);

-- Um registro por matrícula e um por aula experimental: reenviar o formulário nunca duplica nem reenvia evento.
create unique index if not exists rastreio_atribuicoes_matricula_uidx on public.rastreio_atribuicoes (enrollment_id) where enrollment_id is not null;
create unique index if not exists rastreio_atribuicoes_experimental_uidx on public.rastreio_atribuicoes (experimental_id) where experimental_id is not null;
create index if not exists rastreio_atribuicoes_campanha_idx on public.rastreio_atribuicoes (utm_campaign);
create index if not exists rastreio_atribuicoes_created_idx on public.rastreio_atribuicoes (created_at desc);

alter table public.rastreio_atribuicoes enable row level security;
grant select on public.rastreio_atribuicoes to authenticated;
grant all on public.rastreio_atribuicoes to service_role;
drop policy if exists "rastreio_atribuicoes_admin_le" on public.rastreio_atribuicoes;
create policy "rastreio_atribuicoes_admin_le" on public.rastreio_atribuicoes for select to authenticated using (public.is_admin());
