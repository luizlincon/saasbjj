-- Desconto interno na matrícula (só a administração define, pela ficha do aluno).
-- `enrollments.monthly_amount` continua sendo o valor COBRADO por mês (já com o desconto); `desconto_mensal` guarda quanto foi abatido
-- do valor cheio, para a renovação de ciclo (semestral/anual -> mensal) manter o desconto e para a ficha mostrar "de R$ X por R$ Y".
-- Cheio = monthly_amount + desconto_mensal. Quem define e quando fica registrado (desconto_por/desconto_em); motivo é opcional.

alter table public.enrollments add column if not exists desconto_mensal numeric(10,2) not null default 0 check (desconto_mensal >= 0);
alter table public.enrollments add column if not exists desconto_motivo text check (desconto_motivo is null or char_length(desconto_motivo) <= 200);
alter table public.enrollments add column if not exists desconto_por uuid;
alter table public.enrollments add column if not exists desconto_em timestamptz;
