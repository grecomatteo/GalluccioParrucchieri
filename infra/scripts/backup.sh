#!/bin/sh
# Copia dei dati del backend: dati di auth, storage, public e private (formato che si
# ripristina, vedi ripristina.sh), elenco delle migrazioni applicate, elenco degli account eliminati,
# schema per riferimento e file di Storage (foto e video).
# Il dump automatico della VPS (pg_dumpall) da solo NON basta: su un Supabase nuovo non
# si ripristina (prova del 10/12/2026 in docs/guida/produzione.md).
# Uso: sudo sh infra/scripts/backup.sh [cartella]   (predefinita /srv/backups/galluccio)
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="sh $INFRA/scripts/compose.sh"
BASE="${1:-/srv/backups/galluccio}"
DEST="$BASE/$(date -u +%Y%m%dT%H%M%SZ)"
# Schemi con dati nostri. Se una migrazione crea tabelle in uno schema nuovo, il backup si
# ferma finché lo schema non viene aggiunto qui (e in ripristina.sh).
NOSTRI="auth storage public private"
INTERNI="extensions graphql graphql_public realtime _realtime supabase_functions vault pgsodium pgsodium_masks net cron supabase_migrations pgbouncer information_schema pg_catalog pg_toast"
fallisci() { echo "Backup NON riuscito: $1" >&2; exit 1; }
sql_lista() { printf "'%s'," $1 | sed 's/,$//'; }

scoperti="$($COMPOSE exec -T db psql -U supabase_admin -h localhost -d postgres -At -c \
  "select string_agg(distinct schemaname, ' ') from pg_tables
   where schemaname not in ($(sql_lista "$NOSTRI $INTERNI"))")"
[ -z "$scoperti" ] || fallisci "schemi con tabelle non coperti dal backup: $scoperti"

umask 077
mkdir -p "$DEST"
schemi=""
for s in $NOSTRI; do schemi="$schemi --schema=$s"; done
# Niente pipe: con /bin/sh l'esito di "a | b" è quello di b, e un dump interrotto
# sembrerebbe riuscito. I file si comprimono solo dopo il controllo.
# Le tabelle unlogged restano fuori: private.consegne_apple (0102) tiene per pochi minuti codici di
# Apple in chiaro, che dopo un ripristino non servirebbero a niente.
# shellcheck disable=SC2086
$COMPOSE exec -T db pg_dump -U supabase_admin -h localhost -d postgres --data-only $schemi \
  --no-unlogged-table-data \
  --exclude-table=auth.schema_migrations --exclude-table=storage.migrations > "$DEST/dati.sql"
$COMPOSE exec -T db pg_dump -U supabase_admin -h localhost -d postgres --schema-only > "$DEST/schema.sql"
# Lo schema da cui vengono i dati: ripristina.sh accetta solo un database con le stesse migrazioni.
$COMPOSE exec -T db psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q -At -c \
  "select version from supabase_migrations.schema_migrations order by version" > "$DEST/migrazioni.txt"
[ -s "$DEST/migrazioni.txt" ] || fallisci "elenco delle migrazioni vuoto"
# Elenco degli account eliminati (solo id e data, VPS-05): lo usa ripristina.sh per non far
# tornare, ripristinando un backup più vecchio, chi nel frattempo ha eliminato l'account.
# Si salva dopo il dump, così copre anche chi si è eliminato mentre il dump girava.
$COMPOSE exec -T db psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q -c \
  "\\copy (select id, eliminato_il from private.account_eliminati order by eliminato_il, id) to stdout with (format csv)" \
  > "$DEST/account_eliminati.csv"
for f in dati schema; do
  tail -n 5 "$DEST/$f.sql" | grep -q 'PostgreSQL database dump complete' || fallisci "$f.sql incompleto"
  gzip "$DEST/$f.sql"
done
$COMPOSE exec -T storage tar -C /var/lib/storage -czf - . > "$DEST/storage.tar.gz"
gzip -t "$DEST/storage.tar.gz"
# Le copie locali servono solo a passare dal backup cifrato della macchina: ne teniamo 14
# giorni. Si cancellano solo cartelle create da questo script, e solo dopo un backup riuscito.
find "$BASE" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*T[0-9]*Z' -mtime +14 -exec rm -rf {} +
echo "Backup in $DEST"
