#!/bin/sh
# Copia dei dati del backend: dati di auth, storage e public (formato che si ripristina,
# vedi ripristina.sh), schema per riferimento e file di Storage (foto e video).
# Il dump automatico della VPS (pg_dumpall) da solo NON basta: su un Supabase nuovo non
# si ripristina (prova del 10/12/2026 in docs/guida/produzione.md).
# Uso: sudo sh infra/scripts/backup.sh [cartella]   (predefinita /srv/backups/galluccio)
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="sh $INFRA/scripts/compose.sh"
BASE="${1:-/srv/backups/galluccio}"
DEST="$BASE/$(date -u +%Y%m%dT%H%M%SZ)"
umask 077
mkdir -p "$DEST"
$COMPOSE exec -T db pg_dump -U supabase_admin -h localhost -d postgres --data-only \
  --schema=auth --schema=storage --schema=public \
  --exclude-table=auth.schema_migrations --exclude-table=storage.migrations \
  | gzip > "$DEST/dati.sql.gz"
$COMPOSE exec -T db pg_dump -U supabase_admin -h localhost -d postgres --schema-only \
  | gzip > "$DEST/schema.sql.gz"
$COMPOSE exec -T storage tar -C /var/lib/storage -czf - . > "$DEST/storage.tar.gz"
gzip -t "$DEST/dati.sql.gz" "$DEST/schema.sql.gz" "$DEST/storage.tar.gz"
# Le copie locali servono solo a passare dal backup cifrato della macchina: ne teniamo 14 giorni.
find "$BASE" -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "Backup in $DEST"
