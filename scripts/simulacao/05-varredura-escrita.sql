\pset pager off
begin;
create temp table res(teste text, resultado text); grant all on res to authenticated, anon;
create temp table alvo as select s.id alvo, s.academia_id acad_b from students s where s.academia_id=(select id from academias where slug='sim-002') limit 1;
grant select on alvo to authenticated;
select set_config('request.jwt.claims', (select json_build_object('sub',id,'role','authenticated')::text from auth.users where email='dono1@sim.test'), true);
set local role authenticated;
do $$ declare n int; a uuid; b uuid; mine uuid; v bigint; begin
 select acad_b, alvo into b, a from alvo;
 mine := academia_atual();
 insert into res values('controle: uid presente', case when auth.uid() is not null then 'OK' else 'FALHA' end);
 select count(*) into v from students; insert into res values('controle: dono1 ve os proprios alunos', case when v=50 then 'OK (50)' else 'FALHA ('||v||')' end);
 select count(*) into v from students where academia_id=b; insert into res values('leitura: alunos da academia 2', case when v=0 then 'OK (0)' else 'FALHA ('||v||')' end);
 select count(*) into v from academias; insert into res values('leitura: academias visiveis', case when v=1 then 'OK (1)' else 'ATENCAO ('||v||')' end);
 update students set full_name='HACK' where id=a; get diagnostics n=row_count; insert into res values('update aluno alheio', case when n=0 then 'OK bloqueado' else 'FALHA '||n end);
 delete from students where id=a; get diagnostics n=row_count; insert into res values('delete aluno alheio', case when n=0 then 'OK bloqueado' else 'FALHA '||n end);
 begin insert into classes(name,start_time,academia_id) values ('Invasora','10:00',b); insert into res values('insert turma na academia 2','FALHA: inseriu'); exception when others then insert into res values('insert turma na academia 2','OK recusado ('||sqlstate||')'); end;
 begin insert into classes(name,start_time) values ('Minha','10:00'); insert into res select 'insert sem academia herda a propria', case when (select academia_id from classes where name='Minha')=mine then 'OK' else 'FALHA' end; exception when others then insert into res values('insert sem academia herda a propria','ERRO '||sqlerrm); end;
 begin update academias set nome='X' where id=b; get diagnostics n=row_count; insert into res values('editar academia 2', case when n=0 then 'OK bloqueado' else 'FALHA '||n end); exception when others then insert into res values('editar academia 2','OK recusado'); end;
 begin update academias set status='ativa', trial_ate=now()+interval '10 years' where id=mine; get diagnostics n=row_count; insert into res values('dono muda o proprio status/trial', case when n=0 then 'OK bloqueado' else 'ACHADO: dono altera o proprio plano ('||n||')' end); exception when others then insert into res values('dono muda o proprio status/trial','OK recusado'); end;
 begin insert into saas_donos(user_id) values (auth.uid()); insert into res values('dono vira dono do SaaS','FALHA GRAVE'); exception when others then insert into res values('dono vira dono do SaaS','OK recusado'); end;
 begin insert into academia_membros(academia_id,user_id) values (b, auth.uid()); insert into res values('dono entra na academia 2','FALHA GRAVE'); exception when others then insert into res values('dono entra na academia 2','OK recusado'); end;
 begin update academia_membros set academia_id=b where user_id=auth.uid(); get diagnostics n=row_count; insert into res values('dono troca de academia (update membro)', case when n=0 then 'OK bloqueado' else 'FALHA GRAVE '||n end); exception when others then insert into res values('dono troca de academia (update membro)','OK recusado'); end;
 begin update profiles set academia_id=b where id=auth.uid(); get diagnostics n=row_count; insert into res values('dono muda academia no perfil', case when n=0 then 'OK bloqueado' else 'ACHADO '||n end); exception when others then insert into res values('dono muda academia no perfil','OK recusado'); end;
 select count(*) into v from admin_list_users(); insert into res values('admin_list_users', case when v<=1 then 'OK ('||v||')' else 'FALHA ('||v||')' end);
 begin select count(*) into v from quest_auditoria_geral(); insert into res values('quest_auditoria_geral so propria', 'OK ('||v||' linhas)'); exception when others then insert into res values('quest_auditoria_geral','ERRO '||sqlerrm); end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform 1 from students limit 1; insert into res values('anon le alunos','FALHA'); exception when insufficient_privilege then insert into res values('anon le alunos','OK sem permissao'); end;
 begin perform 1 from academias limit 1; insert into res values('anon le academias','OK ou vazio'); exception when insufficient_privilege then insert into res values('anon le academias','OK sem permissao'); end;
end $$;
reset role;
select * from res order by 1;
rollback;
