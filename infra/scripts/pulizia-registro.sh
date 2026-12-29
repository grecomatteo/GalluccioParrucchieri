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
#   dopo l'invio). Tempi nella funzione; le email le spedisce il postino. Con
#   ACCOUNT_INATTIVI_ELIMINA=no gli avvisi vanno avanti ma nessun account si elimina (per esempio
#   mentre si indaga su un guasto delle email). Se un avviso non parte da più di un giorno lo
#   script lo scrive sull'errore standard (finisce nel journal del servizio come avviso).
# - Registrazioni mai confermate (private.togli_account_mai_confermati, migrazione 0107): via dopo
#   30 giorni dall'ultimo codice chiesto. Anche questa si ferma con ACCOUNT_INATTIVI_ELIMINA=no.
# - Schede dei clienti senza app (private.pulisci_clienti_senza_app, T2-12, migrazione 0031): via
#   quelle il cui appuntamento più lontano nel tempo è finito da più di 24 mesi; mai con un
#   appuntamento futuro, né con timbri a mano o premi usati negli ultimi 24 mesi (0061). Al massimo
#   1000 per notte.
# - Registro delle modifiche agli appuntamenti (private.pulisci_storico_appuntamenti, T3-08,
#   migrazione 0032): via le voci più vecchie di 24 mesi.
# - Registro degli accessi dello staff (private.pulisci_storico_staff, T3-13): righe più vecchie
#   di 24 mesi. Il tempo sta nella funzione.
# - Chiusure e periodi di orario finiti (private.pulisci_chiusure_e_periodi, T3-02, migrazione
#   0035): via quelli finiti da più di 12 mesi (con il motivo della chiusura). Gli appuntamenti
#   annullati per una chiusura restano, senza il collegamento.
# - Appuntamenti fissi (private.pulisci_serie, T3-07, migrazione 0036): via le serie finite da più
#   di 24 mesi e quelle rimaste senza cliente (account o scheda eliminati). Al massimo 1000 per
#   notte; gli appuntamenti restano, senza il collegamento.
# - Carta fedeltà (private.pulisci_fedelta, tappa 4, migrazione 0055): via i codici dello sconto
#   scaduti da un giorno; dopo 24 mesi si toglie il nome di chi dello staff ha mosso i timbri o
#   applicato uno sconto. Timbri e sconti restano finché c'è l'account o la scheda.
# - Registrazioni da completare (private.togli_registrazioni_scadute, T5-13, migrazione 0091): via
#   le impronte delle password messe da parte alla conferma dell'indirizzo e scadute da un'ora.
# - Avvisi ricevuti (private.pulisci_avvisi_ricevuti, tappa 5, migrazione 0083): via dopo 90
#   giorni.
# - Errori dell'app (private.pulisci_errori_app, tappa 6, migrazione 0101): via dopo 30 giorni.
# Uso: sudo sh infra/scripts/pulizia-registro.sh
set -eu
GIORNI="${PULIZIA_GIORNI:-90}"
ELIMINATI="${ELIMINATI_GIORNI:-90}"
case "${ACCOUNT_INATTIVI_ELIMINA-si}" in
  si) ELIMINA=true ;;
  no) ELIMINA=false ;;
  *) echo "ACCOUNT_INATTIVI_ELIMINA deve essere si o no: '${ACCOUNT_INATTIVI_ELIMINA}'" >&2; exit 1 ;;
esac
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
staff="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.pulisci_storico_staff()")"
echo "Registro degli accessi dello staff: tolte $staff righe più vecchie di 24 mesi."
inattivi="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At \
  -c "select concat_ws(' ', a->>'avvisi_nuovi', a->>'avvisi_tolti', a->>'eliminati', a->>'non_eliminati',
        a->>'avvisi_in_ritardo')
      from private.gestisci_account_inattivi($ELIMINA) as a")"
set -- $inattivi
if [ "$ELIMINA" = true ]; then
  echo "Account inattivi: $1 avvisi nuovi, $2 avvisi tolti (clienti tornati), $3 account eliminati, $4 da riprovare la notte dopo."
else
  echo "Account inattivi: $1 avvisi nuovi, $2 avvisi tolti (clienti tornati); eliminazioni sospese (ACCOUNT_INATTIVI_ELIMINA=no)."
fi
[ "$5" -eq 0 ] || echo "Attenzione: $5 avvisi di inattività non partono da più di un giorno. Controlla il postino e Sweego (registro del postino, evento avviso_inattivita)." >&2
if [ "$ELIMINA" = true ]; then
  confermati="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
    -v ON_ERROR_STOP=1 -X -q -At -c "select private.togli_account_mai_confermati()")"
  echo "Registrazioni mai confermate: tolti $confermati account oltre i 30 giorni."
fi
schede="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.pulisci_clienti_senza_app()")"
echo "Clienti senza app: tolte $schede schede con l'ultimo appuntamento oltre i 24 mesi."

storico="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.pulisci_storico_appuntamenti()")"
echo "Registro delle modifiche agli appuntamenti: tolte $storico voci oltre i 24 mesi."

chiusure="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At \
  -c "select concat_ws(' ', c->>'chiusure', c->>'periodi') from private.pulisci_chiusure_e_periodi() as c")"
set -- $chiusure
echo "Chiusure e orari passati: tolte $1 chiusure e $2 periodi di orario finiti da più di 12 mesi."

serie="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.pulisci_serie()")"
echo "Appuntamenti fissi: tolte $serie serie finite da più di 24 mesi o rimaste senza cliente."

fedelta="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.pulisci_fedelta()")"
echo "Carta fedeltà: $fedelta righe tra codici scaduti e nomi dello staff oltre i 24 mesi."

registrazioni="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.togli_registrazioni_scadute()")"
echo "Registrazioni: tolte $registrazioni password messe da parte e mai riprese."

avvisi="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.pulisci_avvisi_ricevuti()")"
echo "Avvisi ricevuti: tolti $avvisi più vecchi di 90 giorni."

errori="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At -c "select private.pulisci_errori_app()")"
echo "Errori dell'app: tolti $errori più vecchi di 30 giorni."

apple="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At \
  -c "select private.pulisci_consegne_apple() || ' ' || private.pulisci_revoche_apple()")"
set -- $apple
echo "Accesso Apple: tolte $1 consegne scadute e $2 revoche mai riuscite in 30 giorni."
[ "$2" -eq 0 ] || echo "Attenzione: $2 accessi Apple non sono stati revocati. Controlla il postino (eventi apple_revoca e apple_configurazione)." >&2
