# Avisos e cobrança multicanal — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Régua automática de cobrança por WhatsApp e e-mail com link de pagamento, e aviso aos professores quando um aluno em atraso passa na biometria.

**Architecture:** Uma fila (`notificacoes`) no Supabase. Um timer no `nexus` chama a cada 15 min uma rota interna do portal que (1) gera os avisos devidos, com chave de idempotência única, e (2) envia os pendentes por provedores trocáveis por variável de ambiente (padrão `desligado`). A biometria devolve um status novo (`PRESENCA_COM_PENDENCIA`) e enfileira o aviso aos professores.

**Tech Stack:** TanStack Start (React 19), Supabase (Postgres/RLS), vitest, `fetch` nativo (sem dependência nova), systemd de usuário no `nexus`.

**Spec:** `docs/superpowers/specs/2026-11-02-avisos-e-cobranca-design.md` (aprovado pelo Luis em 2026-11-02). Ler junto com este plano.

## Global Constraints

- Sem dependência nova (o `nexus` não tem npm). Provedores falam HTTP com `fetch`.
- Datas e horas sempre por `src/lib/brt.ts` (o servidor não está em Brasília). Brasília é UTC−3 fixo (sem horário de verão desde 2019).
- Janela de envio 08:00–20:00 BRT. Régua: 1 dia antes, no dia, atraso na hora, lembretes de atraso nos dias 3 e 7.
- `enrollments.status` real: `pendente|ativa|suspensa|cancelada|encerrada`. Elegível = matrícula `ativa` + aluno `ativo`/`inadimplente`.
- Professor nunca vê valores em dinheiro (nem em texto de aviso). A tela do terminal nunca cita pagamento, dívida ou atraso.
- Segredos só em `~/portal/.env` no servidor; nada em chat nem git. O deploy não sobrescreve o `.env`.
- Migration só é aplicada pelo Luis (Lovable/Supabase); `src/integrations/supabase/types.ts` é editado à mão até lá, **preservando os finais de linha do arquivo** (abrir com `newline=""` se usar Python).
- `exactOptionalPropertyTypes` está ligado: propriedade opcional que pode receber `undefined` é declarada `?: T | undefined`.
- O projeto **não é repositório git localmente** (sincroniza com o Lovable): no lugar de commit, cada tarefa termina com o portão (`bunx tsc --noEmit` limpo e `bun run test` verde).
- Testes: `bunx vitest run <arquivo>`; usar `src/test/fake-supabase.ts` (`fakeSupabase`, `gravou`). O fake devolve **a mesma resposta para toda consulta à mesma tabela** e ignora filtros: filtros se testam pelos argumentos registrados em `chamadas`, e regras de elegibilidade ficam em funções puras.
- Nomes de arquivos e comentários em PT-BR, como o resto do projeto.

## Review Focus

Entradas/condições que o desenho não nomeia e que mais provavelmente quebram, da mais provável:

1. Telefone fora do padrão (parênteses, `+55`, 8 dígitos, vazio, texto): normaliza ou vira `sem_destino`; nunca envia lixo. → Tarefa 3.
2. Varredura na virada do dia em Brasília (23:50 BRT = 02:50 UTC do dia seguinte): o "hoje" é o de Brasília, não o de UTC. → Tarefa 5.
3. Cobrança paga entre a geração e o envio; processo que cai com a linha em `enviando`. → Tarefa 6.
4. Provedor responde 200 com corpo de erro, corpo que não é JSON, ou estoura o tempo. → Tarefa 4.
5. Presença repetida (`ALREADY_PRESENT`) não gera segundo aviso ao professor; professor sem usuário/telefone não derruba o aviso. → Tarefas 9 e 10.

---

### Tarefa 1: Migration `notificacoes`, modelos de mensagem e tipos

**Files:**
- Create: `supabase/migrations/20261103120000_avisos_cobranca.sql`
- Modify: `src/integrations/supabase/types.ts` (tabela `notificacoes`, função `marcar_aviso_lido`)

**Interfaces:**
- Produces: tabela `public.notificacoes` com as colunas abaixo; função `public.marcar_aviso_lido(_id uuid) returns void`; modelos em `whatsapp_templates` com chaves `lembrete_vespera`, `vencimento`, `atraso`, `aviso_professor_atraso`.

- [ ] **Step 1: Escrever a migration.** Tabela `notificacoes`: `id uuid pk default gen_random_uuid()`; `chave text not null unique`; `tipo text not null` (check: `lembrete_vespera|vencimento|atraso|aviso_professor_atraso`); `canal text not null` (check: `whatsapp|email|painel`); `destinatario_tipo text not null` (check: `aluno|responsavel|professor|admin`); `student_id uuid null references students on delete set null`; `guardian_id uuid null references guardians on delete set null`; `teacher_id uuid null references teachers on delete set null`; `charge_id uuid null references charges on delete set null`; `destino text null`; `template_key text not null`; `variaveis jsonb not null default '{}'`; `assunto text null`; `texto text not null`; `status text not null default 'pendente'` (check: `pendente|enviando|enviada|falhou|cancelada|expirada|sem_destino|lida`); `tentativas int not null default 0`; `enviar_apos timestamptz not null default now()`; `expira_em timestamptz not null`; `erro text null`; `id_externo text null`; `enviado_em timestamptz null`; `lida_em timestamptz null`; `created_at`/`updated_at timestamptz not null default now()` com trigger `update_updated_at_column`. Índices: `(status, enviar_apos)`, `(student_id)`, `(teacher_id, canal, status)`.
- [ ] **Step 2: RLS e permissões.** `ENABLE ROW LEVEL SECURITY`; `GRANT SELECT, UPDATE` a `authenticated`, `ALL` a `service_role`; sem política de INSERT (só o servidor insere). Políticas: admin (`public.is_admin()`) `SELECT` e `UPDATE` de tudo; professor `SELECT` onde `canal = 'painel' AND teacher_id = public.current_teacher_id()`. Função `marcar_aviso_lido(_id uuid)` `SECURITY DEFINER`, `SET search_path = public`, que seta `status = 'lida', lida_em = now()` onde `id = _id AND canal = 'painel' AND (teacher_id = public.current_teacher_id() OR public.is_admin())`; `REVOKE ... FROM PUBLIC, anon`; `GRANT EXECUTE ... TO authenticated`.
- [ ] **Step 3: Modelos.** `INSERT INTO whatsapp_templates (key, name, body)` para as 4 chaves, `ON CONFLICT (key) DO NOTHING` (não sobrescreve edição da administração). Variáveis: `{{nome}}`, `{{aluno}}`, `{{plano}}`, `{{data_vencimento}}`, `{{dias_atraso}}`, `{{link_regularizacao}}`, `{{turma}}`. Os três de cobrança **contêm** `{{link_regularizacao}}` e `{{aluno}}`; `aviso_professor_atraso` usa só `{{aluno}}` e `{{turma}}` e orienta o aluno a falar com a recepção, sem valor.
- [ ] **Step 4: Editar `types.ts`** (Row/Insert/Update de `notificacoes` e `Functions.marcar_aviso_lido`), mantendo os finais de linha.
- [ ] **Step 5: Verificar:** `bunx tsc --noEmit` limpo. (A migration não é aplicável localmente; é revisada na leitura e aplicada pelo Luis.)

---

### Tarefa 2: Tempo e régua (funções puras)

**Files:**
- Create: `src/lib/avisos/tipos.ts`, `src/lib/avisos/tempo.ts`, `src/lib/avisos/regua.ts`
- Test: `src/lib/avisos/tempo.test.ts`, `src/lib/avisos/regua.test.ts`

**Interfaces:**
- Produces (`tipos.ts`):
  - `type Canal = "whatsapp" | "email" | "painel"`
  - `type TipoAviso = "lembrete_vespera" | "vencimento" | "atraso" | "aviso_professor_atraso"`
  - `type StatusAviso = "pendente" | "enviando" | "enviada" | "falhou" | "cancelada" | "expirada" | "sem_destino" | "lida"`
  - `interface MensagemEnvio { canal: "whatsapp" | "email"; destino: string; assunto?: string | undefined; texto: string; templateKey: string; variaveis: Record<string, string> }`
  - `interface ResultadoEnvio { ok: boolean; idExterno?: string | undefined; erro?: string | undefined; permanente?: boolean | undefined }`
  - `interface CanalEnvio { enviar(m: MensagemEnvio): Promise<ResultadoEnvio> }`
- Produces (`tempo.ts`): `dentroDaJanela(now: Date): boolean`; `proximaAbertura(now: Date): Date`; `calcularExpiracao(tipo: TipoAviso, agora: Date): Date`.
- Produces (`regua.ts`): `interface CobrancaRegua { id: string; dueDate: string; status: "pendente" | "vencido" | "pago" | "cancelado" | "estornado"; matriculaStatus: string; alunoStatus: string }`; `interface DevidoNaRegua { tipo: "lembrete_vespera" | "vencimento" | "atraso"; n: 0 | 3 | 7; diasAtraso: number }`; `avisosDevidos(c: CobrancaRegua, hoje: string): DevidoNaRegua[]`; `chaveAviso(p: { tipo: TipoAviso; chargeId: string; n: number; destinatarioId: string; canal: Canal }): string`.

- [ ] **Step 1: Testes de tempo.** Com instantes UTC: `dentroDaJanela` → `2026-11-03T11:00:00Z` (08:00 BRT) true, `10:59:00Z` false, `22:59:00Z` (19:59) true, `23:00:00Z` (20:00) false. `proximaAbertura("2026-11-03T23:30:00Z")` = `2026-11-04T11:00:00Z`; `proximaAbertura("2026-11-03T08:00:00Z")` = `2026-11-03T11:00:00Z`; dentro da janela devolve o mesmo instante. `calcularExpiracao("atraso", t)` = `t + 24 h`; `calcularExpiracao("lembrete_vespera", 2026-11-03T14:00:00Z)` = `2026-11-05T03:00:00.000Z` (meia-noite BRT seguinte + 24 h). Rodar os testes com `TZ=UTC` e `TZ=America/Sao_Paulo`.
- [ ] **Step 2: Testes da régua** (`hoje = "2026-11-03"`, matrícula `ativa`, aluno `ativo`): `dueDate` 11-04 pendente → `[{tipo:"lembrete_vespera",n:0,diasAtraso:0}]`; 11-03 pendente → `vencimento`; 11-02 pendente → `atraso` n 0 diasAtraso 1; 10-31 → n 3; 10-27 → n 7; 10-20 → n 7 (só o nível mais alto); `status:"vencido"` com due 11-03 → `atraso` n 0 diasAtraso 0; 11-06 pendente → `[]`; `pago`/`cancelado`/`estornado` → `[]`; `matriculaStatus` ≠ `ativa` → `[]`; `alunoStatus` `inativo`/`suspenso`/`cancelado` → `[]`; `alunoStatus:"inadimplente"` → elegível. `chaveAviso` → `"atraso:c1:3:g1:whatsapp"`, e as chaves de `whatsapp` e `email` diferem.
- [ ] **Step 3: Rodar e ver falhar** (`bunx vitest run src/lib/avisos`).
- [ ] **Step 4: Implementar.** `tempo.ts` usa `brtParts` e a constante `BRT_UTC_OFFSET_H = 3` (comentar que o Brasil não tem horário de verão). `regua.ts`: diferença em dias entre datas `YYYY-MM-DD` via `Date.UTC`; o nível de atraso é o maior de {0, 3, 7} ≤ `diasAtraso` (mínimo 0).
- [ ] **Step 5: Rodar e ver passar**, depois `bunx tsc --noEmit`.

---

### Tarefa 3: Telefone, e-mail e texto das mensagens

**Files:**
- Modify: `src/lib/whatsapp.ts` (extrair `normalizarTelefone`; `whatsappLink` passa a usá-la)
- Create: `src/lib/avisos/mensagem.ts`
- Test: `src/lib/whatsapp.test.ts`, `src/lib/avisos/mensagem.test.ts`

**Interfaces:**
- Produces: `normalizarTelefone(bruto: string | null | undefined): string | null` (só dígitos, com `55`, 12 ou 13 dígitos; `null` se inválido); `emailValido(bruto: string | null | undefined): string | null` (devolve o e-mail aparado/minúsculo ou `null`); em `mensagem.ts`: `ASSUNTO: Record<TipoAviso, string>`; `montarMensagem(corpo: string, vars: Record<string, string>): string` (usa `renderTemplate`).

- [ ] **Step 1: Testes.** `normalizarTelefone`: `"(11) 99999-8888"` → `"5511999998888"`; `"+55 11 99999-8888"` → igual; `"11999998888"` → igual; `"1133334444"` (fixo, 10 dígitos) → `"551133334444"`; `""`, `null`, `"abc"`, `"999-8888"` (8 dígitos), `"0000000000"` com mais de 13 dígitos ou tudo igual (`"11111111111"`) → `null`. `whatsappLink` continua devolvendo o mesmo link para entradas válidas e `null` para inválidas. `emailValido`: `" A@b.com "` → `"a@b.com"`; `"semarroba"`, `""`, `null` → `null`. `montarMensagem("Olá {{nome}}, {{link_regularizacao}}", {nome:"Ana", link_regularizacao:"https://x/y"})` → `"Olá Ana, https://x/y"`; variável ausente vira vazio.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** `normalizarTelefone` aceita fixo e celular; rejeita sequência de um dígito só. Manter o comportamento atual de `whatsappLink` para números válidos.
- [ ] **Step 4: Rodar e ver passar**, depois `bunx tsc --noEmit`.

---

### Tarefa 4: Provedores de envio

**Files:**
- Create: `src/services/avisos/canais/http.server.ts`, `evolution.server.ts`, `meta.server.ts`, `resend.server.ts`, `escolher-canais.server.ts`
- Test: `src/services/avisos/canais/canais.server.test.ts`

**Interfaces:**
- Consumes: `CanalEnvio`, `MensagemEnvio`, `ResultadoEnvio` (Tarefa 2).
- Produces:
  - `http.server.ts`: `classificarHttp(status: number): { permanente: boolean }` (4xx exceto 408/429 = permanente; resto = transitório); `postJson(fetchFn, url, init): Promise<{ status: number; corpo: unknown } | { erro: string }>` com `AbortSignal.timeout(15000)`; corpo não-JSON vira `corpo: null`.
  - `criarEvolution(cfg: { url: string; apiKey: string; instance: string }, fetchFn?: typeof fetch): CanalEnvio` — `POST {url}/message/sendText/{instance}`, header `apikey`, corpo `{ number, text }`; sucesso = 2xx **e** `corpo.key.id` string.
  - `criarMeta(cfg: { phoneNumberId: string; token: string; modelos: Record<string, string> }, fetchFn?: typeof fetch): CanalEnvio` — `POST https://graph.facebook.com/v21.0/{phoneNumberId}/messages`, `Authorization: Bearer`, corpo `{ messaging_product: "whatsapp", to, type: "template", template: { name, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text }...] }] } }`; ordem dos parâmetros pela constante `PARAMETROS_META` (lembrete_vespera e vencimento: `nome, aluno, plano, data_vencimento, link_regularizacao`; atraso: `nome, aluno, dias_atraso, link_regularizacao`; aviso_professor_atraso: `aluno, turma`); sucesso = 2xx **e** `corpo.messages[0].id`; sem modelo configurado para a chave → `{ ok: false, permanente: true, erro: "sem modelo aprovado para <chave>" }`.
  - `criarResend(cfg: { apiKey: string; from: string }, fetchFn?: typeof fetch): CanalEnvio` — `POST https://api.resend.com/emails`, `Authorization: Bearer`, corpo `{ from, to: [destino], subject, text }`; sucesso = 2xx **e** `corpo.id` string.
  - `escolher-canais.server.ts`: `canalWhatsApp(env: Record<string, string | undefined>, fetchFn?: typeof fetch): CanalEnvio | null`; `canalEmail(env, fetchFn?): CanalEnvio | null`; `estadoProvedores(env): { whatsapp: "desligado" | "evolution" | "meta" | "mal_configurado"; email: "desligado" | "resend" | "mal_configurado" }`. Variáveis: `WHATSAPP_PROVIDER`, `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`, `META_PHONE_NUMBER_ID`, `META_TOKEN`, `META_TEMPLATE_<CHAVE_EM_MAIUSCULAS>`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`. Ausente ou `desligado` → `null`; provedor escolhido com variável faltando → `null` + `console.error` e `mal_configurado`.

- [ ] **Step 1: Testes com `fetchFn` falso** (nenhum acesso à rede): para cada adaptador, (a) 200 com id → `{ ok: true, idExterno }` e a requisição tem URL, método, cabeçalhos e corpo exatos acima; (b) 200 **sem** id (corpo `{ "error": "x" }`) → `ok:false, permanente:false`; (c) corpo não-JSON → `ok:false, permanente:false`; (d) 400 → `permanente:true`; 429 e 500 → `permanente:false`; (e) `fetchFn` que rejeita/estoura → `ok:false, permanente:false`. Meta sem modelo → erro permanente com a mensagem acima. `escolher-canais`: sem variáveis → `null` e estado `desligado`; `evolution` completo → canal; `evolution` sem `EVOLUTION_URL` → `null` e `mal_configurado`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** os quatro adaptadores e o seletor. Conferir os formatos de requisição contra a documentação da versão instalada do Evolution API quando o Luis o instalar (o formato `sendText` acima é o da v2).
- [ ] **Step 4: Rodar e ver passar**, depois `bunx tsc --noEmit`.

---

### Tarefa 5: Geração dos avisos

**Files:**
- Create: `src/services/avisos/gerar.server.ts`
- Test: `src/services/avisos/gerar.server.test.ts`

**Interfaces:**
- Consumes: `avisosDevidos`, `chaveAviso`, `calcularExpiracao`, `normalizarTelefone`, `emailValido`, `montarMensagem`, `ASSUNTO`, `brtParts`.
- Produces:
  - `interface Destinatario { tipo: "aluno" | "responsavel"; studentId: string; guardianId: string | null; nome: string; telefone: string | null; email: string | null }`
  - `resolverDestinatarios(aluno: { id: string; nome: string; isMinor: boolean; telefone: string | null; email: string | null }, responsaveis: Array<{ id: string; nome: string; telefone: string | null; email: string | null }>): Destinatario[]` — maior de idade → `[aluno]`; menor → todos os responsáveis com algum contato **válido**; se nenhum tiver, `[aluno]`.
  - `gerarAvisos(deps: { supabase: SupabaseClient; agora?: Date | undefined; chargeId?: string | undefined }): Promise<{ criados: number }>` — para cada cobrança devida e cada destinatário, uma linha por canal `whatsapp` e `email`: `status "pendente"` (com `destino`), `sem_destino` (canal sem contato válido) ou `falhou` com `erro "sem link"` (cobrança sem `invoice_url`); `enviar_apos = proximaAbertura(agora)`; `expira_em = calcularExpiracao(...)`; `upsert(linhas, { onConflict: "chave", ignoreDuplicates: true })`. Consulta de cobranças: `status in (pendente, vencido)` com matrícula e aluno embutidos, e responsáveis via `guardian_students(guardians(...))`; elegibilidade decidida em TS por `avisosDevidos`. Modelo lido de `whatsapp_templates` por `key` (`active = true`); modelo ausente → `console.error` e esse tipo é pulado. Variáveis: `nome` (do destinatário), `aluno` (nome do aluno), `plano`, `data_vencimento` (`DD/MM/AAAA`), `dias_atraso`, `link_regularizacao` (`invoice_url`).

- [ ] **Step 1: Testes** (`fakeSupabase` com `charges`, `whatsapp_templates`, `notificacoes`): (a) `resolverDestinatarios`: maior → só o aluno; menor com responsáveis A (telefone válido) e B (sem contato) → `[A]`; menor sem responsável com contato → `[aluno]`; (b) cobrança vencendo amanhã, aluno com telefone e e-mail válidos → `upsert` em `notificacoes` com 2 linhas (`whatsapp` e `email`), chaves `lembrete_vespera:<charge>:0:<aluno>:<canal>`, `status "pendente"`, `texto` com o link e o nome, e `args[1]` igual a `{ onConflict: "chave", ignoreDuplicates: true }`; (c) telefone `"(11) 9999"` → linha `whatsapp` com `sem_destino`, linha `email` `pendente`; (d) `invoice_url` nulo → as linhas saem `falhou` com `"sem link"`; (e) **virada do dia:** `agora = 2026-11-04T02:50:00Z` (23:50 de 03/11 em Brasília) e cobrança com vencimento `2026-11-04` → `lembrete_vespera`, não `vencimento`; (f) aluno `inativo` ou matrícula `cancelada` → nenhum `upsert`; (g) `enviar_apos` de linha criada às 02:50Z = `2026-11-04T11:00:00.000Z`; (h) com `chargeId`, a consulta filtra por `id` (`gravou(chamadas,"charges","eq")`).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** `gerar.server.ts` conforme a assinatura.
- [ ] **Step 4: Rodar e ver passar**, depois `bunx tsc --noEmit`.

---

### Tarefa 6: Envio dos pendentes

**Files:**
- Create: `src/services/avisos/enviar.server.ts`
- Test: `src/services/avisos/enviar.server.test.ts`

**Interfaces:**
- Consumes: `CanalEnvio`, `MensagemEnvio`, `dentroDaJanela`, `StatusAviso`.
- Produces: `ATRASOS_RETENTATIVA_MIN = [5, 30, 180]`; `enviarPendentes(deps: { supabase: SupabaseClient; whatsapp: CanalEnvio | null; email: CanalEnvio | null; agora?: Date | undefined }): Promise<{ enviadas: number; falhas: number; adiadas: number; expiradas: number; canceladas: number }>`.

Comportamento, nesta ordem (cada passo é uma chamada Supabase distinta, testada pelos argumentos):
1. **Recuperar travadas:** `update({status:"pendente"}).eq("status","enviando").lt("updated_at", agora − 15 min)` (garantia "pelo menos uma vez": se o processo cair depois de enviar e antes de gravar, o aviso pode sair de novo, o que é preferível a deixar o cliente sem aviso).
2. **Expirar:** `update({status:"expirada"}).eq("status","pendente").in("canal",["whatsapp","email"]).lt("expira_em", agora)`.
3. **Listar** `pendente`, canal `whatsapp`/`email`, `enviar_apos <= agora`, em lotes de até 50.
4. Para cada linha: canal sem provedor (`null`) → deixa `pendente`; fora da janela → deixa `pendente`; **reavaliar** a cobrança (`charges.status` em `pago|cancelado|estornado` → `cancelada`); **reservar** com `update({status:"enviando"}).eq("id",id).eq("status","pendente").select()`, sem linha devolvida = perdeu a disputa, pula; chamar o canal; `ok` → `enviada` + `id_externo` + `enviado_em`; `permanente` → `falhou` + `erro`; transitório → `tentativas + 1` e, se `tentativas` ≤ 3, volta a `pendente` com `enviar_apos = agora + ATRASOS_RETENTATIVA_MIN[tentativas − 1]` min, senão `falhou`.

- [ ] **Step 1: Testes** (`fakeSupabase`, canais falsos com `vi.fn`): sucesso grava `enviada` com `id_externo`; erro permanente grava `falhou` com o erro; erro transitório na 1ª tentativa grava `pendente`, `tentativas: 1`, `enviar_apos = agora + 5 min`; na 4ª tentativa grava `falhou`; cobrança `pago` → `cancelada` e **o canal não é chamado**; `whatsapp: null` → o canal não é chamado e nada é gravado para a linha; `agora` às 21:00 BRT → canal não chamado; passo 1 e passo 2 chamam `update` com os filtros acima; reserva que devolve `[]` → canal não chamado; linhas de canal `painel` nunca são enviadas.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** `enviar.server.ts` (montar `MensagemEnvio` a partir da linha: `canal`, `destino`, `assunto`, `texto`, `template_key`, `variaveis`).
- [ ] **Step 4: Rodar e ver passar**, depois `bunx tsc --noEmit`.

---

### Tarefa 7: Rota interna, timer e bloqueio no Caddy

**Files:**
- Create: `src/services/avisos/processar.handler.ts`, `src/routes/api/internal/avisos/processar.ts`, `deploy/avisos.service`, `deploy/avisos.timer`
- Modify: `deploy/Caddyfile`
- Test: `src/services/avisos/processar.handler.test.ts`

**Interfaces:**
- Consumes: `segredoConfere` (`@/lib/facial-auth.server`), `gerarAvisos`, `enviarPendentes`, `canalWhatsApp`, `canalEmail`.
- Produces: `handleProcessarAvisos(request: Request, deps: { segredo: string | undefined; executar: () => Promise<unknown> }): Promise<Response>` — `POST` com cabeçalho `x-avisos-secret`; 401 se o segredo falta ou não confere; 403 se a requisição traz `x-forwarded-for` ou `forwarded`; senão 200 com `{ ok: true, resultado }`; exceção em `executar` → 500 `{ erro: "interno" }` sem detalhe.

- [ ] **Step 1: Testes:** sem cabeçalho → 401 e `executar` não chamado; segredo errado → 401; segredo certo + `x-forwarded-for` → 403; segredo certo + `forwarded` → 403; segredo certo → 200, `executar` chamado uma vez; `executar` lança → 500 sem a mensagem do erro; `segredo: undefined` → 401 mesmo que o cabeçalho venha vazio.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** o handler e a rota (padrão de `src/routes/api/public/facial-match.ts`: imports dinâmicos; `executar` = `gerarAvisos` seguido de `enviarPendentes` com `canalWhatsApp(process.env)`/`canalEmail(process.env)`; segredo em `process.env["AVISOS_CRON_SECRET"]`).
- [ ] **Step 4: Unidades systemd** (`deploy/`): `avisos.service` (`Type=oneshot`, `EnvironmentFile=%h/portal/.env`, `ExecStart=/bin/sh -c 'printf "x-avisos-secret: %%s\n" "$AVISOS_CRON_SECRET" | curl -fsS -m 120 -X POST -H @- http://127.0.0.1:3100/api/internal/avisos/processar'` — o segredo vai por stdin para não aparecer na linha de comando do processo); `avisos.timer` (`OnCalendar=*:0/15`, `Persistent=true`, `[Install] WantedBy=timers.target`).
- [ ] **Step 5: Caddy:** em `deploy/Caddyfile`, antes das demais rotas, `@interno path /api/internal/*` → `respond @interno 404`. (O Funnel não passa pelo Caddy; lá o segredo continua sendo o controle.) Validar com `caddy validate` no `nexus` quando for instalar.
- [ ] **Step 6: Rodar e ver passar**, depois `bunx tsc --noEmit`.

---

### Tarefa 8: Webhook do Asaas acelera o aviso de atraso

**Files:**
- Modify: `src/routes/api/public/asaas-webhook.ts` (`handleOverdue`)
- Test: coberto por `gerar.server.test.ts` (caso com `chargeId`, Tarefa 5)

- [ ] **Step 1:** Em `handleOverdue`, depois de marcar a cobrança `vencido` e atualizar o aluno, chamar `gerarAvisos({ supabase: admin, chargeId: charge.id })` (import dinâmico) dentro de `try/catch` que só faz `console.error`: falha na geração **nunca** pode fazer o webhook responder erro (o Asaas reenviaria o evento e a varredura de 15 min cobre o caso).
- [ ] **Step 2: Verificar:** `bunx tsc --noEmit`; reler `handleOverdue` conferindo que o `catch` engole o erro e que `PAYMENT_OVERDUE` repetido não duplica (a chave de idempotência cobre, já testada na Tarefa 5).

---

### Tarefa 9: Status `PRESENCA_COM_PENDENCIA` e mensagem do terminal

**Files:**
- Modify: `src/services/facial-attendance.server.ts`, `src/services/facial-match.handler.ts`, `src/components/biometrics/terminal-estado.ts`, fixtures dos testes existentes que montam `ResultadoPresenca`
- Test: `src/services/facial-attendance.server.test.ts` (novo), `src/services/facial-match.handler.test.ts`, `src/components/biometrics/terminal-estado.test.ts`

**Interfaces:**
- Produces: `StatusPresenca` ganha `"PRESENCA_COM_PENDENCIA"`; `ResultadoPresenca` ganha `turmaId: string | null`; `FacialMatchDeps` ganha `aoPresencaComPendencia?: ((e: { studentId: string; turmaId: string | null; terminalId: string }) => Promise<void>) | undefined`. O JSON da rota continua `{ status, primeiroNome, turma }` (sem `turmaId`).

- [ ] **Step 1: Testes de `registrarPresencaFacial`** com `vi.hoisted` + `vi.mock("@/integrations/supabase/client.server")` (devolvendo o `fakeSupabase`) e `vi.mock("@/services/financial-motor.server")` (`getStudentFinancialHealth`). Fixture: `students` `{ full_name: "Ana Souza", status: "ativo", facial_profiles: [{ active: true }] }`; `facial_consents` `{ consent_given: true }`; `classes` `[{ id: "c1", name: "Adulto 19h", start_time: "19:00", end_time: "20:00" }]`; `enrollments` `{ plan: { weekly_frequency: 3, unlimited: true } }`; `attendance` `null`; `now = 2026-11-03T22:30:00Z` (19:30 BRT). Casos: saúde `late` → `status "PRESENCA_COM_PENDENCIA"`, `turmaId "c1"` e **um** `insert` em `attendance`; saúde `regular` → `PRESENCA_REGISTRADA`; saúde `late` com `attendance` `{ id: "x" }` → `ALREADY_PRESENT` (sem `insert`); saúde com `can_use_biometrics: false` → `ACESSO_BLOQUEADO`.
- [ ] **Step 2: Testes do handler:** `registrar` devolvendo `PRESENCA_COM_PENDENCIA` → `aoPresencaComPendencia` chamado uma vez com `{ studentId, turmaId, terminalId }` e a resposta JSON é `{ status, primeiroNome, turma }` (sem `turmaId`); com `PRESENCA_REGISTRADA` ou `ALREADY_PRESENT` → não chamado; `aoPresencaComPendencia` que lança → resposta continua 200 e o erro é logado.
- [ ] **Step 3: Testes do terminal:** `mensagemTerminal` com `site.status "PRESENCA_COM_PENDENCIA"` e `primeiro_nome "Ana"` → `tipo "aviso"`, `titulo "Presença registrada, Ana"`, `detalhe "Procure um professor"`; o texto completo (título + detalhe) **não** contém `pagamento`, `atraso`, `dívida`, `inadimpl` nem `R$` (regex, sem diferenciar maiúsculas); `aplicarResposta` mantém o destaque de 5 s para esse status como faz para `PRESENCA_REGISTRADA`.
- [ ] **Step 4: Rodar e ver falhar.**
- [ ] **Step 5: Implementar.** Em `registrarPresencaFacial`, devolver `turmaId` em todos os retornos (`null` até a turma ser escolhida) e, no retorno final, `health.status_summary === "late" ? "PRESENCA_COM_PENDENCIA" : "PRESENCA_REGISTRADA"`. No handler, chamar `aoPresencaComPendencia` depois do `logar` num `try/catch` próprio. Em `terminal-estado.ts`, novo `case`. Ajustar o comentário do terminal e o `default` (status de bloqueio continuam sem motivo).
- [ ] **Step 6: Rodar e ver passar** (todo o `bun run test`), depois `bunx tsc --noEmit`. Confirmar no `facial-vps` (`app/vps/servico.py`) que o status é repassado sem validar lista.

---

### Tarefa 10: Aviso aos professores

**Files:**
- Create: `src/services/avisos/avisar-professores.server.ts`
- Modify: `src/routes/api/public/facial-match.ts` (passar `aoPresencaComPendencia`)
- Test: `src/services/avisos/avisar-professores.server.test.ts`

**Interfaces:**
- Consumes: `montarMensagem`, `ASSUNTO`, `normalizarTelefone`, `calcularExpiracao`, `proximaAbertura`, `brtParts`.
- Produces: `avisarProfessoresPendencia(deps: { supabase: SupabaseClient; studentId: string; turmaId: string | null; agora?: Date | undefined }): Promise<{ criados: number }>` — lê aluno (`full_name`) e turma (`name`, `teacher_id`, `teachers(id, phone, user_id)`) e grava via `upsert(..., { onConflict: "chave", ignoreDuplicates: true })`: uma linha `painel` (`destinatario_tipo "professor"` com `teacher_id`, ou `"admin"` com `teacher_id null` se a turma não tem professor ou o professor não tem `user_id`) e, se o professor tem telefone válido, uma linha `whatsapp` (`pendente`, `enviar_apos = proximaAbertura(agora)`). Chave: `prof_atraso:<studentId>:<todayISO BRT>:<canal>:<teacherId | "admin">`. Variáveis `aluno` e `turma`; **sem valores**.

- [ ] **Step 1: Testes:** turma com professor, telefone válido e `user_id` → 2 linhas (`painel` e `whatsapp`), chaves com a data de Brasília; professor sem telefone → só `painel`; professor sem `user_id` ou turma sem professor → `painel` com `destinatario_tipo "admin"` e `teacher_id null`; `turmaId: null` → `painel` para a administração; o texto contém o nome do aluno e a turma e **não** contém `R$`; duas chamadas no mesmo dia produzem as mesmas chaves (o `upsert` leva `ignoreDuplicates`); modelo ausente → `console.error` e `criados: 0`, sem lançar.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** e ligar na rota: `aoPresencaComPendencia: (e) => avisarProfessoresPendencia({ supabase: supabaseAdmin, studentId: e.studentId, turmaId: e.turmaId })`.
- [ ] **Step 4: Rodar e ver passar**, depois `bunx tsc --noEmit`.

---

### Tarefa 11: Telas (`/avisos` e cartão do professor)

**Files:**
- Create: `src/lib/avisos/rotulos.ts`, `src/services/avisos/avisos.functions.ts`, `src/routes/_authenticated/_admin.avisos.tsx`, `src/components/avisos/AvisosProfessorCard.tsx`
- Modify: `src/routes/_authenticated/painel.tsx` (cartão em `TeacherDashboard`), navegação do admin em `src/components/layout/AppShell.tsx` (item "Avisos")
- Test: `src/lib/avisos/rotulos.test.ts`

**Interfaces:**
- Produces: `rotuloStatus(s: StatusAviso): { texto: string; tom: "ok" | "aviso" | "erro" | "neutro" }`; `rotuloTipo(t: TipoAviso): string`; `estadoDosProvedores` (server function, só admin, devolve `estadoProvedores(process.env)`).

- [ ] **Step 1: Teste de `rotulos`:** todos os `StatusAviso` e `TipoAviso` têm rótulo em PT-BR não vazio; `falhou` → tom `erro`; `enviada`/`lida` → `ok`; `pendente` → `neutro`.
- [ ] **Step 2: Rodar e ver falhar; implementar `rotulos.ts`; ver passar.**
- [ ] **Step 3: `/avisos`** (rota `_admin`): faixa no topo com o estado dos provedores ("WhatsApp: desligado" etc.); tabela paginada de `notificacoes` (leitura direta pelo cliente Supabase, que respeita a RLS) com filtros por status e por aluno; coluna de erro; botão **Reenviar** (para `falhou`/`expirada`: `update({ status: "pendente", tentativas: 0, enviar_apos: agora, expira_em: agora + 24 h, erro: null })` pela RLS de admin). Seguir o visual das telas `_admin.*` existentes.
- [ ] **Step 4: Cartão do professor** em `/painel` (`TeacherDashboard`): lista os avisos `painel` não lidos do dia (RLS já filtra pelo professor), texto e hora, botão "ok" que chama `supabase.rpc("marcar_aviso_lido", { _id })`; administração vê os avisos `painel` sem professor no mesmo cartão em `AdminDashboard`.
- [ ] **Step 5: Verificar:** `bunx tsc --noEmit`, `bun run test`, `NITRO_PRESET=node-server bun run build` (regenera `routeTree.gen.ts`). As telas **não** são exercitadas com dados reais antes de a migration existir; dizer isso no relatório.

---

### Tarefa 12: Documentação, variáveis e portão final

**Files:**
- Modify: `CLAUDE.md`, `HANDOVER.md`, `docs/superpowers/specs/2026-11-02-avisos-e-cobranca-design.md` (estado: implementado, não publicado)
- Create: `deploy/env.avisos.exemplo` (só nomes de variável, sem valores)

- [ ] **Step 1: Portão completo:** `bunx tsc --noEmit` limpo; `bun run test` tudo verde (os 103 anteriores mais os novos); `NITRO_PRESET=node-server bun run build` ok.
- [ ] **Step 2: `CLAUDE.md`:** seção curta "Avisos" (fila `notificacoes`, rota interna e timer, provedores por env, regra "nunca valor em aviso ao professor", status `PRESENCA_COM_PENDENCIA`). **`HANDOVER.md`:** estado e passos do Luis (migration `20261103120000`, provedores, Resend + DNS, variáveis no `.env`, instalar o timer).
- [ ] **Step 3: `deploy/env.avisos.exemplo`** com `AVISOS_CRON_SECRET`, `WHATSAPP_PROVIDER`, `EVOLUTION_*`, `META_*`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` (todas vazias).
- [ ] **Step 4: No `nexus` (somente preparação, sem publicar o portal):** gerar `AVISOS_CRON_SECRET` **no servidor** (`openssl rand -hex 32 >> ~/portal/.env`, sem imprimir) se ainda não existir; copiar `deploy/avisos.service` e `deploy/avisos.timer` para `~/.config/systemd/user/`; **não** habilitar o timer enquanto o portal publicado for a versão antiga (a rota ainda não existe lá). Registrar essa pendência no `HANDOVER.md`.
- [ ] **Step 5: Memória:** atualizar `avisos-cobranca-desenho.md` (estado: implementado, não publicado, aguardando migration).

---

## Auto-revisão

- **Cobertura do desenho:** régua (T2, T5), provedores (T4), fila e RLS (T1), envio/retentativa/expiração/janela (T6), rota interna + timer + segredo + `X-Forwarded-For` (T7), webhook acelera (T8), status novo + terminal (T9), professores (T10), `/avisos` e painel (T11), docs/variáveis/operação (T12), Asaas nativo mantido (nenhuma tarefa mexe nele). Critérios 1–11 do desenho: 1→T5; 2→T6; 3→T5/T8; 4→T6 (expiração) e T4 (estado); 5→T9/T10; 6→T5; 7→T4; 8→T6/T11; 9→T7; 10→T2/T5; 11→T5.
- **Consistência de tipos:** `CanalEnvio`/`MensagemEnvio`/`ResultadoEnvio` definidos na T2 e usados nas T4/T6; `chaveAviso` da T2 usada na T5 e (com outro formato de chave) na T10, dentro do mesmo padrão `tipo:...:canal`; `ResultadoPresenca.turmaId` (T9) consumido na T10.
- **Desvio do desenho, para o Luis ver:** aluno `suspenso` e `cancelado` também ficam fora da régua (o desenho só citava `inativo`).
