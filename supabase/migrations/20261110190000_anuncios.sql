-- Anúncios da Progressive: faixa no rodapé do sistema, só para quem está logado.
-- A administração cria e controla; cada perfil lê apenas o que se aplica a ele, dentro do período.

create table if not exists public.anuncios (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 3 and 80),
  texto text not null check (char_length(texto) between 3 and 240),
  imagem_url text check (imagem_url is null or (imagem_url ~ '^https://[^\s]+$' and char_length(imagem_url) <= 500)),
  link_url text check (link_url is null or (link_url ~ '^https://[^\s]+$' and char_length(link_url) <= 500)),
  rotulo_link text check (rotulo_link is null or char_length(rotulo_link) between 2 and 30),
  publico text not null default 'todos' check (publico in ('todos', 'alunos', 'equipe')),
  inicio timestamptz,
  fim timestamptz,
  ativo boolean not null default true,
  ordem integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fim is null or inicio is null or fim > inicio)
);

create index if not exists anuncios_ativos_idx on public.anuncios (ativo, ordem, created_at desc);

alter table public.anuncios enable row level security;

-- Administração: tudo.
create policy anuncios_admin on public.anuncios
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Logado: só o que está ativo, no período e dirigido ao perfil dele. Visitante não tem acesso nenhum.
create policy anuncios_ver on public.anuncios
  for select to authenticated
  using (
    ativo
    and (inicio is null or inicio <= now())
    and (fim is null or fim >= now())
    and (
      publico = 'todos'
      or (publico = 'equipe' and (public.is_admin() or public.has_role(auth.uid(), 'teacher'::public.app_role)))
      or (publico = 'alunos' and public.has_role(auth.uid(), 'student'::public.app_role))
    )
  );

create trigger t_anuncios_updated before update on public.anuncios
  for each row execute function public.update_updated_at_column();

revoke all on public.anuncios from anon;
grant select, insert, update, delete on public.anuncios to authenticated;

notify pgrst, 'reload schema';
