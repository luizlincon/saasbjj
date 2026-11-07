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
