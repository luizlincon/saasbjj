\timing on
do $$
declare a uuid; u uuid; c1 uuid; c2 uuid; pl uuid; pe uuid; st uuid; i int; j int;
  belts text[] := array['branca','azul','roxa','marrom','preta'];
begin
 for i in 1..100 loop
  a := saas_criar_academia('Academia Sim '||lpad(i::text,3,'0'), 'sim-'||lpad(i::text,3,'0'), 14);
  u := gen_random_uuid();
  insert into auth.users(id,email,raw_app_meta_data,email_confirmed_at) values (u,'dono'||i||'@sim.test', jsonb_build_object('academia_id',a), now());
  insert into user_roles(user_id,role) values (u,'admin'),(u,'admin_master');
  insert into plans(code,name,weekly_frequency,unlimited,academia_id) values ('mensal','Mensal',3,false,a) returning id into pl;
  insert into classes(name,weekdays,start_time,end_time,academia_id) values ('Tatame A',array[1,3,5]::int2[],'19:00','20:00',a) returning id into c1;
  insert into classes(name,weekdays,start_time,end_time,academia_id) values ('Tatame B',array[2,4]::int2[],'07:00','08:00',a) returning id into c2;
  for j in 1..50 loop
   insert into people(full_name,birth_date,cpf,email,phone,academia_id)
     values ('Aluno '||i||'-'||j, date '1995-01-01'+(j*37), public.cpf_sim(j), 'aluno'||i||'_'||j||'@sim.test','1199'||lpad((i*100+j)::text,7,'0'), a) returning id into pe;
   insert into students(full_name,birth_date,cpf,email,belt,status,people_id,academia_id)
     values ('Aluno '||i||'-'||j, date '1995-01-01'+(j*37), public.cpf_sim(j), 'aluno'||i||'_'||j||'@sim.test', belts[1+(j%5)]::belt_color, case when j%10=0 then 'inadimplente' else 'ativo' end::student_status, pe, a) returning id into st;
   insert into class_enrollments(class_id,student_id,academia_id) values (case when j%2=0 then c1 else c2 end, st, a);
   if j%3=0 then insert into attendance(student_id,class_id,attended_on,academia_id) values (st,c1,current_date-(j%20),a); end if;
  end loop;
 end loop;
end $$;
select count(*) academias from academias; select count(*) alunos from students; select count(*) turmas from classes;
