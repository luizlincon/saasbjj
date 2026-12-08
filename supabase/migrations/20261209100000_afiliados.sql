-- Programa de afiliados: a administração cadastra o afiliado, ele ganha um link (/matricula?ref=CODIGO) e recebe uma porcentagem
-- (padrão 10%) da 1ª MENSALIDADE paga de cada pessoa nova que se matricular por esse link.
-- Tudo é escrito só pelo servidor (service role); a administração lê. O afiliado não tem login: quem paga a comissão é a administração (Pix, fora do sistema).

create table if not exists public.afiliados (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 2 and 120),
  cpf text not null check (cpf ~ '^[0-9]{11}$'),
  telefone text check (telefone is null or telefone ~ '^[0-9]{10,13}$'),
  email text,
  pix_tipo text check (pix_tipo is null or pix_tipo in ('CPF', 'CNPJ', 'EMAIL', 'PHONE', 'EVP')),
  pix_chave text,
  codigo text not null check (codigo ~ '^[A-Z0-9]{4,12}$'),
  percentual numeric(5,2) not null default 10 check (percentual > 0 and percentual <= 100),
  ativo boolean not null default true,
  observacao text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists afiliados_codigo_uidx on public.afiliados (codigo);
create unique index if not exists afiliados_cpf_uidx on public.afiliados (cpf);

-- Cada pagamento de comissão feito ao afiliado (um Pix pode quitar várias indicações).
create table if not exists public.afiliado_pagamentos (
  id uuid primary key default gen_random_uuid(),
  afiliado_id uuid not null references public.afiliados (id) on delete restrict,
  valor numeric(12,2) not null check (valor > 0),
  pago_em date not null,
  observacao text,
  criado_por uuid,
  created_at timestamptz not null default now()
);

-- Uma indicação por ALUNO, para sempre (UNIQUE em student_id): ninguém é indicado duas vezes nem por dois afiliados.
-- aguardando = matriculou, ainda não pagou a 1ª mensalidade; liberada = pagou, comissão a pagar; paga = comissão paga ao afiliado;
-- cancelada = não vale (estorno antes do pagamento, cancelamento manual); revisar = o aluno estornou DEPOIS de a comissão ser paga.
create table if not exists public.afiliado_indicacoes (
  id uuid primary key default gen_random_uuid(),
  afiliado_id uuid not null references public.afiliados (id) on delete restrict,
  -- `set null` (e não cascade): apagar um aluno nunca pode apagar o histórico do que foi pago ao afiliado.
  student_id uuid references public.students (id) on delete set null,
  enrollment_id uuid references public.enrollments (id) on delete set null,
  charge_id uuid references public.charges (id) on delete set null,
  status text not null default 'aguardando' check (status in ('aguardando', 'liberada', 'paga', 'cancelada', 'revisar')),
  percentual numeric(5,2) not null check (percentual > 0 and percentual <= 100),
  base numeric(12,2) check (base is null or base >= 0),
  valor_comissao numeric(12,2) check (valor_comissao is null or valor_comissao >= 0),
  charge_liberadora_id uuid references public.charges (id) on delete set null,
  liberada_em timestamptz,
  paga_em date,
  pagamento_id uuid references public.afiliado_pagamentos (id) on delete set null,
  motivo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists afiliado_indicacoes_aluno_uidx on public.afiliado_indicacoes (student_id);
create index if not exists afiliado_indicacoes_afiliado_idx on public.afiliado_indicacoes (afiliado_id, status);
create index if not exists afiliado_indicacoes_matricula_idx on public.afiliado_indicacoes (enrollment_id);

-- Paga as comissões LIBERADAS escolhidas, tudo ou nada: trava as linhas, confere que são deste afiliado e estão liberadas
-- e grava o pagamento + a baixa na mesma transação (clique duplo ou dois administradores nunca pagam duas vezes).
create or replace function public.pagar_comissoes(_afiliado uuid, _ids uuid[], _pago_em date, _obs text, _por uuid)
returns table (out_pagamento_id uuid, out_valor numeric, out_quantidade integer)
language plpgsql security definer set search_path = public as $$
declare
  _n integer;
  _total numeric(12,2);
  _pag uuid;
begin
  if _ids is null or array_length(_ids, 1) is null then raise exception 'nenhuma_indicacao'; end if;
  -- Trava as linhas primeiro (o Postgres não aceita FOR UPDATE junto com count/sum) e só depois conta e soma.
  perform 1 from public.afiliado_indicacoes i
   where i.id = any(_ids) and i.afiliado_id = _afiliado and i.status = 'liberada' for update;
  select count(*), coalesce(sum(i.valor_comissao), 0) into _n, _total
    from public.afiliado_indicacoes i
   where i.id = any(_ids) and i.afiliado_id = _afiliado and i.status = 'liberada';
  if _n <> array_length(_ids, 1) then raise exception 'indicacoes_invalidas'; end if;
  if _total <= 0 then raise exception 'valor_zero'; end if;
  insert into public.afiliado_pagamentos (afiliado_id, valor, pago_em, observacao, criado_por)
    values (_afiliado, _total, _pago_em, nullif(trim(_obs), ''), _por) returning id into _pag;
  update public.afiliado_indicacoes
     set status = 'paga', paga_em = _pago_em, pagamento_id = _pag, updated_at = now()
   where id = any(_ids) and afiliado_id = _afiliado and status = 'liberada';
  return query select _pag, _total, _n;
end $$;
revoke all on function public.pagar_comissoes(uuid, uuid[], date, text, uuid) from public, anon, authenticated;
grant execute on function public.pagar_comissoes(uuid, uuid[], date, text, uuid) to service_role;

do $$
declare t text;
begin
  foreach t in array array['afiliados', 'afiliado_pagamentos', 'afiliado_indicacoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists "%s_admin_le" on public.%I', t, t);
    execute format('create policy "%s_admin_le" on public.%I for select to authenticated using (public.is_admin())', t, t);
  end loop;
end $$;
