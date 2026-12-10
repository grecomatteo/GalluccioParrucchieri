#!/bin/sh
# Applica al database di produzione le migrazioni di supabase/migrations/ non ancora applicate,
# in ordine, ognuna in una sola transazione. Le registra nella stessa tabella della CLI di
# Supabase (supabase_migrations.schema_migrations). Non esegue mai supabase/seed.sql.
# Uso: sudo sh infra/scripts/migrazioni.sh [--prova]   (--prova: elenca soltanto)
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
MIGRAZIONI="$INFRA/../supabase/migrations"
COMPOSE="sh $INFRA/scripts/compose.sh"
psql_db() { $COMPOSE exec -T db psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q "$@"; }

psql_db -c "create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations
    (version text primary key, statements text[], name text);"
applicate="$(psql_db -At -c 'select version from supabase_migrations.schema_migrations')"

for file in "$MIGRAZIONI"/*.sql; do
  base="$(basename "$file" .sql)"
  version="${base%%_*}"
  name="${base#*_}"
  if printf '%s\n' "$applicate" | grep -qx "$version"; then continue; fi
  if [ "${1:-}" = "--prova" ]; then echo "da applicare: $base"; continue; fi
  echo "applico $base"
  { echo "set client_min_messages = warning;"; cat "$file"; printf "\ninsert into supabase_migrations.schema_migrations (version, name) values ('%s', '%s');\n" "$version" "$name"; } \
    | psql_db --single-transaction
done
echo "Migrazioni aggiornate."
