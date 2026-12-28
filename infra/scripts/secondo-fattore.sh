#!/bin/sh
# Secondo fattore dello staff (migrazione 0103), dal server.
#   stato            se è obbligatorio e a quante persone dello staff manca
#   accendi          lo rende obbligatorio: chi entra con la sola password vale quanto un cliente. Toglie
#                    i telefoni e i calendari collegati dallo staff, che tornano al primo accesso
#                    completo. Rifiuta se nessun proprietario lo ha ancora attivato
#   spegni           torna a bastare la password
#   azzera <email>   telefono perso o rubato: chiude tutte le sessioni di quella persona e toglie
#                    fattori, telefoni, calendari, chat degli avvisi e password. Anche per un proprietario
# Uso: sudo sh infra/scripts/secondo-fattore.sh <comando>
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
# L'istruzione arriva dallo standard input: solo lì psql sostituisce :'email', con le virgolette giuste.
sql() { # istruzione [email]
  printf '%s\n' "$1" | sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
    -v ON_ERROR_STOP=1 -v "email=${2:-}" -X -q -At
}
RIGHE="select 'Obbligatorio: ' || case when (s->>'obbligatorio')::boolean then 'sì' else 'no' end || '. Staff: '
  || (s->>'staff') || ', senza secondo fattore: ' || (s->>'senza_secondo_fattore') || '.'
  || coalesce(' Tolti ' || (s->>'telefoni_tolti') || ' telefoni e ' || (s->>'calendari_tolti') || ' calendari.', '')"
case "${1:-}:$#" in
  stato:1) sql "$RIGHE from private.stato_secondo_fattore() s;" ;;
  accendi:1) sql "$RIGHE from private.imposta_secondo_fattore(true) s;" ;;
  spegni:1) sql "$RIGHE from private.imposta_secondo_fattore(false) s;" ;;
  azzera:2)
    case "$2" in *@*) ;; *) echo "Serve l'email dell'account: '$2'" >&2; exit 1 ;; esac
    sql "select private.azzera_secondo_fattore_dal_server(:'email');" "$2" >/dev/null
    echo "Azzerato: $2 è fuori da tutti i dispositivi. Rientra con 'Password dimenticata' e riattiva il secondo fattore." ;;
  *) echo "Uso: secondo-fattore.sh stato | accendi | spegni | azzera <email>" >&2; exit 1 ;;
esac
