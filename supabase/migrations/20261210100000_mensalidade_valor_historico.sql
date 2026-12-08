-- Histórico financeiro das mudanças de VALOR de mensalidade (feitas pelo super admin na ficha do aluno).
-- Só cresce: gravado pelo servidor (service role) e lido pela administração. Sem FK em alterado_por/cobrança de propósito:
-- apagar um usuário ou uma cobrança não pode alterar nem apagar um registro financeiro.
create table if not exists public.mensalidade_valor_historico (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null,
  charge_id uuid,
  escopo text not null check (escopo in ('so_esta', 'esta_e_futuras')),
  valor_antigo numeric(12, 2) not null,
  valor_novo numeric(12, 2) not null check (valor_novo > 0),
  motivo text not null,
  alterado_por uuid not null,
  criado_em timestamptz not null default now()
);

create index if not exists mensalidade_valor_historico_matricula_idx on public.mensalidade_valor_historico (enrollment_id, criado_em desc);

alter table public.mensalidade_valor_historico enable row level security;
grant select on public.mensalidade_valor_historico to authenticated;
grant all on public.mensalidade_valor_historico to service_role;
drop policy if exists "mensalidade_valor_historico_admin_le" on public.mensalidade_valor_historico;
create policy "mensalidade_valor_historico_admin_le" on public.mensalidade_valor_historico for select to authenticated using (public.is_admin());

create or replace function public.mensalidade_valor_historico_imutavel() returns trigger language plpgsql as $$
begin
  raise exception 'O histórico de valores de mensalidade não pode ser alterado nem apagado.';
end;
$$;
drop trigger if exists mensalidade_valor_historico_imutavel on public.mensalidade_valor_historico;
create trigger mensalidade_valor_historico_imutavel before update or delete on public.mensalidade_valor_historico for each row execute function public.mensalidade_valor_historico_imutavel();
