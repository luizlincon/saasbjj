# facial-vps

Servico de reconhecimento facial (FastAPI + InsightFace/ArcFace) que roda na VPS
e atende o portal da academia. Derivado do totem de presenca: reaproveita o
motor (`reconhecimento.py`), o voto de frames (`votador.py`) e a fila de envio
(`sync.py`). Guarda apenas vetores e recortes ligados ao UUID do aluno; nomes e
regras de presenca ficam no portal.

## Rotas

| Rota | Auth |
|---|---|
| `POST /v1/reconhecer` | `Authorization: Bearer <token de terminal>` |
| `POST /v1/alunos/{aluno_id}/rostos` | `X-Facial-Secret` |
| `DELETE /v1/alunos/{aluno_id}/biometria` | `X-Facial-Secret` |
| `GET /v1/saude` | nenhuma |

Contrato completo (formato do token, JSON): plano
`2026-11-02-reconhecimento-facial-vps.md` do repositorio do portal.

## Rodar

```bash
uv sync
uv run pytest
SEGREDO_SITE=... SEGREDO_TERMINAL=... uv run python -m app.vps
```

Implantacao no servidor: `deploy/INSTALAR.md`.

## Cadastro de rosto: o que e exigido

`POST /v1/alunos/{id}/rostos` (JPEG, PNG ou WEBP, ate 2 MB e 12 MP). Recusas voltam como
`{"erro": "<codigo>", "mensagem": "<texto em portugues>"}`:

| Status | `erro` | Quando |
|---|---|---|
| 422 | `nenhum_rosto`, `varios_rostos`, `imagem_invalida` | foto sem rosto, com mais de um, ou ilegivel |
| 422 | `rosto_pequeno` | largura < `max(LARGURA_MIN_ROSTO, LARGURA_MIN_CADASTRO)` (160 px) |
| 422 | `deteccao_fraca` | `det_score` < `DET_SCORE_MIN_CADASTRO` (0.7) |
| 422 | `rosto_de_lado` | giro estimado > `YAW_MAX_CADASTRO` (25 graus) |
| 422 | `imagem_borrada` | nitidez < `NITIDEZ_MIN_CADASTRO` (40) |
| 422 | `imagem_escura` / `imagem_estourada` | brilho fora de `BRILHO_MIN_CADASTRO`..`BRILHO_MAX_CADASTRO` (45..215) |
| 409 | `rosto_parecido_com_outro_aluno` | cosseno > `LIMIAR_DUPLICIDADE_CADASTRO` (0.55) com outro aluno |
| 413 | `imagem_grande_demais` | acima de `MAX_PIXELS_CADASTRO` (12 MP) |
| 503 | `servico_ocupado` | fila de inferencia cheia (`Retry-After`) |

Cada aluno guarda no maximo `VETORES_MAX_POR_ALUNO` (8) vetores; o cadastro seguinte substitui o mais
antigo (a resposta traz `"substituidos": n`).

## Reconhecimento: variaveis novas

| Variavel | Padrao | Efeito |
|---|---|---|
| `LARGURA_MIN_RECONHECER` | 80 | rosto menor que isso nao e tentado (camera de corredor: quem passa nao chega perto; medido na VPS: o detector acha rosto de 60 px) |
| `MAX_VETORES_QUADRO` | 3 | rostos vetorizados por quadro |
| `TTL_TRILHA_SEGUNDOS` | 1.0 | trilha sem aparecer e esquecida |
| `DISTANCIA_MAXIMA_TRILHA` | 0.5 | quanto o rosto pode andar entre quadros (em larguras) |
| `JANELA_VOTOS_SEGUNDOS` | 3.0 | votos mais antigos expiram |
| `CONCORDANCIA_COM_DESCONHECIDOS` | 0.5 | votos / (votos + quadros desconhecidos) minimo |
| `REVERIFICAR_SEGUNDOS` / `LIMIAR_MESMA_PESSOA` | 3.0 / 0.35 | revisita de quem ja foi confirmado |
| `FILA_MAX_INFERENCIA` / `ESPERA_MAX_INFERENCIA_SEGUNDOS` / `RETRY_AFTER_SEGUNDOS` | 2 / 5 / 1 | fila curta de inferencia |
| `MAX_PIXELS_RECONHECER` / `MAX_PIXELS_CADASTRO` | 2200000 / 12000000 | imagem acima disso: 413 |
| `LOG_CALIBRACAO` | sim | log JSON por decisao (`facial_vps.calibracao`) |

`LIMIAR_SIMILARIDADE` (0.45) e `MARGEM_MINIMA` (0.08) nao mudaram: so baixe depois de calibrar.

## Calibrar com dados reais

```bash
python -m app.vps.avaliar_offline <pasta>          # pasta/<aluno>/<fotos>; curva FAR/FRR e limiar sugerido
python -m app.vps.avaliar_offline <pasta> --json
```

Carrega o mesmo modelo do servico (CPU). Os logs `"evt":"trilha"` mostram melhor e segundo score de
cada decisao no uso real.
