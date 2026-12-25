#!/usr/bin/env bash
# Instala a Evolution API junto do FlowFight. Pode rodar de novo sem perder nada.
# Gera as chaves no proprio servidor (nao aparecem na tela). NAO mexe no Caddy nem na recepcao.
set -euo pipefail
BASE=/opt/flowfight; APP=$BASE/app; ENVF=$BASE/.env
[ -f "$ENVF" ] || { echo "ERRO: falta $ENVF"; exit 1; }
getenv() { sed -n "s/^$1=//p" "$ENVF" | tail -1; }
garante() { [ -n "$(getenv "$1")" ] || { sed -i "/^$1=/d" "$ENVF"; printf '\n%s=%s\n' "$1" "$2" >> "$ENVF"; }; }

cp -a "$ENVF" "$BASE/backups/env.bak.$(date +%Y%m%d%H%M%S)"
garante EVOLUTION_API_KEY "$(openssl rand -hex 32)"
garante EVOLUTION_DB_PASSWORD "$(openssl rand -hex 24)"
garante EVOLUTION_URL "http://evolution:8080"
garante EVOLUTION_INSTANCE "flowfight"
sed -i '/^WHATSAPP_PROVIDER=/d' "$ENVF"; printf 'WHATSAPP_PROVIDER=evolution\n' >> "$ENVF"
chmod 600 "$ENVF"

export FLOWFIGHT_BIND_IP=$(ip -4 addr show docker0 | awk '/inet /{split($2,a,"/"); print a[1]}')
export VITE_SUPABASE_URL="$(getenv VITE_SUPABASE_URL)" VITE_SUPABASE_PUBLISHABLE_KEY="$(getenv VITE_SUPABASE_PUBLISHABLE_KEY)"
DC=(docker compose -p flowfight --env-file "$ENVF" -f "$APP/deploy/docker-compose.flowfight.yml" -f "$APP/deploy/docker-compose.evolution.yml")
"${DC[@]}" up -d evolution-db evolution
"${DC[@]}" up -d --no-build portal   # recria o portal para ler as novas variaveis

for i in $(seq 1 60); do
  if docker exec flowfight-portal node -e 'fetch("http://evolution:8080/").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))'; then
    echo "EVOLUTION OK (tentativa $i)"; exit 0
  fi
  sleep 3
done
echo "ERRO: a Evolution nao respondeu"; docker logs --tail 40 flowfight-evolution; exit 1
