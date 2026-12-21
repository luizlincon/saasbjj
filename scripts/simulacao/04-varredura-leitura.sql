\pset pager off
-- 1) vazamento de leitura: dono de cada academia ve linhas de outra em alguma tabela?
create or replace function public.sim_leitura() returns table(tabela text, dono int, fora bigint) language plpgsql as $$
declare r record; t text; u record; n bigint; k int:=0;
begin
 for u in select au.id, au.email, (au.raw_app_meta_data->>'academia_id')::uuid a from auth.users au where au.email like 'dono%@sim.test' order by au.email limit 100 loop
  k:=k+1;
  perform set_config('request.jwt.claims', json_build_object('sub',u.id,'role','authenticated','app_metadata',json_build_object('academia_id',u.a))::text, true);
  set local role authenticated;
  for t in select c.table_name from information_schema.columns c join information_schema.tables tt on tt.table_name=c.table_name and tt.table_schema=c.table_schema and tt.table_type='BASE TABLE' where c.table_schema='public' and c.column_name='academia_id' loop
    begin
      execute format('select count(*) from public.%I where academia_id <> $1', t) into n using u.a;
      if n>0 then tabela:=t; dono:=k; fora:=n; return next; end if;
    exception when others then tabela:=t||' ERRO '||sqlerrm; dono:=k; fora:=-1; return next; end;
  end loop;
  reset role;
 end loop;
end $$;
select tabela, count(*) donos_afetados, max(fora) max_linhas_alheias from public.sim_leitura() group by 1 order by 1;
