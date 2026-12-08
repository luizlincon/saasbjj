-- Afiliados, parte 2: a administração manda um CONVITE (link de uso único); a pessoa se cadastra sozinha, a administração aprova ou
-- recusa, e o afiliado acompanha cliques e compras num painel próprio, aberto por um link secreto (sem login).
-- Tudo é escrito só pelo servidor (service role); a administração lê pelo navegador (RLS).

-- 1) Situação do cadastro. Quem já existe (criado pela administração) continua aprovado.
alter table public.afiliados add column if not exists situacao text not null default 'aprovado';
alter table public.afiliados add column if not exists origem text not null default 'admin';
alter table public.afiliados add column if not exists token_painel text;
alter table public.afiliados add column if not exists motivo_recusa text;
alter table public.afiliados add column if not exists decidido_em timestamptz;
alter table public.afiliados add column if not exists decidido_por uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'afiliados_situacao_chk') then
    alter table public.afiliados add constraint afiliados_situacao_chk check (situacao in ('pendente', 'aprovado', 'recusado'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'afiliados_origem_chk') then
    alter table public.afiliados add constraint afiliados_origem_chk check (origem in ('admin', 'convite'));
  end if;
end $$;

-- Link secreto do painel do afiliado: 64 caracteres aleatórios (dois UUIDs sem hífen). Nunca é o código público do link de indicação.
update public.afiliados
   set token_painel = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
 where token_painel is null;
alter table public.afiliados alter column token_painel set default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
alter table public.afiliados alter column token_painel set not null;
create unique index if not exists afiliados_token_painel_uidx on public.afiliados (token_painel);

-- 2) Convites: o link que a administração envia. Uso único, vence em 14 dias, pode ser revogado.
create table if not exists public.afiliado_convites (
  id uuid primary key default gen_random_uuid(),
  token text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  nota text,
  percentual numeric(5,2) not null default 10 check (percentual > 0 and percentual <= 100),
  criado_por uuid,
  expira_em timestamptz not null default (now() + interval '14 days'),
  usado_em timestamptz,
  revogado_em timestamptz,
  afiliado_id uuid references public.afiliados (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists afiliado_convites_token_uidx on public.afiliado_convites (token);

-- 3) Cliques no link de indicação: uma linha por visitante por dia (o mesmo aparelho voltando no dia não conta de novo).
create table if not exists public.afiliado_cliques (
  id uuid primary key default gen_random_uuid(),
  afiliado_id uuid not null references public.afiliados (id) on delete restrict,
  visitante text not null check (char_length(visitante) between 8 and 64),
  dia date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  created_at timestamptz not null default now()
);
create unique index if not exists afiliado_cliques_unico_uidx on public.afiliado_cliques (afiliado_id, visitante, dia);
create index if not exists afiliado_cliques_afiliado_idx on public.afiliado_cliques (afiliado_id);

-- Resumo dos cliques: pessoas (visitantes diferentes) e visitas (dias de visita). `_afiliado` nulo = todos.
create or replace function public.afiliado_cliques_resumo(_afiliado uuid default null)
returns table (out_afiliado_id uuid, out_pessoas bigint, out_visitas bigint)
language sql security definer set search_path = public as $$
  select c.afiliado_id, count(distinct c.visitante), count(*)
    from public.afiliado_cliques c
   where _afiliado is null or c.afiliado_id = _afiliado
   group by c.afiliado_id;
$$;
revoke all on function public.afiliado_cliques_resumo(uuid) from public, anon, authenticated;
grant execute on function public.afiliado_cliques_resumo(uuid) to service_role;

do $$
declare t text;
begin
  foreach t in array array['afiliado_convites', 'afiliado_cliques'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists "%s_admin_le" on public.%I', t, t);
    execute format('create policy "%s_admin_le" on public.%I for select to authenticated using (public.is_admin())', t, t);
  end loop;
end $$;
