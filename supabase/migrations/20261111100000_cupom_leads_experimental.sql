-- 1) Cupom de desconto da matrícula (vale só na PRIMEIRA mensalidade), 2) leads (cadastro que não foi pago, aula experimental),
-- 3) aula experimental e seus avisos de WhatsApp.
-- Tudo é escrito só pelo servidor (service role); a administração lê. Visitantes nunca leem nada daqui.

-- ======================================================= 1) CUPONS =======================================================
create table if not exists public.cupons (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  descricao text,
  tipo text not null check (tipo in ('percentual', 'valor')),
  valor numeric(10,2) not null check (valor > 0),
  ativo boolean not null default true,
  validade_ate date,
  limite_usos integer check (limite_usos is null or limite_usos > 0),
  usos integer not null default 0 check (usos >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cupons_percentual_max check (tipo <> 'percentual' or valor <= 100)
);
create unique index if not exists cupons_codigo_uidx on public.cupons (upper(codigo));

create table if not exists public.cupom_usos (
  id uuid primary key default gen_random_uuid(),
  cupom_id uuid not null references public.cupons (id) on delete cascade,
  enrollment_id uuid references public.enrollments (id) on delete set null,
  cpf text not null,
  valor_desconto numeric(10,2) not null check (valor_desconto >= 0),
  created_at timestamptz not null default now()
);
-- Uma pessoa (CPF do pagador) usa o mesmo cupom uma vez só.
create unique index if not exists cupom_usos_cupom_cpf_uidx on public.cupom_usos (cupom_id, cpf);

-- Reserva atômica de uma vaga do cupom (dois cadastros ao mesmo tempo nunca passam do limite).
create or replace function public.reservar_cupom(_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.cupons c set usos = c.usos + 1, updated_at = now()
   where c.id = _id and c.ativo and (c.limite_usos is null or c.usos < c.limite_usos)
     and (c.validade_ate is null or c.validade_ate >= (now() at time zone 'America/Sao_Paulo')::date);
  get diagnostics n = row_count;
  return n = 1;
end $$;
create or replace function public.devolver_cupom(_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.cupons set usos = greatest(usos - 1, 0), updated_at = now() where id = _id;
$$;
revoke all on function public.reservar_cupom(uuid), public.devolver_cupom(uuid) from public, anon, authenticated;
grant execute on function public.reservar_cupom(uuid), public.devolver_cupom(uuid) to service_role;

alter table public.cupons enable row level security;
alter table public.cupom_usos enable row level security;
create policy cupons_admin on public.cupons for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cupom_usos_admin_ler on public.cupom_usos for select to authenticated using (public.is_admin());
revoke all on public.cupons, public.cupom_usos from anon;
grant select, insert, update, delete on public.cupons to authenticated;
grant select on public.cupom_usos to authenticated;
grant all on public.cupons, public.cupom_usos to service_role;

-- ================================================== 2) AULA EXPERIMENTAL ==================================================
create table if not exists public.aulas_experimentais (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  data date not null,
  para_kids boolean not null default false,
  aluno_nome text not null,
  idade smallint check (idade is null or (idade between 3 and 99)),
  contato_nome text not null,
  telefone text not null,
  email text,
  status text not null default 'agendada' check (status in ('agendada', 'compareceu', 'faltou', 'cancelada', 'matriculou')),
  consentimento_em timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists aulas_exp_data_idx on public.aulas_experimentais (data, class_id);
-- Mesma pessoa não marca a mesma aula duas vezes.
create unique index if not exists aulas_exp_uma_por_telefone_uidx on public.aulas_experimentais (class_id, data, telefone, aluno_nome) where status = 'agendada';

alter table public.aulas_experimentais enable row level security;
create policy aulas_exp_admin on public.aulas_experimentais for select to authenticated using (public.is_admin());
create policy aulas_exp_professor on public.aulas_experimentais for select to authenticated using (
  exists (select 1 from public.classes c where c.id = aulas_experimentais.class_id and c.teacher_id is not null and c.teacher_id = public.current_teacher_id())
);
revoke all on public.aulas_experimentais from anon;
grant select on public.aulas_experimentais to authenticated;
grant all on public.aulas_experimentais to service_role;

-- ======================================================== 3) LEADS ========================================================
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  origem text not null check (origem in ('cadastro_incompleto', 'aula_experimental')),
  nome text not null,
  telefone text,
  email text,
  detalhe text,
  enrollment_id uuid references public.enrollments (id) on delete set null,
  experimental_id uuid references public.aulas_experimentais (id) on delete set null,
  status text not null default 'novo' check (status in ('novo', 'contatado', 'convertido', 'descartado')),
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists leads_enrollment_uidx on public.leads (enrollment_id) where enrollment_id is not null;
create unique index if not exists leads_experimental_uidx on public.leads (experimental_id) where experimental_id is not null;
create index if not exists leads_status_idx on public.leads (status, created_at desc);

alter table public.leads enable row level security;
create policy leads_admin on public.leads for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.leads from anon;
grant select, update on public.leads to authenticated;
grant all on public.leads to service_role;

-- ========================================== 4) AVISOS (fila notificacoes) ==========================================
alter table public.notificacoes drop constraint if exists notificacoes_tipo_check;
alter table public.notificacoes add constraint notificacoes_tipo_check check (tipo in (
  'lembrete_vespera', 'vencimento', 'atraso', 'aviso_professor_atraso', 'matricula_confirmada', 'cobranca_avulsa', 'graduacao', 'ausencia',
  'experimental_agendada', 'experimental_professor', 'experimental_lembrete', 'experimental_lembrete_professor', 'experimental_pos'
));
alter table public.notificacoes drop constraint if exists notificacoes_destinatario_tipo_check;
alter table public.notificacoes add constraint notificacoes_destinatario_tipo_check check (destinatario_tipo in ('aluno', 'responsavel', 'professor', 'admin', 'lead'));
alter table public.notificacoes add column if not exists experimental_id uuid references public.aulas_experimentais (id) on delete set null;
create index if not exists notificacoes_experimental_idx on public.notificacoes (experimental_id) where experimental_id is not null;

-- Modelos (editáveis na tela de WhatsApp). DO NOTHING: não sobrescreve texto já editado.
insert into public.whatsapp_templates (key, name, body) values
  ('experimental_agendada', 'Aula experimental: agendada',
   'Olá, {{nome}}! Sua aula experimental na Progressive Checkmat está agendada para {{aluno}}: {{turma}}, {{data}} às {{hora}}. Local: {{endereco}}. O que vestir: se tiver kimono, venha de kimono; se não tiver, use roupa de academia ou de futebol (camiseta e bermuda ou calça de moletom, sem zíper nem botões). Chegue 10 minutos antes e traga uma garrafinha de água. Até lá!'),
  ('experimental_professor', 'Aula experimental: aviso ao professor',
   'Aula experimental agendada: {{aluno}} ({{tipo}}) na turma {{turma}}, {{data}} às {{hora}}. Contato: {{contato}} ({{telefone}}).'),
  ('experimental_lembrete', 'Aula experimental: 1h antes',
   'Olá, {{nome}}! A aula experimental de {{aluno}} começa em 1 hora ({{hora}}), na turma {{turma}}. Lembrete: kimono, ou roupa de academia/futebol sem zíper. Estamos te esperando!'),
  ('experimental_lembrete_professor', 'Aula experimental: lembrete ao professor',
   'Daqui a 1 hora: aula experimental de {{aluno}} ({{tipo}}) na turma {{turma}}, às {{hora}}.'),
  ('experimental_pos', 'Aula experimental: dia seguinte',
   'Olá, {{nome}}! Como foi a aula experimental de {{aluno}}? Esperamos que tenha gostado! Se quiser continuar treinando com a gente, é só se matricular por aqui: {{link_matricula}}. Qualquer dúvida, responda esta mensagem.')
on conflict (key) do nothing;

notify pgrst, 'reload schema';
