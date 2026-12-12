#!/bin/sh
# Pulizia notturna dei dati che il backend non deve tenere oltre il necessario (GDPR). La lancia
# ogni notte galluccio-pulizia.timer.
# - Registro degli accessi di Auth (auth.audit_log_entries): via le voci più vecchie di
#   PULIZIA_GIORNI giorni (predefinito 90, minimo 30). Ogni voce contiene IP ed email.
# - Elenco degli account eliminati (private.account_eliminati, VPS-05): via le righe più vecchie di
#   ELIMINATI_GIORNI giorni (predefinito 90, minimo 14). Deve restare almeno quanto la copia di
#   backup più vecchia, ovunque sia: serve a non far tornare gli account con un ripristino.
# - Coda delle notifiche (private.pulisci_notifiche, T2-08): messaggi chiusi da più di 30 giorni,
#   ricevute delle push dopo 24 ore, telefoni non più usati da 180 giorni. I tempi stanno nella
#   funzione, nel database.
# - Account dei clienti inattivi (private.gestisci_account_inattivi, T2-13): avviso via email dopo
#   quasi 24 mesi senza attività, eliminazione dalla data scritta nell'avviso (almeno 30 giorni
#   dopo l'invio). Tempi nella funzione; le email le spedisce il postino.
# Uso: sudo sh infra/scripts/pulizia-registro.sh
set -eu
GIORNI="${PULIZIA_GIORNI:-90}"
ELIMINATI="${ELIMINATI_GIORNI:-90}"
controlla() { # nome valore minimo motivo
  case "$2" in
    '' | *[!0-9]*) echo "$1 deve essere un numero intero di giorni: '$2'" >&2; exit 1 ;;
  esac
  [ "$2" -ge "$3" ] || { echo "$1 sotto $3 non è ammesso: $4" >&2; exit 1; }
}
controlla PULIZIA_GIORNI "$GIORNI" 30 "servono per indagare su un abuso"
controlla ELIMINATI_GIORNI "$ELIMINATI" 14 "le copie locali dei backup durano 14 giorni"
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
esito="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At \
  -c "with registro as (delete from auth.audit_log_entries
        where created_at < now() - make_interval(days => $GIORNI) returning 1),
      eliminati as (delete from private.account_eliminati
        where eliminato_il < now() - make_interval(days => $ELIMINATI) returning 1)
      select (select count(*) from registro) || ' ' || (select count(*) from eliminati)")"
echo "Registro degli accessi: cancellate ${esito% *} voci più vecchie di $GIORNI giorni."
echo "Account eliminati: tolte dall'elenco ${esito#* } righe più vecchie di $ELIMINATI giorni."
notifiche="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At \
  -c "select concat_ws(' ', n->>'messaggi', n->>'ricevute', n->>'dispositivi')
      from private.pulisci_notifiche() as n")"
set -- $notifiche
echo "Notifiche: tolti $1 messaggi chiusi da più di 30 giorni, $2 ricevute delle push e $3 telefoni inattivi da 180 giorni."
inattivi="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At \
  -c "select concat_ws(' ', a->>'avvisi_nuovi', a->>'avvisi_tolti', a->>'eliminati', a->>'non_eliminati')
      from private.gestisci_account_inattivi() as a")"
set -- $inattivi
echo "Account inattivi: $1 avvisi nuovi, $2 avvisi tolti (clienti tornati), $3 account eliminati, $4 da riprovare la notte dopo."
