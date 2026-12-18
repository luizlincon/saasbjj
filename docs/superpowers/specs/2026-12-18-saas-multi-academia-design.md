# Progressive como SaaS multi-academia — desenho

Data: 18/12/2026 · Estado: PROPOSTA (nada implementado, nada aplicado no banco)

## Decisões já tomadas (com o dono)

1. **Isolamento**: um só Supabase; toda tabela de dados da academia ganha `academia_id`; a RLS isola.
2. **Acesso**: um só endereço; a academia vem do usuário logado (sem subdomínio nesta fase).
3. **Escopo**: base multi-academia **e** cobrança do SaaS (planos, trial, bloqueio por inadimplência).

## Tamanho real do trabalho (medido no código)

- ~66 tabelas em `types.ts`, 110 migrations, 192 arquivos em `src/services`.
- ~1000 chamadas `.from(...)` em 251 arquivos; boa parte usa `supabaseAdmin` (service role), que **ignora a RLS**:
  cada uma precisa filtrar por academia explicitamente. Esse é o maior risco de vazamento entre academias.
- Integrações hoje únicas e globais: conta Asaas, WhatsApp (Evolution), serviço facial `facial-vps`, repasse PJ, Wellhub,
  YouDraw, Meta Ads, `academy_settings` (uma linha), segredos no `.env` da VPS.

## Modelo de dados

- `academias` (id, nome, slug, status `trial|ativa|inadimplente|suspensa|cancelada`, trial_ate, criada_em).
- `academia_membros` (academia_id, user_id, papel) — um usuário pode pertencer a mais de uma academia no futuro;
  hoje a "academia ativa" é a primeira/única. Papéis atuais (`admin_master`, `admin`, professor, aluno…) continuam,
  agora **por academia**. Novo papel global `dono_saas` (você), que enxerga todas as academias.
- `academia_id uuid not null references academias` em toda tabela de dados (alunos, matrículas, cobranças, turmas,
  presenças, loja, cupons, avisos, quest, leads…). Tabelas globais (catálogos fixos, `academias`, planos do SaaS) não levam.
- **Backfill**: a Progressive atual vira a academia nº 1 (`id` fixo); todas as linhas existentes recebem esse id.
  Sem isso o sistema em produção quebra.
- Função `academia_atual()` (security definer; lê `academia_membros` do `auth.uid()`), usada em:
  - `DEFAULT academia_atual()` nas colunas (inserts feitos pelo navegador continuam funcionando);
  - todas as políticas: `using (academia_id = academia_atual() or ehDonoSaas())`.
- Unicidades por academia: CPF, slug da loja, código de cupom, etc. passam a ser `(academia_id, campo)`.

## Código

- `src/lib/academia.ts` (puro): tipos e regras. `src/services/academia.server.ts`: `academiaDoUsuario(userId)`,
  `exigirAcademia()`. **Toda server function** resolve a academia pelo usuário autenticado, nunca pelo navegador.
- Regra de ouro: **proibido `supabaseAdmin.from(x)` sem `.eq("academia_id", id)`**. Ajudante `daAcademia(admin, id)` que
  devolve o cliente já filtrado, e teste (varredura estática) que falha se aparecer `.from` de tabela escopada sem filtro.
- Rotas públicas (`/matricula`, `/loja`, `/aula-experimental`, `/cartaz-matricula`, afiliados) hoje não têm login:
  passam a levar a academia no caminho (`/a/<slug>/matricula`…) — **mudança de URL**; manter redirecionamento das atuais
  para a academia 1.
- Webhooks (Asaas, WhatsApp, YouDraw, Wellhub) e o timer de avisos: identificam a academia pela cobrança/pedido
  (`externalReference`) ou iteram todas as academias ativas.
- Integrações por academia: `academia_integracoes` (Asaas, WhatsApp, Meta) com segredos **cifrados** (mesmo desenho do
  `trafego_conexoes`/AES-GCM). Cada academia usa a própria conta Asaas; o repasse PJ deixa de ser global.
- Marca por academia: nome, logo, cores em `academias`; `academy_settings` passa a ser por academia.

## Cobrança do SaaS

- Tabelas globais `saas_planos` (nome, preço, limite de alunos, módulos) e `academia_assinaturas`.
- Cobrança das academias pela **sua** conta Asaas (a do dono do SaaS), separada da conta de cada academia.
- Trial de N dias ao cadastrar; `status` muda por webhook; `inadimplente` → aviso e faixa no painel; `suspensa` → só leitura
  (login e dados preservados). Limite de alunos por plano checado no servidor ao criar aluno.
- Painel `/saas` (só `dono_saas`): academias, status, plano, receita recorrente.

## Cadastro de nova academia

`/criar-academia` (pública): dados da academia + 1º usuário dono → cria `academias`, `academia_membros` (admin_master),
assinatura em trial, `academy_settings` padrão, turmas/planos vazios. Idempotente e com limite por IP.

## Fases (cada uma termina com tsc, testes e build verdes)

1. **Fundação de dados**: `academias`, `academia_membros`, `academia_atual()`, backfill da Progressive. Sem mudar telas.
2. **Isolamento**: `academia_id` + RLS nas tabelas, tabela por tabela (começa por alunos/matrículas/cobranças); varredura estática no CI.
3. **Server functions e webhooks** passam a filtrar por academia; rotas públicas por slug.
4. **Cadastro de academia, marca e integrações por academia.**
5. **Planos, trial, bloqueio e painel `/saas`.**
6. Piloto com uma 2ª academia de teste antes de vender.

## Riscos e o que NÃO dá para garantir só no código

- Migrations só se aplicam no Supabase real; a fase 2 mexe em produção da Progressive: **backup antes**, e aplicar fora do horário.
- Sem teste contra banco real (como já ocorre no projeto); precisa de um Supabase de homologação com 2 academias.
- Biometria (`facial-vps`) guarda rostos globais: precisa separar por academia (LGPD) antes de qualquer 2ª academia usar.
- Termos de uso/LGPD: a plataforma vira operadora dos dados de cada academia.
- Estimativa honesta: fases 1–2 já são vários dias de trabalho; o conjunto todo, semanas.
