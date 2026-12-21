#!/usr/bin/env bash
# Deploy do portal no VPS (Hostinger, Ubuntu). Roda do PC de desenvolvimento.
#   bash scripts/deploy-vps.sh
# Requer SSH por chave em DEPLOY_HOST. Nao toca no ~/portal/.env (segredos ficam so no servidor).
set -euo pipefail

# Sem servidor padrao de proposito: este repositorio e o SaaS FlowFight e NAO pode cair por engano no servidor da Progressive.
HOST="${DEPLOY_HOST:?Defina DEPLOY_HOST (usuario@servidor) do servidor do SaaS FlowFight}"
cd "$(dirname "$0")/.."

# O build embute o endereco do banco no navegador (VITE_*): usa o do VPS, lendo a chave publica do .env do servidor.
# (A chave "anon" e publica; a service_role nunca sai do servidor.)
SITE_URL=$(ssh "$HOST" "grep ^PUBLIC_SITE_URL= ~/portal/.env | cut -d= -f2-")
ANON_KEY=$(ssh "$HOST" "grep ^SUPABASE_PUBLISHABLE_KEY= ~/portal/.env | cut -d= -f2-")
VITE_SUPABASE_URL="$SITE_URL" VITE_SUPABASE_PUBLISHABLE_KEY="$ANON_KEY" VITE_SUPABASE_PROJECT_ID=vps   NITRO_PRESET=node-server bun run build

ssh "$HOST" 'rm -rf ~/portal/app-new && mkdir -p ~/portal/app-new/node_modules'
tar -C .output -cf - . | ssh "$HOST" 'tar -C ~/portal/app-new -xf -'
# O build deixa `tslib` como dependencia externa e o servidor nao tem npm.
tar -C node_modules -cf - tslib | ssh "$HOST" 'tar -C ~/portal/app-new/node_modules -xf -'

ssh "$HOST" '
  set -e
  cd ~/portal
  rm -rf app-old && mv app app-old && mv app-new app
  systemctl --user restart portal-flowfight.service
  sleep 4
  if curl -fsS -o /dev/null http://127.0.0.1:3100/; then
    echo "OK: portal no ar (versao anterior guardada em ~/portal/app-old)"
  else
    echo "FALHOU: voltando a versao anterior" >&2
    rm -rf app && mv app-old app
    systemctl --user restart portal-flowfight.service
    exit 1
  fi
'
