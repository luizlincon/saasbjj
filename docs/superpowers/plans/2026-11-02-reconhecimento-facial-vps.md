# Reconhecimento facial na VPS — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir a biometria `face-api.js` do portal pelo motor ArcFace do totem rodando na VPS, com o PC da recepção apenas capturando e exibindo.

**Architecture:** Serviço FastAPI na VPS (reusa `reconhecimento.py`, `votador.py`, `sync.py` do totem) guarda só vetores/recortes ligados a UUIDs de aluno e, ao confirmar alguém, chama a rota `/api/public/facial-match` do portal, que aplica as regras de presença já existentes. O terminal do portal manda quadros JPEG ao serviço com um token HMAC de curta duração.

**Tech Stack:** Python 3.12 + uv + FastAPI + InsightFace/ArcFace (repositório novo `facial-vps`, derivado do totem); TanStack Start + TypeScript + Supabase + vitest (portal); systemd de usuário + Tailscale Funnel (VPS `nexus`).

**Spec:** `docs/superpowers/specs/2026-11-02-reconhecimento-facial-vps-design.md`

## Global Constraints

- Reconhecimento na VPS; recepção só captura e exibe. Todos os alunos são recadastrados; nada de migrar vetores do `face-api.js`. (spec §1–2)
- Três travas do totem intactas: `LIMIAR_SIMILARIDADE=0.45`, `MARGEM_MINIMA=0.08`, `FRAMES_CONCORDANTES=5`; modelo `buffalo_l`; `LARGURA_MIN_ROSTO=110`. (HANDOVER do totem)
- A VPS **não** guarda chaves do Supabase **nem nomes** de aluno: só UUID do aluno, vetores e recortes. (spec §3; decisão do plano: nome vem do site)
- O portal segue dono das regras de presença (`registerFacialAttendance`); sem duplicar regra na VPS. (spec §3)
- Tráfego só HTTPS na borda; segredos só em variável de ambiente, comparação em tempo constante. (spec §4, §7)
- Fuso `America/Sao_Paulo`. Excluir biometria apaga vetores e recortes de verdade. (spec §7)
- Serviço da VPS num **repositório novo e privado `facial-vps`** em `luisferreira-lab` (decisão do Luis); o repositório do totem **não é alterado** e segue como totem local. O portal é conectado ao Lovable: sem reescrever histórico; mudanças de banco como migration nova. (spec §7, §10)
- **Autorizado pelo Luis (2026-11-02):** instalar o que for necessário no `nexus` (inclui pacotes via `apt`; Caddy já instalado, parado, com `deploy/Caddyfile` validado). Continua exigindo confirmação: DNS no registro.br, roteador, e qualquer coisa fora do `nexus`.
- **Domínio:** `app.progressivebjj.com.br` → portal em `/` e API em `/facial/*` via Caddy, com HTTPS automático. Raiz e `www` seguem no Lovable por enquanto.
- Portão de validação — `facial-vps`: `uv run pytest` (os testes copiados do totem seguem passando: `test_reconhecimento`, `test_votador`, `test_sync`, `test_config`) e `uv run python -m app.vps.verificar`. Portal: `bunx tsc --noEmit` (base: limpo), `bun run build` e `bun run test`; `bun run lint` tem **2996 problemas pré-existentes** (formatação), então só se exige zero erros **novos** nos arquivos tocados: `bunx eslint <arquivos>`.
- Portal local **não é repositório git**: tarefas B terminam no portão, sem commit; versionar quando o Luis conectar o repositório. Tarefas A commitam (repo `facial-vps`, local até o `gh` ser reautenticado; nada de push sem pedido).

## Contrato entre as partes (fonte única; A e B dependem disto)

**Token de terminal** (portal gera, VPS valida): `v2.<academia_id>.<terminal_id>.<exp_unix>.<hex>`; `academia_id` = UUID da academia sem hifens (32 hex minúsculos); `hex` = HMAC-SHA256(`SEGREDO_TERMINAL`, tudo antes do hex) em hexadecimal minúsculo; `terminal_id` casa `^[A-Za-z0-9_-]{1,32}$` (sem ponto); válido enquanto `agora_unix < exp_unix`; validade padrão 43200 s. (O `v1`, sem academia, não vale mais; rotas do portal exigem também `X-Academia-Id`.)

**VPS (snake_case), base `http://127.0.0.1:8100`, publicada em `/facial` na mesma origem do portal:**

| Rota | Auth | Corpo | Resposta |
|---|---|---|---|
| `POST /v1/reconhecer` | `Authorization: Bearer <token>` | JPEG cru (`image/jpeg`, máx 2 MB) | `{"estado": "ocioso"\|"vendo"\|"desconhecido"\|"confirmado", "progresso": 0..1, "confianca": float, "aluno_id": uuid\|null, "site": {"status": str, "primeiro_nome": str\|null, "turma": str\|null}\|null}`; `aluno_id` e `site` só em `confirmado` (`site` nulo se o portal estiver fora do ar) |
| `POST /v1/alunos/{aluno_id}/rostos` | `X-Facial-Secret: <SEGREDO_SITE>` | JPEG cru | `{"rostos": int}`; 422 `{"erro": "nenhum_rosto"\|"varios_rostos"\|"rosto_pequeno"\|"imagem_invalida"}` |
| `DELETE /v1/alunos/{aluno_id}/biometria` | `X-Facial-Secret` | — | `{"removidos": int}` |
| `GET /v1/saude` | nenhuma | — | `{"modelo": str, "alunos": int, "rostos": int, "pendentes": int}` |

`aluno_id` é UUID; 401 sem/errado auth; 400 corpo vazio; 413 corpo > 2 MB.

**Portal (camelCase), `POST /api/public/facial-match`:** header `x-facial-secret: <FACIAL_SHARED_SECRET>`; corpo `{idEvento: uuid, studentId: uuid, similarity: number, terminalId: string, occurredAt: ISO-8601}`; resposta 200 `{status: string, primeiroNome: string|null, turma: string|null}` onde `status` ∈ `PRESENCA_REGISTRADA | ALREADY_PRESENT | FORA_DO_HORARIO | ACESSO_BLOQUEADO | WEEKLY_LIMIT_REACHED | AMBIGUOUS_CLASS | SEM_CONSENTIMENTO_VALIDO | PERFIL_INVALIDO | MATRICULA_INATIVA | ALUNO_NAO_ENCONTRADO`; 401 segredo errado; 400 corpo inválido.

**Variáveis de ambiente.** VPS (`~/facial-vps/.env`): `SEGREDO_SITE`, `SEGREDO_TERMINAL`, `URL_SITE_MATCH=http://127.0.0.1:3100/api/public/facial-match`, `PORTA=8100`, `HOST=127.0.0.1`. Portal (`~/portal/.env`): `FACIAL_SHARED_SECRET` (= `SEGREDO_SITE`), `FACIAL_TERMINAL_SECRET` (= `SEGREDO_TERMINAL`), `FACIAL_API_URL=http://127.0.0.1:8100`.

## Review Focus

Entradas e falhas que a spec implica e que quem usa vai encontrar (cada uma tem teste na tarefa dona):

1. **Irmãos/parecidos**: duas pessoas com vetores próximos → recusar (nunca o nome errado). Teste em A3.
2. **Rosto ao fundo ou duas pessoas na câmera**: vale só o maior rosto; rosto pequeno é ignorado. Testes em A3 e A4.
3. **VPS ou portal fora do ar**: cadastro parcial não pode deixar lixo nem perfil "ativo"; exclusão não pode marcar "desativado" se a VPS falhou; confirmação com portal fora vai para a fila e reenvia. Testes em A3, B5, B6.
4. **Token vencendo com o terminal aberto o dia todo**: renovar sozinho, e 401 renova uma vez e tenta de novo. Testes em A1 e B7.
5. **Virada de dia/semana em UTC vs. Brasília** (domingo 22h BRT é segunda 01h UTC) no cálculo de presença. Teste em B3.
6. **Lixo no upload** (não é JPEG, corpo gigante, vazio): 400/413/422, nunca 500. Teste em A4.

---

## PARTE A — Serviço da VPS (repositório novo: `C:\Users\darkp\Documents\totem\facial-vps`)

**Task A0: criar o repositório.** `git init -b main` em `C:\Users\darkp\Documents\totem\facial-vps`; `.gitignore` antes do primeiro commit (`dados/`, `*.sqlite3`, `.env`, `.venv/`, `__pycache__/`). **Copiar** do totem (`C:\Users\darkp\Documents\totem\totem-presenca-facial`, sem alterar o original): `app/reconhecimento.py`, `app/votador.py`, `app/sync.py`, `app/config.py`, `app/db.py`, `pyproject.toml` e `uv.lock` (remover `jinja2` e `python-multipart`; manter `opencv-python-headless`, `insightface`, `onnxruntime`, `numpy`, `fastapi`, `uvicorn`, `tzdata`), e os testes `tests/test_reconhecimento.py`, `test_votador.py`, `test_sync.py`, `test_config.py`. **Não copiar** `camera.py`, `motor.py`, `galeria.py`, `presenca.py`, `verificar.py`, `__main__.py`, `web/`. Ajustar o que os testes copiados importarem para que passem; `README.md` curto e `CLAUDE.md` com os comandos. Gate: `uv sync` e `uv run pytest` verdes. Commit `chore: base derivada do totem`. Código novo em `app/vps/`; o `app/` copiado só muda em `config.py` (A1).

### Task A1: Tokens de terminal e ajustes

**Files:**
- Create: `app/vps/__init__.py`, `app/vps/tokens.py`
- Modify: `app/config.py` (seção "VPS" no fim)
- Test: `tests/vps/test_tokens.py`

**Interfaces:**
- Produces: `gerar_token(segredo: str, terminal_id: str, agora: int, validade_s: int = 43200) -> str`; `validar_token(segredo: str, token: str, agora: int) -> str | None` (devolve `terminal_id` ou `None`); em `config`: `SEGREDO_SITE: str | None`, `SEGREDO_TERMINAL: str | None`, `URL_SITE_MATCH: str | None`, `LIMITE_UPLOAD_BYTES = 2_097_152`.

- [ ] **Step 1: Testes que falham** em `tests/vps/test_tokens.py`: `test_token_valido_devolve_terminal`, `test_token_expirado_devolve_none` (`agora == exp` já é inválido), `test_assinatura_adulterada_devolve_none`, `test_segredo_errado_devolve_none`, `test_formato_invalido_devolve_none` (vazio, sem pontos, `terminal_id` com ponto), `test_token_gerado_bate_com_vetor_fixo` com segredo `"s"`, terminal `"terminal-01"`, `agora=1000`, validade 60 → exp `1060`, e o hex esperado calculado no teste com `hmac` direto (garante o formato do contrato para o TypeScript).
- [ ] **Step 2:** `uv run pytest tests/vps/test_tokens.py -v` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar `tokens.py` com `hmac.compare_digest`; adicionar as variáveis em `config.py` com `ler_texto`.
- [ ] **Step 4:** mesmo comando → PASS; `uv run pytest -q` → 113 + novos, sem regressão.
- [ ] **Step 5: Commit** — `git add app/vps app/config.py tests/vps && git commit -m "feat(vps): token HMAC de terminal"` (com a linha Co-Authored-By do ambiente).

### Task A2: Banco da VPS e dependências

**Files:**
- Create: `app/vps/banco.py`
- Modify: `pyproject.toml` (adicionar `httpx` já existe só em dev; nada novo em runtime além de `fastapi`/`uvicorn`, que já estão)
- Test: `tests/vps/test_banco.py`

**Interfaces:**
- Consumes: `app.db.conectar`. Define em `banco.py` os helpers próprios `vetor_para_blob(vetor: np.ndarray) -> bytes` e `blob_para_vetor(blob: bytes) -> np.ndarray` (float32), já que `galeria.py` não foi copiado.
- Produces: `criar_esquema(conn) -> None` (tabelas `rostos(id, aluno_id TEXT, caminho_recorte, vetor BLOB, modelo, criado_em)`, `outbox` idêntica à do totem, índices); `adicionar_rosto(conn, aluno_id: str, recorte: np.ndarray, vetor: np.ndarray, modelo: str, quando: datetime) -> str`; `carregar_catalogo(conn, modelo: str) -> list[tuple[str, np.ndarray]]`; `contar_rostos(conn, aluno_id: str | None = None) -> int`; `contar_alunos(conn) -> int`; `excluir_biometria(conn, aluno_id: str) -> int` (apaga arquivos e linhas).

- [ ] **Step 1: Testes que falham** (banco `:memory:`, `DIR_FACES` em `tmp_path` via `monkeypatch`): `test_adicionar_e_carregar_catalogo_filtra_por_modelo`, `test_contar_alunos_conta_distintos`, `test_excluir_apaga_arquivos_e_linhas_so_do_aluno`, `test_excluir_aluno_inexistente_devolve_zero`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar (reusar `outbox` do `app/db.py` copiando o trecho do esquema; recortes em `config.DIR_FACES`). **Step 4:** rodar → PASS.
- [ ] **Step 5: Commit** — `feat(vps): banco de rostos por UUID`.

### Task A3: Serviço de reconhecimento por terminal

**Files:**
- Create: `app/vps/servico.py`
- Test: `tests/vps/test_servico.py` (reusa o padrão `ReconhecedorFalso`/`rosto()`/`v()` de `tests/test_motor.py`; copiar para `tests/vps/fakes.py`)

**Interfaces:**
- Consumes: `banco.*` (A2), `reconhecimento.escolher_aluno/maior_rosto/RostoDetectado`, `Votador` (genérico, aceita `str`), `sync.enfileirar`.
- Produces: `class Servico(conn_factory: Callable[[], sqlite3.Connection], reconhecedor: Reconhecedor, enviar_match: Callable[[dict], dict])`; `recarregar() -> int`; `processar(terminal_id: str, frame: np.ndarray, agora: float) -> dict` com o formato do contrato (sem o campo `site` vindo do HTTP — este método o monta chamando `enviar_match`); `cadastrar_rosto(aluno_id: str, frame: np.ndarray, quando: datetime) -> dict` (`{"rostos": n}` ou levanta `ErroCadastro(codigo: str)` com `nenhum_rosto|varios_rostos|rosto_pequeno`); `excluir(aluno_id: str) -> int`. Um `Votador` e um `threading.Lock` por `terminal_id`.

- [ ] **Step 1: Testes que falham**: `test_sem_rosto_ou_rosto_pequeno_e_ocioso` (largura < 110), `test_maior_rosto_vence_quando_ha_dois` (dois rostos, o maior é o reconhecido), `test_vota_cinco_frames_e_confirma_uma_vez` (frames 1–4 → `vendo` com `progresso` 0.2…0.8 e **sem** `aluno_id`; 5º → `confirmado` com `aluno_id` e `site`), `test_irmaos_parecidos_viram_desconhecido` (dois alunos com vetores a 0.05 de distância → `desconhecido`, nunca `confirmado`), `test_cooldown_nao_reenvia_ao_portal` (segundo ciclo de 5 frames em < 8 s não chama `enviar_match`), `test_portal_fora_do_ar_enfileira_e_confirma_sem_site` (`enviar_match` levanta `OSError` → `confirmado` com `site=None` e 1 linha pendente em `outbox`), `test_estado_de_terminais_distintos_nao_se_mistura`, `test_cadastrar_exige_um_unico_rosto_grande` (0 → `nenhum_rosto`, 2 → `varios_rostos`, largura 80 → `rosto_pequeno`), `test_cadastrar_recarrega_catalogo_e_reconhece_em_seguida`.
- [ ] **Step 2:** `uv run pytest tests/vps/test_servico.py -v` → FAIL. **Step 3:** implementar; o payload de `enviar_match` é `{idEvento, studentId, similarity, terminalId, occurredAt}` (camelCase do contrato); o mesmo payload vai à `outbox` em caso de falha. **Step 4:** → PASS.
- [ ] **Step 5: Commit** — `feat(vps): servico de reconhecimento com voto por terminal`.

### Task A4: API HTTP

**Files:**
- Create: `app/vps/api.py`, `app/vps/site_cliente.py`
- Test: `tests/vps/test_api.py` (FastAPI `TestClient`; `Servico` com `ReconhecedorFalso`)

**Interfaces:**
- Consumes: `Servico` (A3), `tokens.validar_token` (A1), `sync.drenar/enfileirar`.
- Produces: `criar_api(servico: Servico, segredo_site: str, segredo_terminal: str, agora_unix: Callable[[], int] = lambda: int(time.time())) -> FastAPI` com as 4 rotas do contrato; `site_cliente.enviar_match(url: str, segredo: str, payload: dict, timeout: float = 5.0) -> dict` (POST JSON com `x-facial-secret`, levanta `OSError` se não 2xx).

- [ ] **Step 1: Testes que falham**: `test_reconhecer_sem_token_401`, `test_reconhecer_token_expirado_401`, `test_reconhecer_jpeg_valido_devolve_estado`, `test_corpo_vazio_400`, `test_corpo_maior_que_limite_413`, `test_nao_jpeg_devolve_422_imagem_invalida`, `test_rostos_sem_segredo_401`, `test_rostos_aluno_id_nao_uuid_422`, `test_rostos_ok_devolve_contagem`, `test_delete_biometria_devolve_removidos`, `test_saude_sem_auth_e_sem_dados_pessoais`.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar; decodificar com `cv2.imdecode`; ler o corpo com limite antes de decodificar; rotas síncronas (threadpool). **Step 4:** → PASS; `uv run pytest -q` completo sem regressão.
- [ ] **Step 5: Commit** — `feat(vps): API de reconhecimento, cadastro e exclusao`.

### Task A5: Entrada do serviço, verificação e artefatos de implantação

**Files:**
- Create: `app/vps/__main__.py`, `app/vps/verificar.py` (checagem: variáveis obrigatórias presentes, modelo carrega, banco abre; `uv run python -m app.vps.verificar` termina em \"Tudo certo\"), `deploy/facial-vps.service`, `deploy/INSTALAR.md`
- Test: `tests/vps/test_main.py` (só a função pura `montar_servico(...)`; nada abre rede nem webcam)

**Interfaces:**
- Produces: `python -m app.vps` sobe uvicorn em `HOST:PORTA` e uma thread que chama `sync.drenar(conn, url=..., enviar_fn=...)` a cada 60 s; falha na partida se `SEGREDO_SITE` ou `SEGREDO_TERMINAL` faltar (mensagem clara, exit code 2).

- [ ] **Step 1: Teste que falha** `test_sem_segredos_recusa_subir` e `test_com_segredos_monta_api`. **Step 2–4:** implementar e passar. **Step 5:** Escrever `facial-vps.service` (systemd de usuário, `WorkingDirectory=/home/luis/facial-vps`, `EnvironmentFile=…/.env`, `ExecStart=/home/luis/.local/bin/uv run python -m app.vps`, `Restart=on-failure`) e `INSTALAR.md` com: instalar `uv` na conta `luis`, `uv sync`, primeiro download do modelo (~280 MB), gerar segredos com `openssl rand -hex 32`, e o encaixe com o Caddy do portal (`handle_path /facial/*` → `127.0.0.1:8100`, ver `deploy/Caddyfile` do portal).
- [ ] **Step 6:** `uv run pytest -q` e `uv run python -m app.vps.verificar` verdes. **Commit** — `feat(vps): entrada do servico e artefatos de implantacao`.

---

## PARTE B — Portal (`C:\Users\darkp\Documents\lovable-project-02fdf6cb`)

### Task B0: Infra de teste (vitest) e linha de base

**Files:**
- Create: `vitest.config.ts`
- Modify: `package.json` (devDependency `vitest`, script `"test": "vitest run"`)

**Interfaces:**
- Produces: `bun run test` roda `src/**/*.test.ts` em ambiente `node`, com alias `@` → `src`. Config **separada** do `vite.config.ts` (o do Lovable carrega plugins de SSR/Nitro que não servem ao vitest).

- [ ] **Step 1:** `bun add -d vitest`; criar `vitest.config.ts` mínimo. **Step 2:** criar `src/lib/sanity.test.ts` com `expect(1+1).toBe(2)`, rodar `bun run test` → PASS; **apagar** o arquivo de sanidade. **Step 3:** registrar a base: `bunx tsc --noEmit` limpo, `bun run build` ok.

### Task B1: Migration de limpeza

**Files:**
- Create: `supabase/migrations/20261102120000_biometria_vps.sql`

**Interfaces:**
- Produces: `facial_profiles.descriptor` zerado e perfis antigos inativos; colunas `rostos int NOT NULL DEFAULT 0` e `engine text NOT NULL DEFAULT 'arcface-vps'` em `facial_profiles`.

- [ ] **Step 1:** Escrever a migration, idempotente: `UPDATE public.facial_profiles SET descriptor = NULL, active = false;` + `ALTER TABLE … ADD COLUMN IF NOT EXISTS`. **Step 2:** Conferir contra `src/integrations/supabase/types.ts` as colunas realmente existentes (`status`, `algorithm_version`, `consent_at`) antes de referenciá-las; regenerar/editar os tipos para as colunas novas. **Step 3:** `bunx tsc --noEmit` limpo. **Observação:** aplicar no Supabase é passo do Luis (via Lovable); sem aplicar, B5 falha ao gravar `rostos` — o plano de implantação (B9) lista isso.

### Task B2: Token de terminal e segredo (servidor)

**Files:**
- Create: `src/lib/facial-auth.server.ts`
- Test: `src/lib/facial-auth.server.test.ts`

**Interfaces:**
- Produces: `gerarTokenTerminal(segredo: string, terminalId: string, agoraSeg: number, validadeSeg = 43200): string` (formato do contrato, mesmo vetor do teste A1); `segredoConfere(recebido: string | null, esperado: string | undefined): boolean` (tempo constante; `false` se `esperado` vazio).

- [ ] **Step 1: Testes que falham**: `gera_token_igual_ao_vetor_do_contrato` (segredo `"s"`, `"terminal-01"`, 1000, 60 → mesmo hex calculado por `createHmac` no teste), `terminal_id_com_ponto_e_rejeitado`, `segredoConfere_aceita_igual`, `segredoConfere_rejeita_diferente_vazio_e_nulo`, `segredoConfere_rejeita_quando_esperado_nao_configurado`. **Step 2:** → FAIL. **Step 3:** implementar com `node:crypto` (`createHmac`, `timingSafeEqual` sobre buffers de mesmo tamanho). **Step 4:** → PASS.

### Task B3: Extrair regra de presença facial + datas em Brasília

**Files:**
- Create: `src/lib/brt.ts`, `src/services/facial-attendance.server.ts`
- Modify: `src/services/biometrics/recognition.functions.ts` (só remover `registerFacialAttendance` aqui depois de B4/B8; nesta tarefa **mantém**)
- Test: `src/lib/brt.test.ts`

**Interfaces:**
- Produces: `brtParts(now: Date): { todayISO: string; weekday: number; mondayISO: string; minutes: number }` (puro, via `Intl.DateTimeFormat` com `timeZone: "America/Sao_Paulo"`, independente do fuso do servidor); `registrarPresencaFacial(p: { studentId: string; similarity: number; terminalId?: string; now?: Date }): Promise<{ status: string; primeiroNome: string | null; turma: string | null }>` — mesma lógica atual de `registerFacialAttendance`, usando `brtParts(now)` e devolvendo também `primeiroNome` (primeiro token de `students.full_name`) e `turma` (nome da turma). Sem mudança de comportamento nas regras.

- [ ] **Step 1: Testes que falham** em `brt.test.ts`: `domingo_22h_brt_e_domingo_com_segunda_anterior` (`2026-11-09T01:00:00Z` → `weekday 0`, `mondayISO "2026-11-02"`), `segunda_00h30_brt_abre_semana_nova`, `meia_noite_utc_ainda_e_dia_anterior_em_brt`, `minutes_reflete_hora_de_brasilia`. **Step 2:** → FAIL. **Step 3:** implementar `brt.ts`; mover a lógica para `facial-attendance.server.ts` trocando os cálculos manuais por `brtParts`. **Step 4:** `bun run test` PASS, `bunx tsc --noEmit` limpo.

### Task B4: Rota `/api/public/facial-match`

**Files:**
- Create: `src/routes/api/public/facial-match.ts`, `src/services/facial-match.handler.ts`
- Test: `src/services/facial-match.handler.test.ts`

**Interfaces:**
- Consumes: `segredoConfere` (B2), `registrarPresencaFacial` (B3).
- Produces: `handleFacialMatch(req: Request, deps: { segredo: string | undefined; registrar: typeof registrarPresencaFacial; logar: (e: {…}) => Promise<void> }): Promise<Response>` — implementa o contrato do portal; a rota apenas liga `process.env["FACIAL_SHARED_SECRET"]` e as dependências reais (inclui gravar `facial_attempts_logs` com `result: "match"`). `occurredAt` é passado como `now`; recusa (400) `occurredAt` com mais de 24 h de idade.

- [ ] **Step 1: Testes que falham** (dependências falsas): `sem_segredo_configurado_401`, `segredo_errado_401`, `corpo_invalido_400` (uuid ruim, `similarity` texto), `occurredAt_antigo_400`, `repassa_ocorrencia_como_now_e_devolve_status_nome_turma`, `excecao_interna_vira_500_sem_vazar_detalhe`. **Step 2:** → FAIL. **Step 3:** implementar com `zod`. **Step 4:** → PASS; `bun run build` ok (rota registrada em `routeTree.gen.ts` pelo build).

### Task B5: Cadastro de rostos pela VPS

**Files:**
- Create: `src/services/biometrics/vps-client.server.ts`
- Modify: `src/services/biometrics/biometrics.server.ts` (`enrollFacialProfileInternal`), `src/services/biometrics/biometrics.functions.ts` (`enrollFacialProfile`)
- Test: `src/services/biometrics/vps-client.server.test.ts`, `src/services/biometrics/enroll.test.ts`

**Interfaces:**
- Produces: `vpsEnviarRosto(studentId: string, jpeg: Uint8Array): Promise<{ rostos: number }>` e `vpsExcluirBiometria(studentId: string): Promise<{ removidos: number }>` (usam `FACIAL_API_URL`/`FACIAL_SHARED_SECRET`; erro 422 vira `ErroVps` com `codigo` e `foto` opcional; rede/5xx vira `ErroVps("vps_indisponivel")`); `enrollFacialProfile` passa a receber `{ studentId, termVersion, consentGiven, photos: string[] }` (3–8 JPEGs em base64) e **remove** `descriptor`/`photoUrl`.
- Fluxo de `enrollFacialProfileInternal`: valida admin → envia cada foto à VPS → só se todas passarem grava `facial_consents`, upsert de `facial_profiles` (`descriptor: null`, `rostos`, `active: true`, `consent_given`, `consent_at`) e auditoria. Se alguma falhar: chama `vpsExcluirBiometria` (limpeza), **não** grava consentimento nem perfil e devolve erro com o número da foto.

- [ ] **Step 1: Testes que falham**: `envia_com_segredo_e_corpo_jpeg`, `422_nenhum_rosto_vira_erro_com_codigo`, `vps_fora_do_ar_vira_vps_indisponivel`, e no fluxo (cliente VPS e Supabase falsos): `todas_as_fotos_ok_grava_perfil_ativo_sem_descriptor`, `segunda_foto_falha_limpa_vps_e_nao_grava_perfil`, `menos_de_tres_fotos_e_recusado`, `nao_admin_e_recusado`. **Step 2:** → FAIL. **Step 3:** implementar. **Step 4:** → PASS; `bunx tsc --noEmit` limpo (chamadores em B7 ainda quebram o tipo até lá — se necessário, B5 e B7 compartilham o portão final).

### Task B6: Exclusão de biometria também na VPS

**Files:**
- Modify: `src/services/biometrics/biometrics.server.ts` (`deactivateBiometricsInternal`)
- Test: `src/services/biometrics/deactivate.test.ts`

**Interfaces:**
- Consumes: `vpsExcluirBiometria` (B5).
- Produces: `deactivateBiometricsInternal` chama a VPS **antes**; se falhar, lança erro e **não** altera `facial_profiles`; se passar, marca `active=false, rostos=0` e audita com `removidos`.

- [ ] **Step 1: Testes que falham**: `exclui_na_vps_e_depois_desativa`, `vps_fora_do_ar_nao_desativa_perfil_e_lanca`, `nao_admin_recusado`. **Step 2–4:** FAIL → implementar → PASS.

### Task B7: Terminal e captura no navegador

**Files:**
- Create: `src/components/biometrics/terminal-estado.ts`, `src/components/biometrics/useReconhecimentoVps.ts`, `src/services/biometrics/terminal-token.functions.ts`
- Modify: `src/routes/terminal.tsx`, `src/components/biometrics/BiometricCapture.tsx`, `src/components/biometrics/StudentBiometrics.tsx`
- Test: `src/components/biometrics/terminal-estado.test.ts`, `src/services/biometrics/terminal-token.functions.test.ts`

**Interfaces:**
- Produces: `emitirTokenTerminal` (server fn, `requireSupabaseAuth`; só `admin`/`admin_master`/`teacher`) → `{ token: string; expiraEm: number }` para `terminal_id` fixo `"terminal-01"` com `FACIAL_TERMINAL_SECRET`; `mensagemTerminal(r: RespostaVps | { erro: "vps_indisponivel" }): { tipo: "ok" | "aviso" | "neutro" | "erro"; titulo: string; detalhe?: string }`; `useReconhecimentoVps(video: RefObject<HTMLVideoElement>): { resposta: RespostaVps | null; indisponivel: boolean }` — captura JPEG 640 px largura, qualidade 0.7, ~3 quadros/s **sem sobrepor requisições** (próximo só depois da resposta), base `import.meta.env.VITE_FACIAL_API_BASE ?? "/facial"`, renova o token aos 80 % da validade e, em 401, renova uma vez e repete.
- `BiometricCapture` passa a tirar 3 fotos guiadas (frente, esquerda, direita) e chamar `onCapture(photos: string[])` (JPEG base64 sem prefixo `data:`); sem detecção no cliente (a VPS valida). `StudentBiometrics.handleCaptureComplete` chama `enrollFacialProfile({ data: { …, photos } })` e mostra o erro da foto retornado.
- Mensagens de `mensagemTerminal`: `ocioso` neutro "Aproxime-se da câmera"; `vendo` neutro com progresso; `desconhecido` aviso "Não reconhecido — procure a recepção"; `confirmado`+`PRESENCA_REGISTRADA` ok "Presença registrada, {primeiroNome}"; `ALREADY_PRESENT` ok "Você já está presente, {primeiroNome}"; `ACESSO_BLOQUEADO`, `SEM_CONSENTIMENTO_VALIDO`, `PERFIL_INVALIDO`, `MATRICULA_INATIVA` aviso **neutro, sem motivo** "{primeiroNome}, procure a recepção" (não expor inadimplência na frente da turma); `FORA_DO_HORARIO`/`WEEKLY_LIMIT_REACHED`/`AMBIGUOUS_CLASS` aviso com texto próprio; `site=null` ok "Reconhecido, {…}: presença será registrada"; `vps_indisponivel` erro "Reconhecimento indisponível — use o lançamento manual".

- [ ] **Step 1: Testes que falham**: um por linha de `mensagemTerminal` acima (tabela de casos), `inadimplencia_nao_aparece_na_mensagem` (nenhum texto contém "inadimpl"/"pagamento"), `emitirToken_recusa_papel_sem_permissao`, `emitirToken_devolve_token_valido_para_terminal_01`. **Step 2:** → FAIL. **Step 3:** implementar helpers e o hook; religar `terminal.tsx` mantendo o layout/estados visuais atuais (ler o arquivo inteiro antes; trocar só o caminho de dados). **Step 4:** testes PASS, `bunx tsc --noEmit` limpo.

### Task B8: Remoção do `face-api.js` e endurecimento

**Files:**
- Delete: `src/services/biometrics/processor.ts`, `src/services/biometrics/recognition.server.ts` (vazio), `src/services/biometrics/recognition.functions.js`
- Modify: `src/services/biometrics/recognition.functions.ts` (remover `getEligibleFacialProfiles`, `registerFacialAttendance` e `logFacialAttempt` se nada mais usar), `package.json` (remover `face-api.js`), `src/routes/_authenticated/_admin.auditoria.tsx` (texto sobre biblioteca/modelo/filtro SQL → ArcFace na VPS), `src/services/biometrics/terms.functions.ts` (texto do termo: imagem enviada a servidor e armazenada nele; **nova `version`**, ex.: `"v2-2026-vps"`)

**Interfaces:**
- Produces: nenhuma server function pública sem autenticação que devolva vetores ou registre presença.

- [ ] **Step 1:** `grep -rn "face-api\|processor\"\|getEligibleFacialProfiles\|registerFacialAttendance" src` → deve listar só o que será removido. **Step 2:** remover e rodar `bun remove face-api.js`. **Step 3:** `grep` repetido → **vazio**; `bunx tsc --noEmit` limpo; `bun run build` ok; `bun run test` PASS. **Step 4:** abrir o build local e conferir `/terminal` (307 sem login) e `/painel`. **Observação para o Luis:** o texto jurídico do termo é dele; deixar marcado `TODO(Luis): revisar texto` no arquivo.

### Task B9: Implantação e verificação ponta a ponta (com o Luis)

**Files:**
- Modify: `scripts/deploy-vps.sh` (nada novo se B0–B8 não pedirem), `HANDOVER.md`, `CLAUDE.md`

- [ ] **Step 1 (VPS, usuário `luis`):** seguir `deploy/INSTALAR.md` da Parte A: `~/facial-vps`, `uv sync`, segredos gerados com `openssl rand -hex 32` **sem imprimir**, serviço `facial-vps` ativo em `127.0.0.1:8100`. **Step 2:** acrescentar as 3 variáveis do portal em `~/portal/.env` (mesmos segredos) e `systemctl --user restart portal-flowfight`. **Step 3:** `bash scripts/deploy-vps.sh`. **Step 4:** Ligar o Caddy só depois de `app.progressivebjj.com.br` resolver para o IP público e as portas 80/443 estarem redirecionadas: `sudo systemctl enable --now caddy` (`/facial/*` → 8100 já está no `deploy/Caddyfile`). **Step 5 (verificação real, sem mock):** `curl https://app.progressivebjj.com.br/facial/v1/saude` → 200; cadastrar 1 aluno de teste no portal com 3 fotos; abrir `/terminal` e reconhecer; conferir `attendance`/`facial_events`. **Step 6:** atualizar `HANDOVER.md` (estado, como retomar) e `CLAUDE.md`.
- **Pré-requisitos do Luis:** migration B1 aplicada no Supabase; segredos do portal preenchidos (`SUPABASE_SERVICE_ROLE_KEY` etc.); URL nova permitida no Auth do Supabase.

### Task B10: Recadastro e calibração (operacional)

- [ ] Recadastrar o grupo piloto (5–10 alunos), rodar uma semana e olhar `desconhecido`/`facial_attempts_logs` para ajustar `LIMIAR_SIMILARIDADE`, `MARGEM_MINIMA` e `LARGURA_MIN_ROSTO` por variável de ambiente na VPS; **backup** de `~/facial-vps/dados/` (único lugar com os rostos). Sem código novo.

---

## Auto-revisão

- **Cobertura da spec:** §3 arquitetura → A3/A4/B4; §4 contrato e auth → "Contrato", A1, A4, B2, B7; §5 mudanças do site → B4–B8; §6 achado de segurança → B8; §7 restrições → Global Constraints, B1, B8, B9; §8 fases → A=1, B1/B3/B4=2, B5/B6=3, B7/B8=4, B9/B10=5; §9 fica ao construtor → decidido só onde era necessário.
- **Decisões novas deste plano (revisar):** a VPS não guarda nomes (o nome vem na resposta do portal); `vendo` não devolve `aluno_id` (não revela identidade antes do voto); API publicada por **caminho** `/facial` na mesma origem do portal (sem CORS); portal e VPS conversam por `127.0.0.1` (mesma máquina); `occurredAt` repassado como `now` e limitado a 24 h; mensagens de bloqueio sem motivo; vitest com config separada.
- **Consistência de nomes:** `Servico`, `processar`, `cadastrar_rosto`, `excluir`, `ErroCadastro` (A3) usados em A4; `registrarPresencaFacial`, `segredoConfere`, `vpsEnviarRosto`, `vpsExcluirBiometria` (B2–B5) usados em B4–B6; campos do contrato idênticos nos dois lados.
