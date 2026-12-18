# CLAUDE.md - facial-vps

Guia tecnico curto. Servico FastAPI de reconhecimento facial da VPS, derivado do
totem (`../totem-presenca-facial`, que NAO e alterado por este repositorio).

## Comandos

```bash
uv sync                              # instala dependencias (Python 3.12)
uv run pytest                        # testes (sem modelo, camera ou rede)
uv run python -m app.vps.verificar   # relatorio de integridade  <- portao
uv run python -m app.vps             # sobe a API em HOST:PORTA
```

**Portao: `uv run pytest` e `uv run python -m app.vps.verificar` verdes.**
O `verificar` exige os dois segredos no ambiente (sem eles falha de proposito,
como o servico). Em desenvolvimento use valores descartaveis:
`SEGREDO_SITE=<32+ chars> SEGREDO_TERMINAL=<32+ chars> uv run python -m app.vps.verificar`.
No servidor: `set -a; . ./.env; set +a` antes.

## Estrutura

- `app/` copiado do totem: `reconhecimento.py`, `votador.py`, `sync.py`, `db.py`,
  `config.py` (so `config.py` ganhou a secao "VPS"). Nao editar o resto.
- `app/vps/`: codigo novo. `tokens` (HMAC do terminal), `banco` (tabela `rostos`
  por UUID), `servico` (voto por terminal), `api` (rotas), `site_cliente`
  (chamada ao portal), `__main__` (uvicorn + thread de drenagem), `verificar`.
- `deploy/`: unidade systemd e `INSTALAR.md` (so arquivos; nada e executado aqui).

## Armadilhas

- **Varias academias** (SaaS): o token do terminal e `v2.<academia 32 hex>.<terminal>.<exp>.<hex>` e as rotas do portal exigem `X-Academia-Id`. Rostos, nao identificados, contexto, trilhas e cooldown sao POR academia (`academia_id` nas tabelas `rostos` e `desconhecidos`, migrado sozinho em `criar_esquema`; `ACADEMIA_PADRAO` so como padrao interno e nos testes). Nunca compare vetores entre academias nem revele, no 409 do cadastro, que o rosto existe em outra. Testes: `tests/vps/test_academias.py`.

- **Python 3.12 via uv**, nunca o python global (3.14).
- **`dados/` nunca vai para o Git** (biometria). `.env` tambem nao.
- **Segredos so por variavel de ambiente** (`SEGREDO_SITE`, `SEGREDO_TERMINAL`),
  comparados com `hmac.compare_digest`.
- **A VPS nao guarda nomes**, so UUID. O estado `vendo` nunca devolve `aluno_id`.
- **Imagens da camera nao sao gravadas.** So os recortes do cadastro
  (`/v1/alunos/{id}/rostos`) vao para disco (termo de consentimento promete isso).
- Testes nunca carregam o modelo: usam `ReconhecedorFalso` (`tests/vps/fakes.py`)
  e SQLite em `:memory:`.
- Trocar de modelo exige reprocessar os recortes; `carregar_catalogo` filtra por modelo.

## Qualidade, concordancia e concorrencia (auditoria de 2026-11)

- **`app/` do totem**: alem de `config.py`, `reconhecimento.py` ganhou so dois campos opcionais em
  `RostoDetectado` (`det_score`, `kps`), preenchidos pelo `ArcFaceReconhecedor.detectar`.
- **Cadastro** (`servico.cadastrar_rosto`, checagens puras em `app/vps/qualidade.py`): 1 rosto, largura
  `max(LARGURA_MIN_ROSTO, LARGURA_MIN_CADASTRO=160)`, `det_score >= 0.7`, |yaw| <= 25 (estimado pelos 5 pontos;
  sem pontos nao checa), nitidez (variancia do Laplaciano do recorte 112x112 >= 40), brilho 45..215. Recusa = 422
  `{"erro","mensagem"}`. Duplicidade: cosseno > `LIMIAR_DUPLICIDADE_CADASTRO` (0.55) com vetor de OUTRO aluno = 409
  `rosto_parecido_com_outro_aluno` (nunca diz quem). Limite `VETORES_MAX_POR_ALUNO` (8): cheio, SUBSTITUI o mais
  antigo (resposta traz `substituidos`). Aceita JPEG, PNG e WEBP (so o cadastro; `/v1/reconhecer` e so JPEG).
- **Trilhas** (`rastreador.py`): votos tem hora e valem na janela `JANELA_VOTOS_SEGUNDOS` (3 s); quadros desconhecidos
  entram na concordancia (`CONCORDANCIA_COM_DESCONHECIDOS` 0.5); trocar de vencedor descarta os votos do anterior;
  associacao por maior IoU (nao por ordem de chegada), distancia max `DISTANCIA_MAXIMA_TRILHA` 0.5 largura, TTL 1.0 s.
  Trilha confirmada e REVISTA a cada `REVERIFICAR_SEGUNDOS` (3 s): rosto com similaridade < `LIMIAR_MESMA_PESSOA` (0.35)
  com o da confirmacao zera a trilha (quem se cruza e verificado de novo).
- **Concorrencia**: um semaforo global (1 inferencia por vez); alem de `FILA_MAX_INFERENCIA` (2) esperando, ou
  `ESPERA_MAX_INFERENCIA_SEGUNDOS` (5 s), `ServicoOcupado` -> 503 `servico_ocupado` + `Retry-After`. O POST ao portal sai
  FORA do `terminal.lock`; a trilha e o cooldown ficam marcados antes (provisorio) e sao desfeitos se nem portal nem
  fila receberam. `ultima_confirmacao` so vale com portal OK ou evento na fila de reenvio.
- **Imagens**: `MAX_PIXELS_CADASTRO` 12 MP, `MAX_PIXELS_RECONHECER` 2,2 MP (cabecalho, antes de decodificar) -> 413
  `imagem_grande_demais`.
- **Log de calibracao** (`LOG_CALIBRACAO`, logger `facial_vps.calibracao`, uma linha JSON): `evt: trilha` (resultado
  `confirmado|desconhecido|indeciso|trilha_trocada|falha_ao_enviar`, melhor, segundo, largura, det_score, votos,
  desconhecidos, quadros) e `evt: cadastro` (metricas da foto). So 8 caracteres do UUID, nunca nome.
  `journalctl --user -u facial-vps | grep '"evt"'`. **So baixe LIMIAR_SIMILARIDADE (0.45) / MARGEM_MINIMA (0.08)
  depois de calibrar** com esses logs e com `python -m app.vps.avaliar_offline <pasta com uma subpasta por aluno>`.
- **Pendencia**: `/v1/nao-identificados*` usa o mesmo token de terminal do reconhecimento. Escopo separado exige o portal
  emitir outro tipo de token (`tokens.py` so tem `terminal_id`); nao foi feito aqui.
- Testes novos: `test_qualidade`, `test_servico_novos`, `test_api_novos`, `test_avaliar_offline` (+ casos em `test_rastreador`).
  `fakes.rosto()` agora traz um recorte com textura (passa na qualidade); use `recorte=` p/ simular foto ruim.
