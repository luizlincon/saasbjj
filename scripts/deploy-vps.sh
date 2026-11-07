#!/usr/bin/env bash
# Deploy do portal na VPS "nexus" (Debian). Roda do PC de desenvolvimento.
#   bash scripts/deploy-vps.sh
# Requer SSH por chave em DEPLOY_HOST. Nao toca no ~/portal/.env (segredos ficam so no servidor).
set -euo pipefail

HOST="${DEPLOY_HOST:-luis@192.168.0.25}"
cd "$(dirname "$0")/.."

# O Lovable builda para Cloudflare por padrao; aqui forcamos Node sem mexer no vite.config.ts.
NITRO_PRESET=node-server bun run build

ssh "$HOST" 'rm -rf ~/portal/app-new && mkdir -p ~/portal/app-new/node_modules'
tar -C .output -cf - . | ssh "$HOST" 'tar -C ~/portal/app-new -xf -'
# O build deixa `tslib` como dependencia externa e o servidor nao tem npm.
tar -C node_modules -cf - tslib | ssh "$HOST" 'tar -C ~/portal/app-new/node_modules -xf -'

ssh "$HOST" '
  set -e
  cd ~/portal
  rm -rf app-old && mv app app-old && mv app-new app
  systemctl --user restart portal-checkmat.service
  sleep 4
  if curl -fsS -o /dev/null http://127.0.0.1:3100/; then
    echo "OK: portal no ar (versao anterior guardada em ~/portal/app-old)"
  else
    echo "FALHOU: voltando a versao anterior" >&2
    rm -rf app && mv app-old app
    systemctl --user restart portal-checkmat.service
    exit 1
  fi
'
