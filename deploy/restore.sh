#!/bin/sh
# Wiederherstellung aus einem Backup (überschreibt die aktuelle Datenbank!)
#   ./deploy/restore.sh backups/crm-2026-11-30_0230.dump
set -eu
FILE="${1:?Aufruf: deploy/restore.sh <backup-datei>}"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file ${ENV_FILE:-.env.production}"
echo "ACHTUNG: Datenbank wird durch $FILE ersetzt. Fortfahren? (ja/nein)"
read -r answer
[ "$answer" = "ja" ] || exit 1
$COMPOSE stop app cron
$COMPOSE exec -T db sh -c 'dropdb -U crm --if-exists crm && createdb -U crm crm'
$COMPOSE exec -T db pg_restore -U crm -d crm --no-owner < "$FILE"
$COMPOSE start app cron
echo "Wiederhergestellt aus $FILE"
