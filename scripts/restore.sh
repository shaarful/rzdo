#!/usr/bin/env bash
# Restore a backup made by scripts/backup.sh. This REPLACES the current data.
#
#   scripts/restore.sh /var/backups/rzdo/rzdo-db-<stamp>.dump [/var/backups/rzdo/rzdo-media-<stamp>.tar.gz]
#
# Run from the repository root. Stop the services that write first:
#   docker compose stop engine celery-worker celery-beat llm-worker
set -euo pipefail

dump="${1:?Give the database dump to restore}"
media="${2:-}"
project="${COMPOSE_PROJECT_NAME:-rzdo}"

read -r -p "This replaces the RZDO-EWS database${media:+ and media files}. Type RESTORE to continue: " answer
[ "$answer" = "RESTORE" ] || { echo "Nothing was changed."; exit 1; }

docker compose exec -T rzdodb sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "$dump"

if [ -n "$media" ]; then
  docker run --rm -i -v "${project}_media-data:/media" alpine \
    sh -c 'rm -rf /media/* && tar xzf - -C /media' < "$media"
fi

echo "restore: done. Start the services again: docker compose up -d"
