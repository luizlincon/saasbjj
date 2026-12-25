#!/usr/bin/env bash
# Instalacao isolada do FlowFight na VPS compartilhada com a Recepcao IA.
# Unico contato com a recepcao: bloco gerenciado no Caddyfile dela, com backup,
# validate, reload gracioso, teste antes/depois e rollback completo em falha.
set -euo pipefail
if [ -z "${FF_REEXEC:-}" ]; then cp "$0" /tmp/install-flowfight.$$ && FF_REEXEC=1 exec bash /tmp/install-flowfight.$$ "$@"; fi
[ "$(hostname)" = "srv2306349" ] || { echo "ERRO: hostname nao e srv2306349, abortando"; exit 1; }
BASE=/opt/flowfight; APP=$BASE/app; ENVF=$BASE/.env; CADDYFILE=/opt/recepcao/Caddyfile
mkdir -p "$BASE/backups"; chmod 700 "$BASE/backups"
[ -f "$ENVF" ] || { echo "ERRO: falta $ENVF (600) com as chaves do Supabase"; exit 1; }
chmod 600 "$ENVF"
# Le so as variaveis publicas de build, sem executar o .env como shell.
getenv() { grep -E "^$1=" "$ENVF" | tail -1 | cut -d= -f2-; }
for v in SUPABASE_URL SUPABASE_PUBLISHABLE_KEY SUPABASE_SERVICE_ROLE_KEY VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY; do
  [ -n "$(getenv "$v")" ] || { echo "ERRO: $v vazia no .env"; exit 1; }
done
# Segredo da rota interna do agendador; gerado uma vez, antes de o container ler o .env.
[ -n "$(getenv AVISOS_CRON_SECRET)" ] || printf '\nAVISOS_CRON_SECRET=%s\n' "$(openssl rand -hex 32)" >> "$ENVF"
export VITE_SUPABASE_URL="$(getenv VITE_SUPABASE_URL)" VITE_SUPABASE_PUBLISHABLE_KEY="$(getenv VITE_SUPABASE_PUBLISHABLE_KEY)"
AVAIL=$(free -m | awk '/^Mem:/{print $7}')
[ "$AVAIL" -ge 1800 ] || { echo "ERRO: RAM disponivel ${AVAIL}MB < 1800MB, nao buildo para nao derrubar a recepcao"; exit 1; }
# A recepcao pode exigir login (401/403): "responde" = qualquer HTTP entre 200 e 499. Fora do ar (000) ou 5xx = falha.
vivo() { c=$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$1" || true); echo "$2 HTTP $c"; [ "${c:-0}" -ge 200 ] && [ "${c:-0}" -lt 500 ]; }
echo "Baseline recepcao:"; vivo https://recepcao.mindbarber.com.br/ "recepcao antes" || { echo "ERRO: recepcao ja nao responde antes, abortando sem tocar"; exit 1; }
if [ -d "$APP/.git" ]; then git -C "$APP" fetch origin landing-saas && git -C "$APP" checkout landing-saas && git -C "$APP" reset --hard origin/landing-saas;
else git clone --branch landing-saas --depth 1 https://github.com/luizlincon/saasbjj.git "$APP"; fi
BIND_IP=$(ip -4 addr show docker0 | awk '/inet /{split($2,a,"/"); print a[1]}')
[ -n "$BIND_IP" ] || { echo "ERRO: sem IP do docker0"; exit 1; }
export FLOWFIGHT_BIND_IP="$BIND_IP"
echo "Bind do portal: $BIND_IP:3100 (so rede docker, nao publico)"
systemd-run --scope -p MemoryMax=1400M -p CPUQuota=70% nice -n 10 docker compose -p flowfight -f "$APP/deploy/docker-compose.flowfight.yml" build
docker compose -p flowfight -f "$APP/deploy/docker-compose.flowfight.yml" up -d
for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://$BIND_IP:3100/"; then echo "Portal respondeu na tentativa $i"; break; fi
  [ "$i" = 30 ] && { echo "ERRO: portal nao respondeu"; docker logs --tail 50 flowfight-portal; exit 1; }
  sleep 2
done
BAK="$BASE/backups/Caddyfile.bak.$(date +%Y%m%d%H%M%S)"; cp -a "$CADDYFILE" "$BAK"; echo "Backup Caddyfile: $BAK"
rollback() { echo "ROLLBACK do Caddyfile"; cat "$BAK" > "$CADDYFILE"; docker exec recepcao-caddy-1 caddy reload --config /etc/caddy/Caddyfile || true; }
# Remove bloco gerenciado anterior (se houver) preservando o inode, depois anexa o atual.
if grep -q '# BEGIN flowfight' "$CADDYFILE"; then
  TMP=$(mktemp); sed '/# BEGIN flowfight/,/# END flowfight/d' "$CADDYFILE" > "$TMP"; cat "$TMP" > "$CADDYFILE"; rm -f "$TMP"
fi
cat >> "$CADDYFILE" <<EOF
# BEGIN flowfight
app.flowfight.com.br {
	request_body {
		max_size 10MB
	}
	header {
		X-Content-Type-Options nosniff
		X-Frame-Options DENY
		Referrer-Policy strict-origin-when-cross-origin
		-Server
	}
	@interno path /api/internal/*
	respond @interno 404
	reverse_proxy $BIND_IP:3100
}
# END flowfight
EOF
docker exec recepcao-caddy-1 caddy validate --config /etc/caddy/Caddyfile || { rollback; echo "ERRO: validate falhou"; exit 1; }
docker exec recepcao-caddy-1 caddy reload --config /etc/caddy/Caddyfile || { rollback; echo "ERRO: reload falhou"; exit 1; }
echo "Caddy recarregado (sem restart)"
OK=0
for i in $(seq 1 20); do
  if curl -fsS -o /dev/null https://app.flowfight.com.br/; then OK=1; break; fi; sleep 6
done
vivo https://recepcao.mindbarber.com.br/ "recepcao depois" || { rollback; echo "ERRO: recepcao caiu depois, rollback feito"; exit 1; }
[ "$OK" = 1 ] || { echo "ERRO: app.flowfight.com.br nao respondeu HTTPS (certificado?) - vhost mantido, investigar"; docker logs --tail 30 recepcao-caddy-1; exit 1; }
curl -fsS -o /dev/null -w "app.flowfight.com.br HTTP %{http_code}\n" https://app.flowfight.com.br/
# Agendador: sem ele nao ha geracao de mensalidades, avisos nem suspensao de inadimplentes. Chama o portal direto
# (o Caddy responde 404 a /api/internal/*); o segredo vai ao curl por stdin, fora da linha de comando.
cat > /etc/systemd/system/flowfight-avisos.service <<EOF
[Unit]
Description=FlowFight: mensalidades e avisos
[Service]
Type=oneshot
ExecStart=/bin/sh -c 'sed -n "s/^AVISOS_CRON_SECRET=/x-avisos-secret: /p" $ENVF | tail -1 | curl -fsS -m 600 -X POST -H @- http://$BIND_IP:3100/api/internal/avisos/processar'
EOF
cat > /etc/systemd/system/flowfight-avisos.timer <<EOF
[Unit]
Description=FlowFight a cada 15 minutos
[Timer]
OnCalendar=*:0/15
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now flowfight-avisos.timer
systemctl start flowfight-avisos.service && echo "Agendador OK" || echo "AVISO: agendador falhou, ver journalctl -u flowfight-avisos"
docker ps --format '{{.Names}} {{.Status}}' | grep -E 'flowfight|recepcao'
echo "INSTALACAO OK"
