#!/bin/sh
# Tägliches Backup der Datenbank (pg_dump, komprimiertes Custom-Format) nach /backups.
# Aufbewahrung: BACKUP_KEEP_DAYS Tage. Für echte Sicherheit /backups zusätzlich extern kopieren (siehe README).
set -eu
mkdir -p /backups

run_backup() {
  f="/backups/crm-$(date +%Y-%m-%d_%H%M).dump"
  pg_dump -Fc -f "$f.tmp" && mv "$f.tmp" "$f"
  echo "$(date -Iseconds) Backup OK: $f ($(du -h "$f" | cut -f1))"
  find /backups -name 'crm-*.dump' -mtime +"$BACKUP_KEEP_DAYS" -delete
}

if [ "${1:-}" = "now" ]; then run_backup; exit 0; fi

echo "Backup-Dienst: täglich um $BACKUP_TIME (Europe/Berlin), Aufbewahrung $BACKUP_KEEP_DAYS Tage"
while true; do
  now=$(date +%s)
  target=$(date -d "$(date +%Y-%m-%d) $BACKUP_TIME" +%s 2>/dev/null || date -D "%Y-%m-%d %H:%M" -d "$(date +%Y-%m-%d) $BACKUP_TIME" +%s)
  [ "$target" -le "$now" ] && target=$((target + 86400))
  sleep $((target - now))
  run_backup || echo "$(date -Iseconds) Backup FEHLGESCHLAGEN" >&2
done
