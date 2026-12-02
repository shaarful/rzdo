#!/usr/bin/env bash
# Back up the RZDO-EWS database and uploaded/generated files (Docker Compose deployment).
#
#   scripts/backup.sh [backup-folder]          default folder: /var/backups/rzdo
#
# Run from the repository root (next to compose.yml), for example nightly from cron:
#   15 2 * * * cd /opt/rzdo && scripts/backup.sh >> /var/log/rzdo-backup.log 2>&1
# Keeps BACKUP_KEEP_DAYS days (default 14). Copy the folder off the server as well.
set -euo pipefail

target="${1:-/var/backups/rzdo}"
keep_days="${BACKUP_KEEP_DAYS:-14}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
project="${COMPOSE_PROJECT_NAME:-rzdo}"
mkdir -p "$target"

# Database: PostgreSQL custom format, restorable with scripts/restore.sh.
docker compose exec -T rzdodb sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "$target/rzdo-db-$stamp.dump"

# Media: situation report PDFs and news images.
docker run --rm -v "${project}_media-data:/media:ro" -v "$target:/backup" alpine \
  tar czf "/backup/rzdo-media-$stamp.tar.gz" -C /media .

# A dump that is suspiciously small usually means pg_dump failed.
size=$(wc -c < "$target/rzdo-db-$stamp.dump")
if [ "$size" -lt 1024 ]; then
  echo "backup: database dump is only $size bytes, check it" >&2
  exit 1
fi

find "$target" -name 'rzdo-*' -mtime +"$keep_days" -delete
echo "backup: $target/rzdo-db-$stamp.dump ($size bytes) and rzdo-media-$stamp.tar.gz"
