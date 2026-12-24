#!/bin/sh
# Ripristina un backup di backup.sh (dati di auth, storage, public, private e file) su un backend NUOVO (volumi vuoti), già avviato con
# compose.sh up -d e con le stesse migrazioni del backup (migrazioni.sh --fino-a <ultima del backup>).
# Si ferma se trova utenti o uno schema diverso. Dopo, migrazioni.sh applica quelle più nuove.
# Poi rifà l'eliminazione degli account eliminati dopo quel backup (VPS-05): legge gli elenchi
# account_eliminati.csv del backup stesso e di tutti i backup più recenti nella stessa cartella,
# più gli elenchi passati a mano (per esempio esportati dal database vecchio, se si legge ancora).
# Uso: sudo sh infra/scripts/ripristina.sh <cartella del backup> [altro elenco.csv ...]
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE="sh $INFRA/scripts/compose.sh"
SRC="${1:?Indica la cartella del backup}"
shift
SRC="${SRC%/}"
[ -r "$SRC/dati.sql.gz" ] || { echo "Manca $SRC/dati.sql.gz" >&2; exit 1; }
# Un file rovinato non deve arrivare a psql: caricherebbe solo una parte dei dati.
gzip -t "$SRC/dati.sql.gz"
gzip -dc "$SRC/dati.sql.gz" | tail -n 5 | grep -q 'PostgreSQL database dump complete' \
  || { echo "Backup incompleto: $SRC/dati.sql.gz" >&2; exit 1; }
psql_db() { $COMPOSE exec -T db psql -U supabase_admin -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q "$@"; }

# Elenchi degli account eliminati: questo backup, i più recenti accanto (i nomi sono date UTC,
# quindi l'ordine alfabetico è quello del tempo) e quelli passati a mano.
NOME="$(basename "$SRC")"
elenchi=""
for dir in "$(dirname "$SRC")"/[0-9]*T[0-9]*Z; do
  [ -r "$dir/account_eliminati.csv" ] || continue
  if [ "$(basename "$dir")" = "$NOME" ] || expr "$(basename "$dir")" \> "$NOME" > /dev/null; then
    elenchi="$elenchi $dir/account_eliminati.csv"
  fi
done
for extra in "$@"; do
  [ -r "$extra" ] || { echo "Elenco non leggibile: $extra" >&2; exit 1; }
  elenchi="$elenchi $extra"
done
[ -r "$SRC/account_eliminati.csv" ] \
  || echo "Attenzione: il backup non ha account_eliminati.csv (fatto prima della VPS-05)." >&2

utenti="$(psql_db -At -c 'select count(*) from auth.users')"
[ "$utenti" = "0" ] || { echo "Il database ha già $utenti utenti: ripristino solo su un backend nuovo." >&2; exit 1; }

# Lo schema dev'essere quello del backup (revisione R2 della tappa 4). Su uno più nuovo una colonna
# tolta ferma il caricamento (la 0067), e quando il caricamento riesce è peggio: le conversioni dei
# dati fatte dalle migrazioni in mezzo restano saltate per sempre, senza nessun errore.
# I backup senza elenco vengono dagli script fino alla 0.3.0, quindi da prima della 0053.
PRIMA_DELLA_0_4_0=20261223220815
qui="$(psql_db -At -c 'select version from supabase_migrations.schema_migrations order by version')"
ultima_qui="$(printf '%s\n' "$qui" | tail -n 1)"
ultima_la=""
if [ -r "$SRC/migrazioni.txt" ]; then
  if [ "$qui" != "$(cat "$SRC/migrazioni.txt")" ]; then
    ultima_la="$(tail -n 1 "$SRC/migrazioni.txt")"
    echo "Schema diverso: il backup arriva alla migrazione $ultima_la, questo database alla $ultima_qui." >&2
  fi
elif printf '%s\n' "$qui" | grep -qx "$PRIMA_DELLA_0_4_0"; then
  ultima_la="<versione>"
  echo "Backup senza migrazioni.txt, fatto dalla 0.3.0 o prima: questo database è più nuovo." >&2
  echo "<versione> è l'ultima migrazione del tag di allora: git ls-tree --name-only <tag> supabase/migrations/" >&2
else
  echo "Attenzione: backup senza migrazioni.txt (0.3.0 o prima): non posso controllare che lo schema sia lo stesso." >&2
fi
if [ -n "$ultima_la" ]; then
  echo "Non ho caricato niente. Su volumi vuoti: compose.sh up -d, migrazioni.sh --fino-a $ultima_la," >&2
  echo "di nuovo ripristina.sh, poi migrazioni.sh (docs/guida/produzione.md, Backup e ripristino)." >&2
  exit 1
fi

# Le migrazioni possono aver inserito righe (le impostazioni del salone, dalla 0013 il bucket
# delle foto): si svuotano public, private e le tabelle di storage (non il suo registro delle
# migrazioni, che il backup non contiene) e si caricano i dati salvati. Poi, con i trigger di nuovo attivi
# (servono alle cancellazioni a cascata), si rifanno le eliminazioni. Tutto in una transazione:
# se qualcosa non va, il database resta vuoto e nessun account eliminato torna in vita.
esito="$(mktemp)"
trap 'rm -f "$esito"' EXIT
{
  echo "set client_min_messages = warning;"
  echo "set session_replication_role = replica;"
  echo "do \$\$ declare t text; begin
    for t in select format('%I.%I', schemaname, tablename) from pg_tables
      where schemaname in ('public', 'private') or (schemaname = 'storage' and tablename <> 'migrations')
    loop execute 'truncate ' || t || ' cascade'; end loop; end \$\$;"
  gzip -dc "$SRC/dati.sql.gz"
  echo "set session_replication_role = origin;"
  echo "create temporary table eliminati_dopo (id uuid not null, eliminato_il timestamptz not null) on commit drop;"
  echo "copy eliminati_dopo from stdin with (format csv);"
  # awk: ogni riga chiusa da un a capo (anche l'ultima di un file scritto a mano), niente righe vuote.
  # shellcheck disable=SC2086
  [ -z "$elenchi" ] || awk 'NF' $elenchi
  echo "\\."
  echo "insert into private.account_eliminati (id, eliminato_il)
    select id, min(eliminato_il) from eliminati_dopo group by id on conflict (id) do nothing;"
  echo "\\pset tuples_only on"
  echo "\\pset format unaligned"
  echo "select 'RIAPPLICATE=' || private.riapplica_eliminazioni();"
  # Avvisi di inattività (0029): l'attività successiva al backup è persa, quindi un avviso
  # ripristinato potrebbe eliminare chi era rientrato. Si tolgono tutti: la pulizia della notte li
  # ricrea con un'email nuova e altri 30 giorni.
  echo "delete from private.avvisi_inattivita;"
} | psql_db --single-transaction > "$esito"
riapplicate="$(sed -n 's/^RIAPPLICATE=//p' "$esito")"
[ -n "$riapplicate" ] || { echo "Ripristino senza esito delle eliminazioni: controlla a mano." >&2; exit 1; }

# Il dump non porta le statistiche: finché l'autovacuum non passa, Postgres crede vuote le tabelle
# appena caricate e può scegliere letture cento volte più lente (revisione R1 della tappa 4).
psql_db -c "set client_min_messages = error; analyze;"

if [ -r "$SRC/storage.tar.gz" ]; then
  gzip -t "$SRC/storage.tar.gz"
  $COMPOSE exec -T storage tar -C /var/lib/storage -xzf - < "$SRC/storage.tar.gz"
fi
echo "Account eliminati dopo il backup e tolti di nuovo: $riapplicate."
echo "Ripristino completato: utenti $(psql_db -At -c 'select count(*) from auth.users'). Ora migrazioni.sh, poi prova un login dall'app."
