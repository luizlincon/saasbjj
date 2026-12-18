-- Menor privilégio: o visitante (anon) tinha permissão de ESCRITA em 54 tabelas (inclusive admin_bootstrap) e de leitura
-- em todas. A regra de acesso (RLS) já recusava, mas uma regra esquecida num futuro ajuste abriria a tabela.
-- Agora o visitante não escreve em nada e só lê o que as páginas públicas usam.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Leitura pública (planos, turmas e contrato mostrados na matrícula).
grant select on public.classes, public.contracts, public.plan_prices, public.plans to anon;
-- A tela de matrícula consulta estas quando há usuário logado; sem login a regra de acesso devolve vazio (como antes).
grant select on public.people, public.guardians, public.guardian_students, public.family_relationships to anon;

-- Tabelas só do servidor: nem o usuário logado precisa tocá-las.
revoke all on public.admin_bootstrap from authenticated;
revoke all on public.account_provisioning from authenticated;

-- Tabelas criadas daqui para frente não nascem abertas ao visitante.
-- No Supabase hospedado o papel supabase_admin é da plataforma e este comando é negado: nesse caso segue só o do postgres.
do $$ begin
  alter default privileges for role supabase_admin in schema public revoke all on tables from anon;
  alter default privileges for role supabase_admin in schema public revoke all on sequences from anon;
exception when insufficient_privilege then null;
end $$;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;

notify pgrst, 'reload schema';
