#!/bin/sh
# Ripristina un backup di backup.sh (dati di auth, storage, public, private e file) su un backend NUOVO (volumi vuoti), già avviato con
# compose.sh up -d e con le migrazioni applicate (migrazioni.sh). Si ferma se trova utenti.
# Uso: sudo sh infra/scripts/ripristina.sh <cartella del backup>
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="sh $INFRA/scripts/compose.sh"
SRC="${1:?Indica la cartella del backup}"
[ -r "$SRC/dati.sql.gz" ] || { echo "Manca $SRC/dati.sql.gz" >&2; exit 1; }
# Un file rovinato non deve arrivare a psql: caricherebbe solo una parte dei dati.
gzip -t "$SRC/dati.sql.gz"
gzip -dc "$SRC/dati.sql.gz" | tail -n 5 | grep -q 'PostgreSQL database dump complete' \
  || { echo "Backup incompleto: $SRC/dati.sql.gz" >&2; exit 1; }
psql_db() { $COMPOSE exec -T db psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q "$@"; }

utenti="$(psql_db -At -c 'select count(*) from auth.users')"
[ "$utenti" = "0" ] || { echo "Il database ha già $utenti utenti: ripristino solo su un backend nuovo." >&2; exit 1; }

# Le migrazioni possono aver inserito righe (per esempio le impostazioni del salone):
# si svuotano public e private e si caricano i dati salvati, tutto in una transazione.
{
  echo "set client_min_messages = warning;"
  echo "set session_replication_role = replica;"
  echo "do \$\$ declare t text; begin
    for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname in ('public', 'private')
    loop execute 'truncate ' || t || ' cascade'; end loop; end \$\$;"
  gzip -dc "$SRC/dati.sql.gz"
} | psql_db --single-transaction > /dev/null

if [ -r "$SRC/storage.tar.gz" ]; then
  gzip -t "$SRC/storage.tar.gz"
  $COMPOSE exec -T storage tar -C /var/lib/storage -xzf - < "$SRC/storage.tar.gz"
fi
echo "Ripristino completato: utenti $(psql_db -At -c 'select count(*) from auth.users'). Prova un login dall'app."
