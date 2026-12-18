#!/usr/bin/env bash
# Backup diario do VPS: banco (pg_dump) + rostos do facial-vps. Roda como root, 03:15, via /etc/cron.d/flowfight-backup.
# Guarda 14 dias em /var/backups/flowfight. ATENCAO: isto protege de erro e de disco corrompido, NAO da perda do VPS inteiro:
# copie /var/backups/flowfight para fora (ou use o snapshot do Hostinger) para isso.
set -euo pipefail
DEST=/var/backups/flowfight
DIA=$(date +%Y-%m-%d)
mkdir -p "$DEST" && chmod 700 "$DEST"
cd /opt/supabase
set -a; . ./.env; set +a
docker compose exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" db pg_dump -h localhost -U supabase_admin -d postgres --no-owner --clean --if-exists \
  | gzip > "$DEST/banco-$DIA.sql.gz"
tar -C /home/portal/facial-vps -czf "$DEST/rostos-$DIA.tar.gz" dados 2>/dev/null || true
chmod 600 "$DEST"/*
find "$DEST" -type f -mtime +14 -delete
echo "$(date -Is) backup ok: $(ls -1 "$DEST" | wc -l) arquivos, $(du -sh "$DEST" | cut -f1)"
