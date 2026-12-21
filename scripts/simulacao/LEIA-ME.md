# Simulacao: 100 academias x 50 alunos (Postgres local descartavel)

Nao toca no Supabase. Cria um Postgres proprio, aplica as 119+ migrations, gera 100 academias
(200 turmas, 5.000 alunos) e roda varreduras de isolamento e desempenho.

```bash
P="/c/Program Files/PostgreSQL/17/bin"
"$P/initdb" -D ./pgsim -U postgres -A trust -E UTF8 --locale=C
"$P/pg_ctl" -D ./pgsim -o "-p 54329 -c fsync=off" -l pgsim.log start
psql() { "$P/psql" -U postgres -h 127.0.0.1 -p 54329 "$@"; }
psql -c "create database sim"
psql -d sim -v ON_ERROR_STOP=1 -f scripts/simulacao/01-shim-supabase.sql      # papeis e schema auth do Supabase
for f in supabase/migrations/*.sql; do psql -d sim -q -v ON_ERROR_STOP=1 -f "$f" || break; done
psql -d sim -f scripts/simulacao/02-cpf.sql
psql -d sim -f scripts/simulacao/03-seed-100-academias.sql                     # ~2 min
psql -d sim -f scripts/simulacao/04-varredura-leitura.sql                      # esperado: 0 linhas alheias
psql -d sim -f scripts/simulacao/05-varredura-escrita.sql                      # esperado: tudo "OK"
"$P/pg_ctl" -D ./pgsim stop
```

Cuidado: cada teste de papel (`set role authenticated`) precisa estar na MESMA transacao do
`set_config('request.jwt.claims', ...)`; em autocommit o usuario some e o teste passa por engano.

## O que a simulacao achou (2026-12-21)
1. **Desempenho (corrigido)**: `tenant_isolamento` chamava `academia_atual()`/`eh_dono_saas()` por linha;
   ler 50 alunos levava 1,3 s com 5.000 no banco (a varredura de 100 donos passava de 12 min).
   Migration `20261221100000_saas_desempenho_rls.sql`: 49 ms, varredura em 6 s.
2. **Vazamento (corrigido)**: `afiliado_cliques_resumo` aceitava a academia escolhida por quem chama.
   Migration `20261221110000_saas_afiliado_cliques_escopo.sql`.
3. Sem falhas: leitura (0 linhas alheias em 101 tabelas x 100 donos), escrita/edicao/exclusao em outra
   academia, troca de academia, auto-promocao a dono do SaaS, anon sem acesso, CPF repetido entre academias
   permitido e recusado dentro da mesma.
4. Para acompanhar: `can_view_student()` roda por linha (ok nesta escala); `has_role(uuid)` e `admin_exists()`
   respondem a qualquer logado; com a politica `OR eh_dono_saas()` o Postgres ainda faz Seq Scan (49 ms hoje).
