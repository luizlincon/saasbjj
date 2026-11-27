# Instalar o facial-vps no servidor

Passo a passo para o `nexus` (Debian 13, usuario `luis`, sem Docker). Este
arquivo so descreve: nada aqui e executado pelo repositorio. Escuta apenas em
`127.0.0.1:8100`; quem fala com a internet e o Caddy do portal.

## 1. Pre-requisitos

- `uv` na conta `luis` (instala em `/home/luis/.local/bin/uv`, sem root):

  ```bash
  curl -LsSf https://astral.sh/uv/install.sh | sh
  /home/luis/.local/bin/uv --version
  ```

- Pacotes de sistema para OpenCV/ONNX (se faltar algo, o `verificar` acusa):

  ```bash
  sudo apt install -y git libgomp1
  ```

## 2. Codigo

```bash
cd ~
git clone <URL-do-repositorio-privado-facial-vps> facial-vps   # ou copie a pasta
cd ~/facial-vps
uv sync          # baixa o Python 3.12 e as dependencias (uv.lock fixa as versoes)
```

## 3. Segredos e ambiente

Gere os dois segredos **sem imprimi-los** na tela e grave direto no `.env`:

```bash
cd ~/facial-vps
umask 077
cat > .env <<EOF
SEGREDO_SITE=$(openssl rand -hex 32)
SEGREDO_TERMINAL=$(openssl rand -hex 32)
URL_SITE_MATCH=http://127.0.0.1:3100/api/public/facial-match
HOST=127.0.0.1
PORTA=8100
EOF
chmod 600 .env
```

O portal precisa dos MESMOS valores em `~/portal/.env`:

| facial-vps | portal |
|---|---|
| `SEGREDO_SITE` | `FACIAL_SHARED_SECRET` |
| `SEGREDO_TERMINAL` | `FACIAL_TERMINAL_SECRET` |
| `HOST`:`PORTA` | `FACIAL_API_URL=http://127.0.0.1:8100` |

Copie sem expor: por exemplo
`grep '^SEGREDO_SITE=' .env | cut -d= -f2- | sed 's/^/FACIAL_SHARED_SECRET=/' >> ~/portal/.env`
(e analogo para o terminal). Nao cole segredos em chat, issue ou commit.
`.env` e `dados/` estao no `.gitignore` e nunca devem ser versionados.

## 4. Primeiro uso do modelo (~280 MB)

O ArcFace (`buffalo_l`) baixa sozinho na primeira carga, para
`~/.insightface/models/`. Faca isso agora, nao com a academia esperando:

```bash
cd ~/facial-vps
set -a; . ./.env; set +a
uv run python -m app.vps.verificar
```

Tem de terminar em `Tudo certo.` (avisos sao aceitaveis; falhas, nao). Com
banco novo, o aviso "nenhum rosto cadastrado ainda" e normal.

## 5. Servico systemd (de usuario)

```bash
mkdir -p ~/.config/systemd/user
cp ~/facial-vps/deploy/facial-vps.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now facial-vps
loginctl enable-linger luis      # sobe no boot, sem sessao aberta (pede sudo)

systemctl --user status facial-vps
journalctl --user -u facial-vps -f
```

Teste local (sem auth, nao expoe dados pessoais):

```bash
curl -s http://127.0.0.1:8100/v1/saude
# {"modelo":"buffalo_l","alunos":0,"rostos":0,"pendentes":0}
```

Rode **um unico processo** (nada de `--workers`): o voto de 5 quadros vive em
memoria.

## 6. Caddy (HTTPS publico)

O `deploy/Caddyfile` do portal ja publica a API em `/facial/*` e remove o
prefixo:

```
handle_path /facial/* {
	request_body { max_size 3MB }
	reverse_proxy 127.0.0.1:8100
}
```

Depois de ligar o Caddy (so quando o DNS de `app.progressivebjj.com.br`
resolver e as portas 80/443 estiverem redirecionadas):

```bash
curl -s https://app.progressivebjj.com.br/facial/v1/saude
```

## 7. Dados, backup e exclusao

- `~/facial-vps/dados/` e o **unico lugar** com os rostos (vetores no SQLite e
  recortes em `dados/faces/`). Faca backup periodico e trate como dado sensivel
  (LGPD). Nao copie para nuvem publica nem para o Git.
- Excluir a biometria de um aluno pelo portal apaga vetores e recortes de
  verdade (`DELETE /v1/alunos/{id}/biometria`).
- As imagens da camera nao sao gravadas; so os recortes do cadastro.

## 8. Calibracao

`LIMIAR_SIMILARIDADE` (0.45), `MARGEM_MINIMA` (0.08), `FRAMES_CONCORDANTES` (5),
`LARGURA_MIN_ROSTO` (110), `LARGURA_MIN_RECONHECER` (80) e `LARGURA_MIN_CADASTRO` (160) podem ser ajustados no `.env` e valem apos
`systemctl --user restart facial-vps`. Mexa so com dados reais da academia:
afrouxar demais e o caminho mais curto para chamar um aluno pelo nome de outro.
Os logs de decisao (`journalctl --user -u facial-vps | grep "\"evt\""`) e o
`python -m app.vps.avaliar_offline <pasta>` dao os dados para isso; variaveis novas no README.

## 9. Atualizar

```bash
cd ~/facial-vps && git pull && uv sync
systemctl --user restart facial-vps
```

## 10. VPS separada do site (site hospedado no Lovable)

Os passos 1 a 9 descrevem o `nexus`, onde site e servico ficam atras do mesmo
Caddy e dominio. Quando o **site fica no Lovable** e o servico numa VPS propria,
os dominios sao diferentes e o navegador do terminal precisa de CORS.

1. **DNS:** registro A `facial.<dominio>` -> IP da VPS. Portas 80/443 abertas; o
   servico segue escutando so em `127.0.0.1:8100`.
2. **Caddy** (certificado automatico), `/etc/caddy/Caddyfile`:

   ```
   facial.progressivebjj.com.br {
   	request_body { max_size 3MB }
   	reverse_proxy 127.0.0.1:8100
   }
   ```

3. **`.env` do servico** (alem dos passos 3):

   ```
   ORIGENS_PERMITIDAS=https://<dominio-publico-do-site>
   URL_SITE_MATCH=https://<dominio-publico-do-site>/api/public/facial-match
   ```

   `ORIGENS_PERMITIDAS` aceita varias origens separadas por virgula (so
   esquema + dominio, sem barra final nem caminho; `*` e recusado e o servico nao
   sobe). Vazio = sem CORS (caso do `nexus`). Reinicie o servico depois de mudar.
4. **No Lovable/Cloudflare**, variavel de **build**
   `VITE_FACIAL_API_BASE=https://facial.progressivebjj.com.br` e variaveis de
   **servidor** `FACIAL_API_URL` (mesma URL), `FACIAL_SHARED_SECRET` (= `SEGREDO_SITE`)
   e `FACIAL_TERMINAL_SECRET` (= `SEGREDO_TERMINAL`).
5. **Teste do navegador** (preflight; deve devolver `access-control-allow-origin`
   com a origem do site):

   ```bash
   curl -si -X OPTIONS https://facial.progressivebjj.com.br/v1/reconhecer \
     -H 'Origin: https://<dominio-publico-do-site>' \
     -H 'Access-Control-Request-Method: POST' \
     -H 'Access-Control-Request-Headers: authorization,content-type'
   ```

O CORS libera so `POST`/`GET` e os cabecalhos `Authorization` e `Content-Type`.
`X-Facial-Secret` (cadastro/exclusao) **nao** e liberado: essas rotas sao so de
servidor para servidor e nunca devem ser chamadas pelo navegador.
