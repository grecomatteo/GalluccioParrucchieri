#!/bin/sh
# Secondo fattore dello staff (migrazione 0103), dal server.
#   stato            se è obbligatorio e a quante persone dello staff manca
#   accendi          lo rende obbligatorio: chi entra con la sola password vale quanto un cliente. Toglie
#                    i telefoni e i calendari collegati dallo staff, che tornano al primo accesso
#                    completo. Rifiuta se nessun proprietario lo ha ancora attivato, o se manca a
#                    qualcuno: in quel caso "accendi anche-se-manca" lo accende lo stesso
#   spegni           torna a bastare la password
#   azzera <email>   telefono perso o rubato: chiude tutte le sessioni di quella persona e toglie
#                    fattori, telefoni, calendari, chat degli avvisi e password. Per qualsiasi account
#   blocca <email>   come azzera, e in più nessuno entra finché non si sblocca: quando chi ha il
#                    telefono può leggere anche l'email della persona
#                    Con l'obbligo spento il gettone già in mano vale ancora fino a un'ora: poi
#                    azzera o blocca si ripetono
#   sblocca <email>  la persona ha messo al sicuro la sua email: può rientrare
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
ORA="Se il secondo fattore non è obbligatorio, ripeti il comando tra un'ora: fino ad allora un accesso già aperto può resistere."
case "${1:-}:$#" in
  stato:1) sql "$RIGHE from private.stato_secondo_fattore() s;" ;;
  accendi:1) sql "$RIGHE from private.imposta_secondo_fattore(true) s;" ;;
  accendi:2)
    [ "$2" = anche-se-manca ] || { echo "Dopo accendi si può scrivere solo anche-se-manca: '$2'" >&2; exit 1; }
    sql "$RIGHE from private.imposta_secondo_fattore(true, true) s;" ;;
  spegni:1) sql "$RIGHE from private.imposta_secondo_fattore(false) s;" ;;
  azzera:2 | blocca:2 | sblocca:2)
    case "$2" in *@*) ;; *) echo "Serve l'email dell'account: '$2'" >&2; exit 1 ;; esac
    if [ "$1" = blocca ]; then
      sql "select private.blocca_accesso_dal_server(:'email', true);" "$2" >/dev/null
      echo "Bloccato: $2 è fuori da tutti i dispositivi e non può rientrare. Quando la sua email è al sicuro: sblocca. $ORA"
      exit 0
    elif [ "$1" = sblocca ]; then
      sql "select private.blocca_accesso_dal_server(:'email', false);" "$2" >/dev/null
      echo "Sbloccato: $2 rientra con 'Password dimenticata' e riattiva il secondo fattore."
      exit 0
    fi
    sql "select private.azzera_secondo_fattore_dal_server(:'email');" "$2" >/dev/null
    echo "Azzerato: $2 è fuori da tutti i dispositivi. Rientra con 'Password dimenticata' e riattiva il secondo fattore. $ORA" ;;
  *) echo "Uso: secondo-fattore.sh stato | accendi [anche-se-manca] | spegni | azzera <email> | blocca <email> | sblocca <email>" >&2; exit 1 ;;
esac
