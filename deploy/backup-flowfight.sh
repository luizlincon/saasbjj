#!/usr/bin/env bash
# Backup diario do VPS: banco (pg_dump) + rostos do facial-vps. Roda como root, 03:15, via /etc/cron.d/flowfight-backup.
# Guarda 14 dias em /var/backups/flowfight.
#
# P0: backup CIFRADO e com checksum. Configure no ambiente do cron (arquivo root-only, fora do git):
#   BACKUP_SENHA=<senha forte guardada FORA do VPS>     obrigatoria; sem ela o backup FALHA (fechado)
#   BACKUP_SEM_CIFRAGEM=1                               so para teste local consciente, nunca em producao
#   BACKUP_RSYNC_DESTINO=usuario@host:/caminho/         copia externa opcional (sem destino inventado)
# Sem copia externa isto protege de erro/disco, NAO da perda do VPS inteiro.
# Restaurar: openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_SENHA -in banco-AAAA-MM-DD.sql.gz.enc | gunzip | psql ...
# Teste o restore num banco descartavel antes de precisar dele.
set -euo pipefail
umask 077
DEST=/var/backups/flowfight
DIA=$(date +%Y-%m-%d)

if [ -z "${BACKUP_SENHA:-}" ] && [ "${BACKUP_SEM_CIFRAGEM:-}" != "1" ]; then
  echo "BACKUP_SENHA nao configurada: backup recusado (nao gravo banco+biometria em claro)." >&2
  exit 1
fi

mkdir -p "$DEST" && chmod 700 "$DEST"
cd /opt/supabase
# Sem `source .env` como root: le so a senha do banco, sem executar o arquivo.
POSTGRES_PASSWORD=$(grep ^POSTGRES_PASSWORD= .env | cut -d= -f2-)
[ -n "$POSTGRES_PASSWORD" ] || { echo "POSTGRES_PASSWORD ausente em /opt/supabase/.env" >&2; exit 1; }

cifrar() { # stdin -> arquivo final cifrado (ou claro so no modo de teste explicito)
  local destino="$1"
  if [ -n "${BACKUP_SENHA:-}" ]; then
    openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_SENHA -out "$destino.enc"
  else
    cat > "$destino"
  fi
}

docker compose exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" db pg_dump -h localhost -U supabase_admin -d postgres --no-owner --clean --if-exists \
  | gzip | cifrar "$DEST/banco-$DIA.sql.gz"

if [ -d /home/portal/facial-vps/dados ]; then
  tar -C /home/portal/facial-vps -czf - dados | cifrar "$DEST/rostos-$DIA.tar.gz"
else
  echo "Aviso: /home/portal/facial-vps/dados nao existe; backup so do banco." >&2
fi

chmod 600 "$DEST"/*
# Checksum de tudo que foi gerado hoje (confere integridade e a copia externa).
(cd "$DEST" && sha256sum banco-"$DIA".* rostos-"$DIA".* > "checksums-$DIA.sha256" 2>/dev/null || sha256sum banco-"$DIA".* > "checksums-$DIA.sha256")
chmod 600 "$DEST/checksums-$DIA.sha256"

if [ -n "${BACKUP_RSYNC_DESTINO:-}" ]; then
  # nullglob: rostos do dia podem não existir; glob sem match não pode virar nome literal e quebrar o rsync.
  shopt -s nullglob
  arquivos=("$DEST"/banco-"$DIA".* "$DEST"/rostos-"$DIA".* "$DEST/checksums-$DIA.sha256")
  shopt -u nullglob
  rsync -a "${arquivos[@]}" "$BACKUP_RSYNC_DESTINO"
fi

find "$DEST" -type f -mtime +14 -delete
echo "$(date -Is) backup ok: $(ls -1 "$DEST" | wc -l) arquivos, $(du -sh "$DEST" | cut -f1)"
