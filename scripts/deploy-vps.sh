#!/usr/bin/env bash
# Deploy do portal no VPS (Hostinger, Ubuntu). Roda do PC de desenvolvimento.
#   DEPLOY_HOST=usuario@servidor bash scripts/deploy-vps.sh
# Requer SSH por chave em DEPLOY_HOST. Nao toca no ~/portal/.env (segredos ficam so no servidor).
set -euo pipefail

# Sem servidor padrao de proposito: este repositorio e o SaaS FlowFight e NAO pode cair por engano no servidor da Progressive.
HOST="${DEPLOY_HOST:?Defina DEPLOY_HOST (usuario@servidor) do servidor do SaaS FlowFight}"
cd "$(dirname "$0")/.."

# Trava local: dois deploys ao mesmo tempo (duas abas/terminais) se atropelavam no app-new.
exec 9>".deploy.lock"
flock -n 9 || { echo "Outro deploy em andamento (trava local)." >&2; exit 1; }

# O build embute o endereco do banco no navegador (VITE_*). SUPABASE_URL do .env do servidor manda
# (Supabase hospedado ou local); sem ela, usa o PUBLIC_SITE_URL (Supabase atras do Caddy do portal).
SUPABASE_URL_SERVIDOR=$(ssh "$HOST" "grep ^SUPABASE_URL= ~/portal/.env | cut -d= -f2- || true")
SITE_URL=$(ssh "$HOST" "grep ^PUBLIC_SITE_URL= ~/portal/.env | cut -d= -f2-")
ANON_KEY=$(ssh "$HOST" "grep ^SUPABASE_PUBLISHABLE_KEY= ~/portal/.env | cut -d= -f2-")
VITE_SUPABASE_URL="${SUPABASE_URL_SERVIDOR:-$SITE_URL}" VITE_SUPABASE_PUBLISHABLE_KEY="$ANON_KEY" VITE_SUPABASE_PROJECT_ID=vps NITRO_PRESET=node-server bun run build

ssh "$HOST" 'rm -rf ~/portal/app-new && mkdir -p ~/portal/app-new/node_modules'
tar -C .output -cf - . | ssh "$HOST" 'tar -C ~/portal/app-new -xf -'
# O build deixa `tslib` como dependencia externa e o servidor nao tem npm.
tar -C node_modules -cf - tslib | ssh "$HOST" 'tar -C ~/portal/app-new/node_modules -xf -'

# Troca + health-check no servidor, com trava remota (outro PC deployando ao mesmo tempo).
ssh "$HOST" 'bash -s' <<'REMOTO'
set -euo pipefail
cd ~/portal
exec 9>".deploy.lock"
flock -n 9 || { echo "Outro deploy em andamento no servidor." >&2; exit 1; }

# 1o deploy nao tem app anterior: so guarda o antigo se ele existir.
rm -rf app-old
if [ -d app ]; then mv app app-old; fi
mv app-new app
systemctl --user restart portal-flowfight.service

# Health-check com retry (o Node demora a subir): portal respondendo E banco via PostgREST local.
ANON_KEY=$(grep ^SUPABASE_PUBLISHABLE_KEY= .env | cut -d= -f2- || true)
ok=0
for i in $(seq 1 15); do
  if curl -fsS -o /dev/null http://127.0.0.1:3100/; then ok=1; break; fi
  sleep 2
done
if [ "$ok" = 1 ] && [ -n "$ANON_KEY" ]; then
  # Rota que testa o banco: PostgREST local com a chave publica. Se o Supabase for hospedado, esta
  # checagem nao se aplica (porta 3000 nao responde) e vale so a do portal.
  if curl -fsS -o /dev/null -H "apikey: $ANON_KEY" http://127.0.0.1:3000/ 2>/dev/null; then
    echo "Banco local respondendo (PostgREST)."
  else
    echo "Aviso: PostgREST local nao respondeu (Supabase hospedado ou banco fora)." >&2
  fi
fi
if [ "$ok" = 1 ]; then
  echo "OK: portal no ar (versao anterior em ~/portal/app-old, se existia)"
else
  echo "FALHOU: voltando a versao anterior" >&2
  rm -rf app
  if [ -d app-old ]; then mv app-old app; systemctl --user restart portal-flowfight.service; fi
  exit 1
fi
REMOTO
