#!/bin/sh
# Allarmi della VPS (T3-14): controlla il backend e manda un avviso su Telegram (il canale che la
# VPS usa già), con un bot solo per Galluccio. La lancia galluccio-controlli.timer ogni 5 minuti.
# Controlli:
#   postino     il container del postino non è acceso e healthy (o starting, dopo un riavvio)
#   database    il database non risponde alla query dei controlli
#   coda        un messaggio da spedire aspetta da più di CODA_MINUTI minuti (predefinito 15)
#   email       email del giorno (postino + codici di Auth) all'80% della quota di Sweego
#               (SWEEGO_EMAIL_AL_GIORNO nel file dei segreti, predefinito 100)
#   disco       spazio libero sotto il 15% (cartella CONTROLLI_DISCO, predefinita /)
#   errore_*    un evento di livello "errore" nel registro del postino degli ultimi 10 minuti, o
#               tetto_email (tetto giornaliero delle email del postino pieno)
# Un avviso per problema, ripetuto al più ogni 6 ore finché resta, e uno quando torna a posto
# (gli eventi di errore non hanno "torna a posto": sono fatti puntuali). Negli avvisi solo nomi di
# eventi e numeri: mai email, nomi o testi dei messaggi.
# Segreti: TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID (la chat del tecnico, che riceve tutto) nel file
# dei segreti. Senza, gli avvisi finiscono solo nel journal del servizio e lo script esce con
# errore a ogni giro.
# Proprietari (migrazione 0049): chi ha collegato la sua chat dal gestionale riceve, con parole
# semplici, solo gli avvisi su cui può fare qualcosa: notifiche ai clienti ferme o in ritardo, email
# del giorno quasi finite, tetto delle email pieno. Il collegamento ("/start <codice>") lo legge
# `--collega`, lanciato ogni 20 secondi da galluccio-collega-telegram.timer.
# Uso: sudo sh infra/scripts/controlli.sh             (un giro)
#      sudo sh infra/scripts/controlli.sh --prova     (manda solo un messaggio di prova)
#      sudo sh infra/scripts/controlli.sh --collega   (legge i messaggi arrivati al bot)
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${GALLUCCIO_ENV:-/etc/galluccio/secrets/supabase.env}"
STATO="${CONTROLLI_STATO:-/var/lib/galluccio-controlli}"
DISCO="${CONTROLLI_DISCO:-/}"
CODA_MINUTI="${CODA_MINUTI:-15}"
RIPETI_SECONDI=21600
[ -r "$ENV_FILE" ] || { echo "File dei segreti non leggibile: $ENV_FILE" >&2; exit 1; }
. "$INFRA/scripts/valore-env.sh"
TOKEN="$(valore_env "$ENV_FILE" TELEGRAM_BOT_TOKEN)"
CHAT="$(valore_env "$ENV_FILE" TELEGRAM_CHAT_ID)"
QUOTA="$(valore_env "$ENV_FILE" SWEEGO_EMAIL_AL_GIORNO)"
QUOTA="${QUOTA:-100}"
case "$QUOTA" in '' | *[!0-9]* | 0) echo "SWEEGO_EMAIL_AL_GIORNO deve essere un intero positivo: '$QUOTA'" >&2; exit 1 ;; esac
case "$CODA_MINUTI" in '' | *[!0-9]*) echo "CODA_MINUTI deve essere un intero: '$CODA_MINUTI'" >&2; exit 1 ;; esac
# Il token finisce in un file di configurazione di curl: solo il formato di Telegram, niente
# virgolette o a capo che cambierebbero la configurazione.
if [ -n "$TOKEN" ] && ! printf '%s' "$TOKEN" | grep -Eqx '[0-9]+:[A-Za-z0-9_-]+'; then
  echo "TELEGRAM_BOT_TOKEN non ha il formato di un token di Telegram (numero:chiave)" >&2; exit 1
fi
if [ -n "$CHAT" ] && ! printf '%s' "$CHAT" | grep -Eqx -- '-?[0-9]+|@[A-Za-z0-9_]+'; then
  echo "TELEGRAM_CHAT_ID deve essere un numero (anche negativo, per un gruppo) o @canale" >&2; exit 1
fi

invii_falliti=0
# api <metodo> [opzioni di curl]: chiama l'API del bot. Il token arriva a curl dallo standard input,
# non sulla riga di comando (che `ps` mostra).
api() {
  _metodo="$1"; shift
  printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$TOKEN" "$_metodo" |
    curl -sS --max-time 10 --retry 1 -K - "$@"
}
# manda_a <chat> <testo>: 0 consegnato, 2 la chat ha bloccato il bot (403), 1 altro errore.
manda_a() {
  _http="$(api sendMessage -o /dev/null -w '%{http_code}' \
    --data-urlencode "chat_id=$1" --data-urlencode "text=$2" 2>/dev/null || true)"
  case "$_http" in 200) return 0 ;; 403) return 2 ;; *) return 1 ;; esac
}
manda() { # testo, alla chat del tecnico
  echo "$1" >&2
  if [ -z "$TOKEN" ] || [ -z "$CHAT" ]; then
    echo "Telegram non configurato (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID): avviso solo nel journal" >&2
    invii_falliti=1; return 1
  fi
  if manda_a "$CHAT" "$1"; then return 0; fi
  echo "Invio su Telegram non riuscito" >&2
  invii_falliti=1; return 1
}

# Ogni comando ha un tempo massimo: un Docker o un database bloccati non devono far scadere il
# servizio (TimeoutStartSec) prima che l'avviso parta.
COMPOSE="timeout -k 5 30 sh $INFRA/scripts/compose.sh"
# sql <istruzione>: il risultato, con tempi massimi; niente se il database non risponde.
sql() {
  $COMPOSE exec -T db psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q -At \
    -c "set statement_timeout = '20s'; set lock_timeout = '5s'; $1" 2>/dev/null
}

if [ "${1:-}" = --prova ]; then
  manda "Galluccio ($(hostname)): messaggio di prova degli allarmi. Se lo leggi, il canale funziona."
  exit "$invii_falliti"
fi

if [ "${1:-}" = --collega ]; then
  # Senza bot non c'è niente da leggere: il giro normale dice già che manca il canale.
  [ -n "$TOKEN" ] || exit 0
  umask 077
  mkdir -p "$STATO"
  offset="$(cat "$STATO/offset" 2>/dev/null || true)"
  case "$offset" in '' | *[!0-9]*) offset=0 ;; esac
  righe="$(api getUpdates --data-urlencode "offset=$offset" --data-urlencode timeout=0 \
    --data-urlencode 'allowed_updates=["message"]' 2>/dev/null |
    python3 -I "$INFRA/scripts/telegram.py" aggiornamenti || true)"
  prossimo=""
  corrente=""
  while read -r tipo numero codice; do
    case "$tipo" in
      U) corrente="$numero"; prossimo=$((numero + 1)) ;;
      C)
        esito="$(sql "select private.collega_chat_avvisi('$codice', $numero)" || true)"
        case "$esito" in
          collegato) testo="Fatto: qui riceverai gli avvisi del salone Galluccio, per esempio se le notifiche ai clienti si fermano. Per smettere: Salone, Avvisi su Telegram, Scollega." ;;
          non_proprietario) testo="Gli avvisi su Telegram sono solo per i proprietari del salone." ;;
          codice_non_valido) testo="Questo collegamento è scaduto o è già stato usato. Riprova dal gestionale: Salone, Avvisi su Telegram." ;;
          # Database che non risponde: questo messaggio si rilegge al giro dopo.
          *) prossimo="$corrente"; echo "Collegamento a Telegram rimandato: il database non risponde" >&2; break ;;
        esac
        manda_a "$numero" "$testo" || true ;;
      A) manda_a "$numero" "Questo bot manda gli avvisi del salone Galluccio al suo staff. Per collegarti apri il gestionale: Salone, Avvisi su Telegram." || true ;;
    esac
  done <<FINE
$righe
FINE
  [ -z "$prossimo" ] || echo "$prossimo" > "$STATO/offset"
  exit 0
fi
[ $# -eq 0 ] || { echo "Uso: controlli.sh [--prova | --collega]" >&2; exit 1; }
# Senza canale il servizio fallisce a ogni giro, anche quando va tutto bene: un token mancante si
# scopre subito, non il giorno in cui serve.
if [ -z "$TOKEN" ] || [ -z "$CHAT" ]; then
  echo "Telegram non configurato (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID): gli allarmi non arrivano" >&2
  invii_falliti=1
fi

umask 077
mkdir -p "$STATO"
ora="$(date +%s)"
presenti=" "
# Secondi dall'ultimo avviso registrato nel file (un file rovinato conta come molto vecchio).
eta() { _t="$(cat "$1" 2>/dev/null || true)"; case "$_t" in '' | *[!0-9]*) _t=0 ;; esac; echo $((ora - _t)); }
# Chat dei proprietari collegati (solo numeri). Con il database giù resta vuoto.
CHAT_SALONE="$(sql "select string_agg(c::text, ' ') from private.chat_avvisi_salone() c" || true)"
printf '%s' "$CHAT_SALONE" | grep -Eqx '[0-9 ]*' || CHAT_SALONE=""
# al_salone <testo>: ai proprietari collegati. Chi ha bloccato il bot si toglie dall'elenco.
al_salone() {
  for _chat in $CHAT_SALONE; do
    if manda_a "$_chat" "Galluccio: $1"; then continue; else _esito=$?; fi
    if [ "$_esito" -eq 2 ]; then
      sql "select private.togli_chat_avvisi($_chat)" >/dev/null || true
      echo "Una chat del salone ha bloccato il bot: tolta dagli avvisi" >&2
    else
      echo "Avviso al salone non consegnato" >&2
    fi
  done
}
# problema <chiave> <testo> [testo per il salone]: avvisa se è nuovo o se l'ultimo avviso ha più di
# 6 ore. Il salone riceve il suo testo insieme al tecnico.
problema() {
  presenti="$presenti$1 "
  file="$STATO/$1"
  if [ -f "$file" ] && [ "$(eta "$file")" -lt "$RIPETI_SECONDI" ]; then return 0; fi
  if manda "Galluccio ($(hostname)): $2"; then
    echo "$ora" > "$file"
    [ -z "${3:-}" ] || al_salone "$3"
  fi
}

# Nome utente del bot per il link del gestionale (t.me/<bot>): si riscrive a ogni giro, così vale
# anche dopo un ripristino o su una VPS nuova.
if [ -n "$TOKEN" ]; then
  nome_bot="$(api getMe 2>/dev/null | python3 -I "$INFRA/scripts/telegram.py" nome || true)"
  [ -z "$nome_bot" ] || sql "select private.imposta_bot_avvisi('$nome_bot')" >/dev/null || true
fi

# 1. Postino acceso e in salute. Docker non riavvia un container unhealthy, e un postino che si
#    riavvia di continuo resta "restarting".
salute="$($COMPOSE ps -a --format '{{.State}} {{.Health}}' postino 2>/dev/null || true)"
# "starting" è il minuto dopo un riavvio (aggiornamento o guardiano interno, che ha già il suo
# evento postino_fermo): non è un allarme.
case "$salute" in "running healthy" | "running starting") ;; *)
  problema postino "il postino non è in salute (stato: ${salute:-assente}). Notifiche ferme: vedi 'Se le notifiche non arrivano' in docs/guida/produzione.md." \
    "le notifiche ai clienti sono ferme. Il tecnico è già avvisato. Se hai appuntamenti a breve, conviene avvisare i clienti a voce." ;;
esac

# 2. Coda ed email del giorno, con una sola query. Messaggio più vecchio da spedire: in attesa e
#    già dovuto, oppure preso e mai chiuso (dopo 10 minuti torna in coda da solo). Email: quelle del
#    postino (stesso conteggio del tetto giornaliero) più quelle di Auth (conferme, codici, cambio
#    password) dal registro degli accessi, dalla mezzanotte del salone.
numeri="$($COMPOSE exec -T db psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q -At -F ' ' -c "
  set statement_timeout = '20s'; set lock_timeout = '5s';
  with i as (select fuso_orario from public.impostazioni_salone limit 1),
  giorno as (select (now() at time zone i.fuso_orario)::date as g, i.fuso_orario as f from i)
  select
    coalesce(floor(extract(epoch from now() - least(
      (select min(invia_dopo) from private.coda_notifiche where stato = 'in_attesa' and invia_dopo <= now()),
      (select min(preso_il) from private.coda_notifiche where stato = 'in_invio'))) / 60)::int, 0),
    coalesce((select private.email_inviate_il(g) from giorno), 0)
    + (select count(*) from auth.audit_log_entries, giorno
       where created_at >= g::timestamp at time zone f
         and payload ->> 'action' in ('user_confirmation_requested', 'user_recovery_requested',
           'user_reauthenticate_requested', 'user_invited', 'user_updated_password'))" 2>/dev/null || true)"
if printf '%s' "$numeri" | grep -Eqx '[0-9]+ [0-9]+'; then
  attesa="${numeri% *}"; email="${numeri#* }"
  [ "$attesa" -le "$CODA_MINUTI" ] ||
    problema coda "un messaggio aspetta in coda da $attesa minuti. Postino bloccato o Expo/Sweego che rifiutano: guarda il registro del postino." \
      "le notifiche ai clienti sono in ritardo di $attesa minuti. Il tecnico è già avvisato."
  [ $((email * 100)) -lt $((QUOTA * 80)) ] ||
    problema email "oggi sono partite $email email su $QUOTA della quota di Sweego. Oltre la quota non partono nemmeno i codici di registrazione: valuta il piano a pagamento (guida di produzione, Email: Sweego)." \
      "oggi sono partite $email email su $QUOTA disponibili. Quando finiscono, chi si registra non riceve il codice fino a domani."
else
  # Coda ed email non si sono potute guardare: restano come erano, senza un falso "tutto a posto".
  presenti="${presenti}coda email "
  problema database "il database non risponde ai controlli. Guarda 'compose.sh ps' e 'compose.sh logs db'."
fi

# 3. Spazio su disco.
usato="$(df -P "$DISCO" | awk 'NR == 2 { sub("%", "", $5); print $5 }')"
case "$usato" in
  '' | *[!0-9]*) problema disco "non riesco a leggere lo spazio libero di $DISCO." ;;
  *) [ "$usato" -le 85 ] || problema disco "spazio libero sotto il 15% su $DISCO (usato $usato%). Pulisci i backup vecchi o le immagini Docker inutili." ;;
esac

# 4. Eventi di errore del postino degli ultimi 10 minuti (il giro è ogni 5: la sovrapposizione copre
#    i ritardi tra un giro e l'altro, e l'avviso non si ripete per 6 ore). Solo il
#    nome dell'evento, che è un identificativo fisso del codice.
log_postino="$($COMPOSE logs --since 10m --no-log-prefix postino 2>/dev/null || true)"
# Le righe del postino iniziano sempre con ora, livello ed evento (servizi/postino/src/log.ts):
# l'espressione guarda solo l'inizio, così un testo d'errore non può fingere un evento.
eventi="$(printf '%s\n' "$log_postino" |
  sed -n 's/^{"ora":"[^"]*","livello":"errore","evento":"\([a-z_]*\)".*/\1/p' | sort -u || true)"
for evento in $eventi; do
  problema "errore_$evento" "il postino ha scritto l'errore '$evento'. Cosa fare: 'Se le notifiche non arrivano' in docs/guida/produzione.md."
done
# Tetto giornaliero delle email del postino pieno (evento tetto_email, livello avviso): le email in
# più partono domani alle 8, le push subito.
if [ -n "$log_postino" ] && printf '%s\n' "$log_postino" | grep -q '"evento":"tetto_email"'; then
  problema errore_tetto_email "il tetto giornaliero delle email del postino è pieno: le email in più partono domani alle 8 (le notifiche push subito). Se succede spesso, alza email_al_giorno con il piano di Sweego." \
    "le email delle notifiche di oggi sono finite: le altre partono domani alle 8. Chi ha l'app riceve comunque la notifica sul telefono."
fi

a_posto() { # testo [testo per il salone]
  if manda "Galluccio ($(hostname)): tutto a posto, $1."; then
    rm -f "$file"
    [ -z "${2:-}" ] || al_salone "$2"
  fi
}
# Problemi chiusi: un avviso "torna a posto" per gli stati; gli errori puntuali scadono dopo 6 ore.
for file in "$STATO"/*; do
  [ -f "$file" ] || continue
  chiave="$(basename "$file")"
  case "$presenti" in *" $chiave "*) continue ;; esac
  case "$chiave" in
    errore_*) [ "$(eta "$file")" -lt "$RIPETI_SECONDI" ] || rm -f "$file" ;;
    postino) a_posto "il postino è di nuovo in salute" "le notifiche ai clienti sono ripartite." ;;
    database) a_posto "il database risponde di nuovo" ;;
    coda) a_posto "la coda dei messaggi è di nuovo in pari" "le notifiche ai clienti sono di nuovo puntuali." ;;
    email) a_posto "è cominciato un giorno nuovo per la quota delle email" "le email sono di nuovo disponibili." ;;
    disco) a_posto "lo spazio su disco è tornato sopra il 15%" ;;
    *) rm -f "$file" ;;
  esac
done

exit "$invii_falliti"
