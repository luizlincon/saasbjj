-- Chaves de liga/desliga dos avisos (tela /avisos). Uma linha por chave (tipo de aviso da fila ou aviso direto ao dono).
-- Sem linha = ligada (comportamento de sempre). Só o servidor escreve; a administração pode ler e escrever pela RLS.

create table if not exists public.avisos_chaves (
  chave text primary key,
  ligado boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.avisos_chaves enable row level security;
drop policy if exists avisos_chaves_admin on public.avisos_chaves;
create policy avisos_chaves_admin on public.avisos_chaves for all to authenticated using (public.is_admin()) with check (public.is_admin());
