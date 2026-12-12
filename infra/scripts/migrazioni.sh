#!/bin/sh
# Applica al database di produzione le migrazioni di supabase/migrations/ non ancora applicate,
# in ordine, ognuna in una sola transazione. Le registra nella stessa tabella della CLI di
# Supabase (supabase_migrations.schema_migrations). Non esegue mai supabase/seed.sql.
# Se ne ha applicata almeno una, riavvia il postino (se è acceso), che legge i tempi del suo ruolo.
# Uso: sudo sh infra/scripts/migrazioni.sh [--prova]   (--prova: elenca soltanto)
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
MIGRAZIONI="$INFRA/../supabase/migrations"
ENV_FILE="${GALLUCCIO_ENV:-/etc/galluccio/secrets/supabase.env}"
COMPOSE="sh $INFRA/scripts/compose.sh"
psql_db() { $COMPOSE exec -T db psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q "$@"; }

psql_db -c "create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations
    (version text primary key, statements text[], name text);"
applicate="$(psql_db -At -c 'select version from supabase_migrations.schema_migrations')"

applicate_ora=0
for file in "$MIGRAZIONI"/*.sql; do
  base="$(basename "$file" .sql)"
  version="${base%%_*}"
  name="${base#*_}"
  if printf '%s\n' "$applicate" | grep -qx "$version"; then continue; fi
  if [ "${1:-}" = "--prova" ]; then echo "da applicare: $base"; continue; fi
  echo "applico $base"
  { echo "set client_min_messages = warning;"; cat "$file"; printf "\ninsert into supabase_migrations.schema_migrations (version, name) values ('%s', '%s');\n" "$version" "$name"; } \
    | psql_db --single-transaction
  applicate_ora=$((applicate_ora + 1))
done
# Le impostazioni dei ruoli (per esempio i tempi massimi del postino, migrazione 0025) valgono solo
# per le connessioni nuove: dopo una migrazione si riavviano i servizi che si collegano a Postgres
# con un ruolo proprio. Il postino non ha stato (consegna "almeno una volta", ADR 0005).
if [ "$applicate_ora" -gt 0 ]; then
  for servizio in postino; do
    if $COMPOSE ps --services --status running | grep -qx "$servizio"; then
      echo "riavvio $servizio (impostazioni del ruolo aggiornate)"
      $COMPOSE restart "$servizio"
    fi
  done
fi
# Il ruolo "postino" nasce senza accesso (0023): qui riceve la password del file dei segreti
# (POSTINO_DB_PASSWORD, la scrive segreti-postino.sh). Si rifà a ogni lancio, così vale anche su un
# database nuovo o ripristinato, ed è innocuo se la password non è cambiata. Il comando non finisce
# nei log di Postgres (log_statement e pgaudit spenti solo per questa transazione).
if [ "${1:-}" != "--prova" ] && [ "$(psql_db -At -c "select count(*) from pg_roles where rolname = 'postino'")" = 1 ]; then
  password="$(sed -n 's/^POSTINO_DB_PASSWORD=//p' "$ENV_FILE" | tail -n 1)"
  case "$password" in
    '' | *[!A-Za-z0-9]*)
      echo "POSTINO_DB_PASSWORD manca o contiene caratteri diversi da lettere e cifre: il postino non può collegarsi" >&2
      exit 1 ;;
  esac
  printf "begin;\nset local log_statement = 'none';\nset local pgaudit.log = 'none';\nalter role postino with login password '%s';\ncommit;\n" "$password" \
    | psql_db
  echo "ruolo postino: accesso con la password del file dei segreti"
fi
echo "Migrazioni aggiornate: $applicate_ora applicate."
