#!/bin/sh
# Applica al database di produzione le migrazioni di supabase/migrations/ non ancora applicate,
# in ordine, ognuna in una sola transazione. Le registra nella stessa tabella della CLI di
# Supabase (supabase_migrations.schema_migrations). Non esegue mai supabase/seed.sql.
# Poi dà al ruolo postino la sua password e riavvia il postino (se è acceso).
# Uso: sudo sh infra/scripts/migrazioni.sh [--prova] [--fino-a <versione>]
#   --prova: elenca soltanto. --fino-a: si ferma dopo quella migrazione (le 14 cifre all'inizio del
#   nome del file), per portare un database nuovo allo schema di un backup più vecchio (ripristina.sh).
set -eu
uso() { echo "Uso: migrazioni.sh [--prova] [--fino-a <versione di 14 cifre>]" >&2; exit 1; }
prova=0
fino_a=""
while [ $# -gt 0 ]; do
  case "$1" in
    --prova) prova=1 ;;
    --fino-a)
      shift
      fino_a="${1:-}"
      case "$fino_a" in '' | *[!0-9]*) uso ;; esac
      [ "${#fino_a}" -eq 14 ] || uso ;;
    *) uso ;;
  esac
  shift
done
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
MIGRAZIONI="$INFRA/../supabase/migrations"
ENV_FILE="${GALLUCCIO_ENV:-/etc/galluccio/secrets/supabase.env}"
COMPOSE="sh $INFRA/scripts/compose.sh"
if [ -n "$fino_a" ]; then
  set -- "$MIGRAZIONI/$fino_a"_*.sql
  [ -r "$1" ] || { echo "Nessuna migrazione $fino_a in questa versione del codice: serve un tag più nuovo." >&2; exit 1; }
fi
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
  if [ -n "$fino_a" ] && [ "$version" -gt "$fino_a" ]; then break; fi
  if printf '%s\n' "$applicate" | grep -qx "$version"; then continue; fi
  if [ "$prova" = 1 ]; then echo "da applicare: $base"; continue; fi
  echo "applico $base"
  { echo "set client_min_messages = warning;"; cat "$file"; printf "\ninsert into supabase_migrations.schema_migrations (version, name) values ('%s', '%s');\n" "$version" "$name"; } \
    | psql_db --single-transaction
  applicate_ora=$((applicate_ora + 1))
done
# Il ruolo "postino" nasce senza accesso (0023): qui riceve la password del file dei segreti
# (POSTINO_DB_PASSWORD), la stessa che segreti-postino.sh scrive per il container. Si rifà a ogni
# lancio, così vale anche su un database nuovo o ripristinato. A Postgres arriva solo il verificatore
# SCRAM calcolato qui (scram.py): la password in chiaro non finisce in log o statistiche.
password_postino=0
if [ "$prova" = 0 ] && [ "$(psql_db -At -c "select count(*) from pg_roles where rolname = 'postino'")" = 1 ]; then
  . "$INFRA/scripts/valore-env.sh"
  password="$(valore_env "$ENV_FILE" POSTINO_DB_PASSWORD)"
  case "$password" in
    '' | *[!A-Za-z0-9]*)
      echo "POSTINO_DB_PASSWORD manca o contiene caratteri diversi da lettere e cifre: il postino non può collegarsi" >&2
      exit 1 ;;
  esac
  verificatore="$(printf '%s' "$password" | python3 -I "$INFRA/scripts/scram.py")"
  case "$verificatore" in
    SCRAM-SHA-256\$4096:*) ;;
    *) echo "Calcolo del verificatore SCRAM non riuscito" >&2; exit 1 ;;
  esac
  printf "alter role postino with login password '%s';\n" "$verificatore" | psql_db
  echo "ruolo postino: accesso con la password del file dei segreti"
  password_postino=1
fi
# Le impostazioni dei ruoli (per esempio i tempi massimi del postino, migrazione 0025) e la password
# valgono solo per le connessioni nuove: si riavviano i servizi che si collegano a Postgres con un
# ruolo proprio. Il postino non ha stato (consegna "almeno una volta", ADR 0005), e il riavvio gli
# fa rileggere anche il file della password, che segreti-postino.sh sostituisce quando cambia.
if [ "$applicate_ora" -gt 0 ] || [ "$password_postino" = 1 ]; then
  for servizio in postino; do
    if $COMPOSE ps --services --status running | grep -qx "$servizio"; then
      echo "riavvio $servizio (ruolo aggiornato)"
      $COMPOSE restart "$servizio"
    fi
  done
fi
echo "Migrazioni aggiornate: $applicate_ora applicate."
