-- Simulacao operacional: 100 academias x 100 tentativas de aluno (planos 10/25/50/ilimitado).
-- Matricula + 12 cobrancas por aluno, pagamentos, alteracao de matricula, cancelamento, reuso de vaga,
-- reativacao com academia cheia e escrita em conta suspensa/cancelada. Roda em banco DESCARTAVEL.
-- Pre-requisito: 01-shim-supabase.sql, todas as migrations e 02-cpf.sql aplicados (ver LEIA-ME.md).
\pset pager off
\timing on
drop table if exists sim_chk; create table sim_chk(teste text, ok boolean, detalhe text);
drop table if exists sim_acad; create table sim_acad(i int primary key, id uuid, plano text, limite int, aceitos int default 0, bloqueados int default 0);

-- 1) Academias, assinaturas e 100 tentativas de aluno em cada uma.
do $$
declare a uuid; u uuid; pl uuid; st uuid; pe uuid; i int; j int; lim int; plano text;
  planos text[] := array['inicial','star','pro','ilimitado'];
  lims int[] := array[10,25,50,null];
  belts text[] := array['branca','azul','roxa','marrom','preta'];
  ok int; bl int;
begin
 for i in 1..100 loop
  a := saas_criar_academia('Academia Op '||lpad(i::text,3,'0'), 'op-'||lpad(i::text,3,'0'), 14);
  plano := planos[1+(i%4)]; lim := lims[1+(i%4)];
  insert into academia_assinaturas(academia_id, plano_codigo) values (a, plano);
  update academias set status='ativa' where id=a;
  u := gen_random_uuid();
  insert into auth.users(id,email,raw_app_meta_data,email_confirmed_at) values (u,'op'||i||'@sim.test', jsonb_build_object('academia_id',a), now());
  insert into user_roles(user_id,role) values (u,'admin'),(u,'admin_master');
  insert into plans(code,name,weekly_frequency,unlimited,academia_id) values ('mensal','Mensal',3,false,a) returning id into pl;
  insert into plan_prices(plan_id,cycle,months,monthly_amount,total_amount,academia_id) values (pl,'mensal',1,150,150,a);
  ok := 0; bl := 0;
  for j in 1..100 loop
   begin
    insert into people(full_name,birth_date,cpf,email,phone,academia_id)
      values ('Aluno '||i||'-'||j, date '1990-01-01'+(j*53), public.cpf_sim(j), 'op'||i||'_'||j||'@sim.test','1198'||lpad((i*1000+j)::text,7,'0'), a) returning id into pe;
    insert into students(full_name,birth_date,cpf,email,belt,status,people_id,academia_id)
      values ('Aluno '||i||'-'||j, date '1990-01-01'+(j*53), public.cpf_sim(j), 'op'||i||'_'||j||'@sim.test', belts[1+(j%5)]::belt_color, 'ativo', pe, a) returning id into st;
    ok := ok + 1;
   exception when others then
    if sqlerrm like '%limite_alunos_plano%' then bl := bl + 1; else raise; end if;
   end;
  end loop;
  insert into sim_acad values (i, a, plano, lim, ok, bl);
 end loop;
end $$;

-- 2) Matricula (mensal, ativa) + 12 cobrancas por aluno; 3 primeiras pagas.
insert into enrollments(student_id, plan_id, cycle, due_day, monthly_amount, signup_fee, start_date, status, academia_id)
select s.id, (select id from plans p where p.academia_id=s.academia_id and p.code='mensal'), 'mensal', 5 + (row_number() over (partition by s.academia_id order by s.full_name)) % 20,
       150, 0, current_date - 90, 'ativa', s.academia_id
from students s where s.academia_id in (select id from sim_acad);

insert into charges(student_id, enrollment_id, amount, due_date, status, paid_at, paid_amount, description, origin, academia_id)
select e.student_id, e.id, 150, (date_trunc('month', current_date - interval '3 months') + (g||' months')::interval + ((e.due_day-1)||' days')::interval)::date,
       case when g < 3 then 'pago' else 'pendente' end::charge_status,
       case when g < 3 then now() - interval '30 days' end, case when g < 3 then 150 end,
       'Mensalidade '||(g+1), 'admin', e.academia_id
from enrollments e, generate_series(0,11) g where e.academia_id in (select id from sim_acad);

-- 3) Alteracao de matricula: 1 em cada 5 muda valor e vencimento; cobrancas em aberto acompanham.
with alvo as (
  select e.id, row_number() over (partition by e.academia_id order by e.id) rn from enrollments e where e.academia_id in (select id from sim_acad)
), alt as (
  update enrollments e set monthly_amount = 170, due_day = (e.due_day % 25) + 1 from alvo where alvo.id = e.id and alvo.rn % 5 = 0 returning e.id
)
update charges c set amount = 170 from alt where c.enrollment_id = alt.id and c.status = 'pendente';

-- 4) Cancelamento: 1 em cada 7 (matricula cancelada, abertas canceladas, aluno inativo => libera vaga).
create temp table cancelados as
select id as enrollment_id, student_id, academia_id from (
  select e.id, e.student_id, e.academia_id, row_number() over (partition by e.academia_id order by e.id desc) rn
  from enrollments e where e.academia_id in (select id from sim_acad)) x where rn % 7 = 0;
update enrollments e set status='cancelada', end_date=current_date from cancelados c where c.enrollment_id=e.id;
update charges ch set status='cancelado' from cancelados c where ch.enrollment_id=c.enrollment_id and ch.status in ('pendente','vencido');
update students s set status='inativo' from cancelados c where c.student_id=s.id;

-- 5) Reuso de vaga: academias que estavam cheias aceitam novos alunos ate o limite e recusam o excedente.
create temp table reuso(i int, tentativas int, aceitos int, bloqueados int);
do $$
declare r record; j int; ok int; bl int; pe uuid;
begin
 for r in select * from sim_acad where limite is not null and aceitos = limite loop
  ok := 0; bl := 0;
  for j in 101..(100 + (select count(*) from cancelados where academia_id = r.id) + 3) loop
   begin
    insert into people(full_name,birth_date,cpf,email,phone,academia_id) values ('Novo '||r.i||'-'||j, date '1985-01-01'+j, public.cpf_sim(j), 'novo'||r.i||'_'||j||'@sim.test','1197'||lpad((r.i*1000+j)::text,7,'0'), r.id) returning id into pe;
    insert into students(full_name,birth_date,cpf,email,belt,status,people_id,academia_id) values ('Novo '||r.i||'-'||j, date '1985-01-01'+j, public.cpf_sim(j), 'novo'||r.i||'_'||j||'@sim.test','branca','ativo',pe,r.id);
    ok := ok + 1;
   exception when others then
    if sqlerrm like '%limite_alunos_plano%' then bl := bl + 1; else raise; end if;
   end;
  end loop;
  insert into reuso values (r.i, ok + bl, ok, bl);
 end loop;
end $$;

-- 6) Reativacao: aluno cancelado volta a 'ativo' so se houver vaga.
create temp table reativ(i int, tentativas int, aceitos int, bloqueados int);
do $$
declare r record; c record; ok int; bl int;
begin
 for r in select * from sim_acad where limite is not null loop
  ok := 0; bl := 0;
  for c in select student_id from cancelados where academia_id = r.id loop
   begin update students set status='ativo' where id = c.student_id; ok := ok + 1;
   exception when others then if sqlerrm like '%limite_alunos_plano%' then bl := bl + 1; else raise; end if; end;
  end loop;
  insert into reativ values (r.i, ok + bl, ok, bl);
 end loop;
end $$;

-- 7) Escrita em conta suspensa/cancelada: dono nao grava (RLS), mas ainda le.
update academias set status='suspensa' where id in (select id from sim_acad where i between 96 and 98);
update academias set status='cancelada' where id in (select id from sim_acad where i between 99 and 100);
create temp table susp(i int, status text, escreveu boolean, leu int, erro text);
grant all on susp to authenticated;
do $$
declare r record; v int; err text; esc boolean;
begin
 for r in select s.i, s.id, a.status from sim_acad s join academias a on a.id=s.id where s.i between 96 and 100 loop
  perform set_config('request.jwt.claims', (select json_build_object('sub',id,'role','authenticated')::text from auth.users where email='op'||r.i||'@sim.test'), true);
  execute 'set local role authenticated';
  esc := false; err := null;
  begin insert into classes(name,start_time) values ('Turma pos-suspensao','10:00'); esc := true;
  exception when others then err := sqlstate||' '||sqlerrm; end;
  select count(*) into v from students;
  execute 'reset role';
  insert into susp values (r.i, r.status, esc, v, err);
 end loop;
end $$;

-- 8) Invariantes.
insert into sim_chk select 'aceitos = min(100, limite do plano), por academia', count(*)=0,
  coalesce(string_agg('acad '||i||' plano '||plano||' aceitos '||aceitos, '; '),'todas corretas')
  from sim_acad where aceitos <> least(100, coalesce(limite, 100));
insert into sim_chk select 'excedente do plano foi recusado (bloqueados = 100 - aceitos)', count(*)=0, 'violacoes: '||count(*)
  from sim_acad where bloqueados <> 100 - aceitos;
insert into sim_chk select 'ocupantes nunca passam do limite (final)', count(*)=0, coalesce(string_agg('acad '||sa.i||': '||o||'/'||sa.limite, '; '),'ok')
  from sim_acad sa cross join lateral (select saas_contar_ocupantes(sa.id) o) x where sa.limite is not null and o > sa.limite;
insert into sim_chk select 'reuso de vaga: so entra o que foi liberado', count(*)=0, coalesce(string_agg('acad '||r.i||' aceitos '||r.aceitos||' liberados '||(select count(*) from cancelados c join sim_acad s on s.id=c.academia_id where s.i=r.i), '; '),'ok')
  from reuso r where r.aceitos <> (select count(*) from cancelados c join sim_acad s on s.id=c.academia_id where s.i=r.i);
insert into sim_chk select 'reuso de vaga: excedente recusado', coalesce(bool_and(bloqueados >= 3), true), 'academias testadas: '||count(*) from reuso;
insert into sim_chk select 'reativacao com academia cheia e recusada', coalesce(bool_and(rv.aceitos = 0), true), 'academias cheias: '||count(*)||', reativados indevidos: '||coalesce(sum(rv.aceitos),0)
  from reativ rv join sim_acad s on s.i=rv.i where s.limite is not null and s.aceitos = s.limite;
insert into sim_chk select 'cancelada sem cobranca em aberto', count(*)=0, 'cobrancas abertas em matricula cancelada: '||count(*)
  from charges c join enrollments e on e.id=c.enrollment_id where e.status='cancelada' and c.status in ('pendente','vencido');
insert into sim_chk select 'cobrancas pagas intactas apos cancelamento', count(*)=0, 'pagas alteradas: '||count(*)
  from charges where status='pago' and paid_amount <> 150;
insert into sim_chk select 'cobranca na mesma academia do aluno', count(*)=0, 'divergentes: '||count(*)
  from charges c join students s on s.id=c.student_id where c.academia_id <> s.academia_id;
insert into sim_chk select 'matricula na mesma academia do aluno', count(*)=0, 'divergentes: '||count(*)
  from enrollments e join students s on s.id=e.student_id where e.academia_id <> s.academia_id;
insert into sim_chk select 'alteracao propagou valor novo as abertas', count(*)=0, 'abertas com valor antigo em matricula alterada: '||count(*)
  from charges c join enrollments e on e.id=c.enrollment_id where e.monthly_amount=170 and c.status='pendente' and c.amount<>170;
insert into sim_chk select 'conta suspensa/cancelada nao grava', coalesce(bool_and(not escreveu), false), (select string_agg(i||':'||status||' escreveu='||escreveu, '; ') from susp) from susp;
insert into sim_chk select 'conta suspensa/cancelada ainda le os proprios dados', coalesce(bool_and(leu > 0), false), (select string_agg(i||' leu '||leu, '; ') from susp) from susp;

select 'academias' k, count(*) v from academias where slug like 'op-%' union all
select 'alunos aceitos', count(*) from students where academia_id in (select id from sim_acad) union all
select 'alunos recusados (limite)', sum(bloqueados) from sim_acad union all
select 'matriculas', count(*) from enrollments where academia_id in (select id from sim_acad) union all
select '  canceladas', count(*) from enrollments where status='cancelada' and academia_id in (select id from sim_acad) union all
select 'cobrancas', count(*) from charges where academia_id in (select id from sim_acad) union all
select '  pagas', count(*) from charges where status='pago' and academia_id in (select id from sim_acad) union all
select '  canceladas', count(*) from charges where status='cancelado' and academia_id in (select id from sim_acad);
select plano, count(*) academias, sum(aceitos) aceitos, sum(bloqueados) recusados from sim_acad group by plano order by 1;
select case when ok then 'OK    ' else 'FALHA ' end r, teste, detalhe from sim_chk order by ok, teste;
