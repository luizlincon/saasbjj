-- Cupom: quantas vezes o MESMO CPF pode usar (antes era sempre 1; ex.: mãe com 2 filhos no cadastro interno).
-- Padrão 1 = comportamento de sempre. Nada muda para os cupons que já existem.
-- Aplicar ANTES do deploy.

alter table public.cupons
  add column if not exists max_usos_por_cpf integer not null default 1;
alter table public.cupons
  drop constraint if exists cupons_max_usos_por_cpf_check;
alter table public.cupons
  add constraint cupons_max_usos_por_cpf_check check (max_usos_por_cpf between 1 and 10);

-- Cada uso do mesmo CPF ganha um número (1, 2, ...). O índice único passa a ser (cupom, cpf, número):
-- o banco continua sendo quem impede passar do limite, mesmo com dois cadastros ao mesmo tempo.
alter table public.cupom_usos
  add column if not exists uso_numero integer not null default 1;
drop index if exists public.cupom_usos_cupom_cpf_uidx;
create unique index if not exists cupom_usos_cupom_cpf_numero_uidx on public.cupom_usos (cupom_id, cpf, uso_numero);
