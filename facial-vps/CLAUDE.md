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
