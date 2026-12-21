-- Desempenho do isolamento por academia.
-- Achado numa simulacao com 100 academias x 50 alunos: a politica `tenant_isolamento` chamava
-- academia_atual() e eh_dono_saas() UMA VEZ POR LINHA (Seq Scan: ler 50 alunos levava 1,3 s com so
-- 5.000 no banco, e piora linearmente). Embrulhadas em (select ...), o Postgres calcula uma vez
-- (InitPlan) e passa a usar o indice de academia_id. A regra de acesso nao muda.

do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and policyname in ('tenant_isolamento', 'tenant_isolamento_anon')
  loop
    if p.policyname = 'tenant_isolamento' then
      execute format('alter policy %I on %I.%I using ((academia_id = (select public.academia_atual())) or (select public.eh_dono_saas())) with check ((academia_id = (select public.academia_atual())) or (select public.eh_dono_saas()))',
                     p.policyname, p.schemaname, p.tablename);
    else
      execute format('alter policy %I on %I.%I using (academia_id = (select public.academia_unica())) with check (academia_id = (select public.academia_unica()))',
                     p.policyname, p.schemaname, p.tablename);
    end if;
  end loop;
end $$;
