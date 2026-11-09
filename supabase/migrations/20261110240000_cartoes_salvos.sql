-- Cartão de crédito salvo para a recorrência: o número do cartão NUNCA é guardado. Fica só o "token" que o Asaas devolve na
-- tokenização (só serve para cobrar pela conta da academia), a bandeira e os 4 últimos dígitos (para mostrar ao cliente).
-- O token não é legível por nenhum usuário logado: só o servidor (chave de serviço) lê.

create table if not exists public.cartoes_salvos (
  id uuid primary key default gen_random_uuid(),
  asaas_customer_id text not null,
  token text not null,
  brand text,
  last4 text check (last4 is null or last4 ~ '^[0-9]{4}$'),
  status text not null default 'ativo' check (status in ('ativo', 'recusado', 'removido')),
  -- IP do dispositivo de quem autorizou a cobrança recorrente (o Asaas exige o IP do pagador nas cobranças com token)
  remote_ip text,
  motivo_recusa text,
  autorizado_em timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cartoes_salvos_customer_idx on public.cartoes_salvos (asaas_customer_id);

alter table public.enrollments add column if not exists cartao_id uuid references public.cartoes_salvos (id) on delete set null;
create index if not exists enrollments_cartao_idx on public.enrollments (cartao_id) where cartao_id is not null;

alter table public.cartoes_salvos enable row level security;

-- Quem enxerga a matrícula (titular, dependente, administração) vê a situação do cartão dela, sem o token.
create policy cartoes_salvos_ver on public.cartoes_salvos
  for select to authenticated using (
    public.is_admin()
    or exists (select 1 from public.enrollments e where e.cartao_id = cartoes_salvos.id and public.can_view_student(e.student_id))
  );

revoke all on public.cartoes_salvos from anon, authenticated;
-- Só as colunas seguras: consultar `token` (ou `*`) é negado a qualquer usuário logado.
grant select (id, asaas_customer_id, brand, last4, status, motivo_recusa, autorizado_em, updated_at) on public.cartoes_salvos to authenticated;

create or replace function public.cartoes_salvos_atualizado()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists t_cartoes_salvos_upd on public.cartoes_salvos;
create trigger t_cartoes_salvos_upd before update on public.cartoes_salvos for each row execute function public.cartoes_salvos_atualizado();
revoke execute on function public.cartoes_salvos_atualizado() from public, anon, authenticated;

notify pgrst, 'reload schema';
