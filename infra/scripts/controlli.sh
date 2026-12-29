#!/bin/sh
# Allarmi della VPS (T3-14): controlla il backend e manda un avviso su Telegram (il canale che la
# VPS usa già), con un bot solo per Galluccio. La lancia galluccio-controlli.timer ogni 5 minuti.
# Controlli:
#   postino     il container del postino non è acceso e healthy (o starting, dopo un riavvio)
#   database    il database non risponde alla query dei controlli
#   coda        un messaggio da spedire aspetta da più di CODA_MINUTI minuti (predefinito 15)
#   email       email del giorno (postino + codici di Auth) all'80% della quota di Sweego
#               (SWEEGO_EMAIL_AL_GIORNO nel file dei segreti, predefinito 100)
#   errori_app  tanti errori dell'app negli ultimi 15 minuti (ERRORI_APP_SOGLIA, predefinita 5:
#               arrivano solo se la persona tocca "Segnala il problema", quindi cinque sono tante;
#               registro della migrazione 0101, senza quelli dei telefoni senza rete)
#   segreto_apple  il segreto di Apple per Auth scade entro 30 giorni o è già scaduto
#               (SUPABASE_AUTH_EXTERNAL_APPLE_SECRET, dura al massimo sei mesi)
#   apple_revoche    un account eliminato da più di un giorno è ancora collegato ad Apple (0102)
#   apple_senza_chiave  chi è entrato con Apple negli ultimi sette giorni non si potrà revocare
#               (APPLE_SENZA_CHIAVE persone, predefinita 3; si chiude sotto la metà)
#   apple_conteggio  il database risponde ma il conteggio di Apple no. Questo giro toglie anche i
#               valori di Apple in chiaro scaduti, che con il postino fermo resterebbero
#   fattore_codici   qualcuno ha sbagliato 10 volte in un giorno il codice del secondo fattore (0103):
#               la sua password è probabilmente in mano a un altro
#   fattore_conteggio  il database risponde ma il conteggio dei codici sbagliati no
#   errori_difetti   difetti sicuri dell'app nelle ultime 24 ore, anche pochi (ERRORI_APP_DIFETTI,
#               predefinita 5). Questi due si chiudono sotto la metà della soglia: niente altalena
#   errori_pieno     il registro degli errori ha finito il posto del giorno e non vede più niente
#   errori_conteggio il database risponde ma il conteggio degli errori no
#   disco       spazio libero sotto il 15% (cartella CONTROLLI_DISCO, predefinita /)
#   errore_*    un evento di livello "errore" nel registro del postino degli ultimi 10 minuti, o
#               tetto_email (tetto giornaliero delle email del postino pieno)
# Al tecnico: un avviso per problema, ripetuto al più ogni 6 ore finché resta, e uno quando torna a
# posto (gli eventi di errore non hanno "torna a posto": sono fatti puntuali). Negli avvisi solo
# nomi di eventi e numeri: mai email, nomi o testi dei messaggi.
# Segreti: TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID (la chat del tecnico, che riceve tutto) nel file
# dei segreti. Senza, gli avvisi finiscono solo nel journal del servizio e lo script esce con
# errore a ogni giro.
# Proprietari (migrazioni 0049 e 0052): chi ha collegato la sua chat dal gestionale riceve, con
# parole semplici, solo gli avvisi su cui può fare qualcosa: notifiche ai clienti ferme o in
# ritardo, email del giorno quasi finite, tetto delle email pieno. Un messaggio quando il problema
# comincia (mai ripetuto) e uno quando è a posto da 15 minuti, niente nella fascia di silenzio
# (AVVISI_SILENZIO_DALLE e AVVISI_SILENZIO_ALLE nel file dei segreti, ore nel fuso del salone,
# predefinite 21 e 8): un problema ancora aperto arriva alla fine della fascia, uno nato e chiuso
# di notte non arriva. L'invio al proprietario non dipende da quello al tecnico. Il collegamento
# ("/start <codice>") lo legge `--collega`, lanciato ogni 20 secondi da
# galluccio-collega-telegram.timer.
# Uso: sudo sh infra/scripts/controlli.sh             (un giro)
#      sudo sh infra/scripts/controlli.sh --prova     (manda solo un messaggio di prova)
#      sudo sh infra/scripts/controlli.sh --collega   (legge i messaggi arrivati al bot)
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${GALLUCCIO_ENV:-/etc/galluccio/secrets/supabase.env}"
STATO="${CONTROLLI_STATO:-/var/lib/galluccio-controlli}"
DISCO="${CONTROLLI_DISCO:-/}"
CODA_MINUTI="${CODA_MINUTI:-15}"
ERRORI_APP_SOGLIA="${ERRORI_APP_SOGLIA:-5}"
ERRORI_APP_DIFETTI="${ERRORI_APP_DIFETTI:-5}"
APPLE_SENZA_CHIAVE="${APPLE_SENZA_CHIAVE:-3}"
RIPETI_SECONDI=21600
# Un problema del salone è chiuso dopo 15 minuti di calma: niente raffiche "ferme / ripartite".
CALMA_SECONDI=900
[ -r "$ENV_FILE" ] || { echo "File dei segreti non leggibile: $ENV_FILE" >&2; exit 1; }
. "$INFRA/scripts/valore-env.sh"
TOKEN="$(valore_env "$ENV_FILE" TELEGRAM_BOT_TOKEN)"
CHAT="$(valore_env "$ENV_FILE" TELEGRAM_CHAT_ID)"
QUOTA="$(valore_env "$ENV_FILE" SWEEGO_EMAIL_AL_GIORNO)"
QUOTA="${QUOTA:-100}"
# Fascia di silenzio per i proprietari, nel fuso del salone (non è un segreto, ma sta con il resto
# della configurazione della VPS).
SILENZIO_DALLE="$(valore_env "$ENV_FILE" AVVISI_SILENZIO_DALLE)"
SILENZIO_DALLE="${SILENZIO_DALLE:-21}"
SILENZIO_ALLE="$(valore_env "$ENV_FILE" AVVISI_SILENZIO_ALLE)"
SILENZIO_ALLE="${SILENZIO_ALLE:-8}"
case "$QUOTA" in '' | *[!0-9]* | 0) echo "SWEEGO_EMAIL_AL_GIORNO deve essere un intero positivo: '$QUOTA'" >&2; exit 1 ;; esac
case "$CODA_MINUTI" in '' | *[!0-9]*) echo "CODA_MINUTI deve essere un intero: '$CODA_MINUTI'" >&2; exit 1 ;; esac
case "$ERRORI_APP_SOGLIA" in '' | *[!0-9]* | 0) echo "ERRORI_APP_SOGLIA deve essere un intero positivo: '$ERRORI_APP_SOGLIA'" >&2; exit 1 ;; esac
case "$ERRORI_APP_DIFETTI" in '' | *[!0-9]* | 0) echo "ERRORI_APP_DIFETTI deve essere un intero positivo: '$ERRORI_APP_DIFETTI'" >&2; exit 1 ;; esac
case "$APPLE_SENZA_CHIAVE" in '' | *[!0-9]* | 0) echo "APPLE_SENZA_CHIAVE deve essere un intero positivo: '$APPLE_SENZA_CHIAVE'" >&2; exit 1 ;; esac
for _ora in "$SILENZIO_DALLE" "$SILENZIO_ALLE"; do
  printf '%s' "$_ora" | grep -Eqx '[0-9]|1[0-9]|2[0-3]' ||
    { echo "AVVISI_SILENZIO_DALLE e AVVISI_SILENZIO_ALLE devono essere ore da 0 a 23: '$_ora'" >&2; exit 1; }
done
# Il token finisce in un file di configurazione di curl: solo il formato di Telegram, niente
# virgolette o a capo che cambierebbero la configurazione.
if [ -n "$TOKEN" ] && ! printf '%s' "$TOKEN" | grep -Eqx '[0-9]+:[A-Za-z0-9_-]+'; then
  echo "TELEGRAM_BOT_TOKEN non ha il formato di un token di Telegram (numero:chiave)" >&2; exit 1
fi
if [ -n "$CHAT" ] && ! printf '%s' "$CHAT" | grep -Eqx -- '-?[0-9]+|@[A-Za-z0-9_]+'; then
  echo "TELEGRAM_CHAT_ID deve essere un numero (anche negativo, per un gruppo) o @canale" >&2; exit 1
fi

invii_falliti=0
ora="$(date +%s)"
# Secondi dall'ultimo avviso registrato nel file (un file rovinato conta come molto vecchio).
eta() { _t="$(cat "$1" 2>/dev/null || true)"; case "$_t" in '' | *[!0-9]*) _t=0 ;; esac; echo $((ora - _t)); }
# Tempi di curl: nel giro un tentativo in più; nel collegamento, che può ricevere raffiche, no.
TEMPI_CURL="--max-time 10 --retry 1"
# api <metodo> [opzioni di curl]: chiama l'API del bot. Il token arriva a curl dallo standard input,
# non sulla riga di comando (che `ps` mostra).
api() {
  _metodo="$1"; shift
  printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$TOKEN" "$_metodo" |
    curl -sS $TEMPI_CURL -K - "$@"
}
# manda_a <chat> <testo>: 0 consegnato, 2 la chat ha bloccato il bot (403), 3 troppi messaggi
# (429), 1 altro errore.
manda_a() {
  _http="$(api sendMessage -o /dev/null -w '%{http_code}' \
    --data-urlencode "chat_id=$1" --data-urlencode "text=$2" 2>/dev/null || true)"
  case "$_http" in 200) return 0 ;; 403) return 2 ;; 429) return 3 ;; *) return 1 ;; esac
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
  # Il nome del bot è pubblico: chiunque può mandargli una raffica di messaggi. Il servizio ha 2
  # minuti (TimeoutStartSec) e non deve mai fermarsi prima di aver salvato dove è arrivato:
  #   - l'offset si salva dopo ogni messaggio, prima della risposta;
  #   - al più RISPOSTE_PER_GIRO risposte a giro, e a chi non si collega una ogni 10 minuti;
  #   - curl senza nuovi tentativi e al più 5 secondi; al primo 429 (o errore) il bot tace fino
  #     al giro dopo;
  #   - dopo BUDGET_SECONDI il giro si ferma e il resto lo legge il giro dopo (30 secondi: anche
  #     l'ultimo messaggio, con due query lente e due risposte, sta nei 2 minuti);
  #   - "Fatto" e l'avviso alla chat sostituita non contano nel tetto e non tacciono: l'avviso che
  #     non parte resta in telegram/da_avvisare/ e si riprova ai giri dopo (per un giorno).
  RISPOSTE_PER_GIRO=10
  RISPOSTA_SECONDI=600
  BUDGET_SECONDI="${COLLEGA_BUDGET_SECONDI:-30}"
  case "$BUDGET_SECONDI" in '' | *[!0-9]*) BUDGET_SECONDI=30 ;; esac
  TENTATIVI_SQL=3
  TEMPI_CURL="--max-time 5"
  umask 077
  # Lo stato del collegamento sta in una sottocartella: il giro dei controlli pulisce solo i file
  # della cartella principale.
  TG="$STATO/telegram"
  mkdir -p "$TG/risposte" "$TG/da_avvisare"
  # L'offset della 0049 stava nella cartella principale: si sposta una volta.
  if [ -f "$STATO/offset" ]; then
    [ -f "$TG/offset" ] || mv "$STATO/offset" "$TG/offset"
    rm -f "$STATO/offset"
  fi
  find "$TG/risposte" -type f -mmin +10 -exec rm -f {} + 2>/dev/null || true
  offset="$(cat "$TG/offset" 2>/dev/null || true)"
  case "$offset" in '' | *[!0-9]*) offset=0 ;; esac
  # salva_offset <numero>: il primo aggiornamento ancora da leggere (scrittura atomica).
  salva_offset() { echo "$1" > "$TG/offset.nuovo" && mv "$TG/offset.nuovo" "$TG/offset"; }
  righe="$(api getUpdates --data-urlencode "offset=$offset" --data-urlencode timeout=0 \
    --data-urlencode limit=50 --data-urlencode 'allowed_updates=["message"]' 2>/dev/null |
    python3 -I "$INFRA/scripts/telegram.py" aggiornamenti || true)"
  risposte=0
  muto=0
  # rispondi <chat> <testo> [sempre]: senza "sempre", al più una risposta ogni 10 minuti alla
  # stessa chat, dentro il tetto del giro e mai dopo un 429; con "sempre" ("Fatto") parte comunque.
  rispondi() {
    if [ "${3:-}" = sempre ]; then
      manda_a "$1" "$2" || true
      return 0
    fi
    [ "$muto" -eq 0 ] && [ "$risposte" -lt "$RISPOSTE_PER_GIRO" ] || return 0
    if [ -f "$TG/risposte/$1" ] && [ "$(eta "$TG/risposte/$1")" -lt "$RISPOSTA_SECONDI" ]; then
      return 0
    fi
    echo "$ora" > "$TG/risposte/$1"
    risposte=$((risposte + 1))
    if manda_a "$1" "$2"; then return 0; else _esito=$?; fi
    # 403: quella persona ha bloccato il bot, gli altri si possono ancora servire.
    if [ "$_esito" -ne 2 ]; then
      muto=1
      echo "Telegram non accetta altre risposte in questo giro (errore o troppi messaggi)" >&2
    fi
    return 0
  }
  # avvisa_sostituita <chat>: la chat di prima sa che gli avvisi vanno altrove. Consegnato (o chat
  # che ha bloccato il bot): il promemoria si toglie; altrimenti resta per il giro dopo.
  avvisa_sostituita() {
    if manda_a "$1" "Da adesso gli avvisi del salone Galluccio arrivano a un'altra chat di Telegram, collegata dal tuo account. Se non sei stato tu, apri il gestionale (Salone, Avvisi su Telegram) e collega di nuovo questa chat."; then
      rm -f "$TG/da_avvisare/$1"
    else
      [ $? -ne 2 ] || rm -f "$TG/da_avvisare/$1"
    fi
    return 0
  }
  for _f in "$TG"/da_avvisare/*; do
    [ -f "$_f" ] || continue
    _chat="$(basename "$_f")"
    case "$_chat" in *[!0-9]*) rm -f "$_f"; continue ;; esac
    if [ "$(eta "$_f")" -ge 86400 ]; then rm -f "$_f"; continue; fi
    avvisa_sostituita "$_chat"
  done
  corrente=""
  fermo=0
  while read -r tipo numero codice; do
    case "$tipo" in
      U)
        # Almeno un messaggio a giro, anche se l'avvio ha già consumato il tempo: così si va avanti.
        if [ -n "$corrente" ] && [ $(($(date +%s) - ora)) -ge "$BUDGET_SECONDI" ]; then
          echo "Collegamento a Telegram: tempo del giro finito, il resto al giro dopo" >&2
          fermo=1; break
        fi
        corrente="$numero"; salva_offset "$numero" ;;
      C)
        esito="$(sql "select private.collega_chat_avvisi('$codice', $numero)" || true)"
        if [ -z "$esito" ]; then
          # Database giù: il messaggio si rilegge al giro dopo. Database su: è un errore di
          # questo messaggio, che dopo TENTATIVI_SQL giri si salta per non fermare gli altri.
          if [ "$(sql "select 'database_vivo'" || true)" != database_vivo ]; then
            echo "Collegamento a Telegram rimandato: il database non risponde" >&2
            fermo=1; break
          fi
          prima="$(cat "$TG/tentativi" 2>/dev/null || true)"
          volte=1
          case "$prima" in "$corrente "*)
            case "${prima#* }" in '' | *[!0-9]*) ;; *) volte=$((${prima#* } + 1)) ;; esac ;;
          esac
          if [ "$volte" -lt "$TENTATIVI_SQL" ]; then
            echo "$corrente $volte" > "$TG/tentativi"
            echo "Collegamento a Telegram: errore del database su un messaggio ($volte di $TENTATIVI_SQL)" >&2
            fermo=1; break
          fi
          echo "Collegamento a Telegram: messaggio saltato dopo $TENTATIVI_SQL errori del database" >&2
          rm -f "$TG/tentativi"
          salva_offset $((corrente + 1))
          continue
        fi
        salva_offset $((corrente + 1))
        case "$esito" in
          collegato | collegato:*)
            # Questa chat riceve di nuovo gli avvisi: un vecchio promemoria per lei non è più vero.
            rm -f "$TG/da_avvisare/$numero"
            rispondi "$numero" "Fatto: qui riceverai gli avvisi del salone Galluccio, per esempio se le notifiche ai clienti si fermano. Nel gestionale vedrai la chat che finisce con $(printf '%s' "$numero" | tail -c 4). Per smettere: Salone, Avvisi su Telegram, Scollega." sempre
            vecchia="${esito#collegato:}"
            case "$vecchia" in collegato | '' | *[!0-9]*) ;; *)
              echo "$ora" > "$TG/da_avvisare/$vecchia"
              avvisa_sostituita "$vecchia" ;;
            esac ;;
          non_proprietario) rispondi "$numero" "Gli avvisi su Telegram sono solo per i proprietari del salone." ;;
          *) rispondi "$numero" "Questo collegamento è scaduto o è già stato usato. Riprova dal gestionale: Salone, Avvisi su Telegram." ;;
        esac ;;
      A)
        salva_offset $((corrente + 1))
        rispondi "$numero" "Questo bot manda gli avvisi del salone Galluccio al suo staff. Per collegarti apri il gestionale: Salone, Avvisi su Telegram." ;;
    esac
  done <<FINE
$righe
FINE
  [ "$fermo" -eq 1 ] || [ -z "$corrente" ] || salva_offset $((corrente + 1))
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
mkdir -p "$STATO/salone"
presenti=" "
# Ora del salone (nel suo fuso) e chat dei proprietari collegati, con una sola query: "<ora>
# <chat> <chat>...". SALONE_NOTO=0 se il database non risponde: allora ai proprietari non si
# manda e non si chiude niente, perché non si sa chi c'è.
SALONE_NOTO=0
ORA_SALONE=""
CHAT_SALONE=""
if salone="$(sql "select extract(hour from now() at time zone coalesce(
      (select fuso_orario from public.impostazioni_salone limit 1), 'Europe/Rome'))::int
    || ' ' || coalesce((select string_agg(c::text, ' ') from private.chat_avvisi_salone() c), '')")" &&
  printf '%s' "$salone" | grep -Eqx '([0-9]|1[0-9]|2[0-3]) [0-9 ]*'; then
  SALONE_NOTO=1
  ORA_SALONE="${salone%% *}"
  CHAT_SALONE="${salone#* }"
fi
# Vero nella fascia di silenzio dei proprietari (anche quando passa la mezzanotte).
in_silenzio() {
  if [ "$SILENZIO_DALLE" -gt "$SILENZIO_ALLE" ]; then
    [ "$ORA_SALONE" -ge "$SILENZIO_DALLE" ] || [ "$ORA_SALONE" -lt "$SILENZIO_ALLE" ]
  else
    [ "$ORA_SALONE" -ge "$SILENZIO_DALLE" ] && [ "$ORA_SALONE" -lt "$SILENZIO_ALLE" ]
  fi
}
# al_salone <testo>: ai proprietari collegati. Chi ha bloccato il bot si toglie dall'elenco.
# Esce con 0 se almeno un proprietario l'ha ricevuto.
al_salone() {
  _ricevuto=1
  for _chat in $CHAT_SALONE; do
    if manda_a "$_chat" "Galluccio: $1"; then _ricevuto=0; continue; else _esito=$?; fi
    if [ "$_esito" -eq 2 ]; then
      sql "select private.togli_chat_avvisi($_chat)" >/dev/null || true
      echo "Una chat del salone ha bloccato il bot: tolta dagli avvisi" >&2
    else
      echo "Avviso al salone non consegnato" >&2
    fi
  done
  return "$_ricevuto"
}
# problema <chiave> <testo> [testo per il salone]: al tecnico se è nuovo o se l'ultimo avviso ha
# più di 6 ore. Al salone, per conto suo (anche se l'invio al tecnico non è riuscito), una volta
# sola finché il problema non è chiuso: il file in salone/ dice che i proprietari lo sanno.
problema() {
  presenti="$presenti$1 "
  file="$STATO/$1"
  if ! { [ -f "$file" ] && [ "$(eta "$file")" -lt "$RIPETI_SECONDI" ]; }; then
    if manda "Galluccio ($(hostname)): $2"; then echo "$ora" > "$file"; fi
  fi
  [ -n "${3:-}" ] && [ "$SALONE_NOTO" -eq 1 ] || return 0
  if [ -f "$STATO/salone/$1" ]; then
    # Tornato prima di 15 minuti di calma: per i proprietari è lo stesso problema.
    echo aperto > "$STATO/salone/$1"
  elif [ -n "$CHAT_SALONE" ] && ! in_silenzio && al_salone "$3"; then
    echo aperto > "$STATO/salone/$1"
  fi
  return 0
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
    "le notifiche ai clienti sono ferme. Il tecnico riceve lo stesso avviso. Se hai appuntamenti a breve, conviene avvisare i clienti a voce." ;;
esac

database_giu=""
# 2. Coda ed email del giorno, con una sola query. Messaggio più vecchio da spedire: in attesa e
#    già dovuto, oppure preso e mai chiuso (dopo 10 minuti torna in coda da solo). Gli avvisi ai
#    clienti partono dopo i messaggi di servizio, anche migliaia per volta: contano solo se sono in
#    ritardo di oltre due ore (0086). Email: quelle del
#    postino (stesso conteggio del tetto giornaliero) più quelle di Auth (conferme, codici, cambio
#    password) dal registro degli accessi, dalla mezzanotte del salone.
numeri="$($COMPOSE exec -T db psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -X -q -At -F ' ' -c "
  set statement_timeout = '20s'; set lock_timeout = '5s';
  with i as (select fuso_orario from public.impostazioni_salone limit 1),
  giorno as (select (now() at time zone i.fuso_orario)::date as g, i.fuso_orario as f from i)
  select
    coalesce(floor(extract(epoch from now() - least(
      (select min(invia_dopo) from private.coda_notifiche
       where stato = 'in_attesa' and avviso_ricevuto_id is null and invia_dopo <= now()),
      (select min(invia_dopo) from private.coda_notifiche
       where stato = 'in_attesa' and avviso_ricevuto_id is not null and invia_dopo <= now() - interval '2 hours'),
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
      "le notifiche ai clienti sono in ritardo di $attesa minuti. Il tecnico riceve lo stesso avviso."
  [ $((email * 100)) -lt $((QUOTA * 80)) ] ||
    problema email "oggi sono partite $email email su $QUOTA della quota di Sweego. Oltre la quota non partono nemmeno i codici di registrazione: valuta il piano a pagamento (guida di produzione, Email: Sweego)." \
      "oggi sono partite $email email su $QUOTA disponibili. Quando finiscono, chi si registra non riceve il codice fino a domani."
else
  # Coda ed email non si sono potute guardare: restano come erano, senza un falso "tutto a posto".
  presenti="${presenti}coda email "
  database_giu=1
  problema database "il database non risponde ai controlli. Guarda 'compose.sh ps' e 'compose.sh logs db'."
fi

# 2b. Errori dell'app (0101): "<quanti> <il più frequente> <quanti di quello> <difetti in 24 ore> <il
#     difetto più frequente> <pieno: no, tutto o un codice>". I codici vengono da un elenco chiuso. Al
#     salone non si dice niente: non può farci nulla.
# soglia_di <problema> <soglia>: se il problema è già aperto si chiude solo sotto la metà.
soglia_di() { if [ -f "$STATO/$1" ]; then echo $((($2 + 1) / 2)); else echo "$2"; fi; }
GUIDA_ERRORI="Cosa fare: 'Se l'app segnala errori' in docs/guida/produzione.md."
if errori_app="$(sql "select concat_ws(' ', quanti, coalesce(codice::text, '-'), quanti_codice, difetti, coalesce(difetto::text, '-'), coalesce(pieno, 'no')) from private.picco_errori_app(now())")" &&
  printf '%s' "$errori_app" | grep -Eqx '[0-9]+ [a-z_-]+ [0-9]+ [0-9]+ [a-z_-]+ [a-z_]+'; then
  set -- $errori_app
  if [ "$1" -ge "$(soglia_di errori_app "$ERRORI_APP_SOGLIA")" ]; then
    problema errori_app "$1 errori dell'app negli ultimi 15 minuti, soprattutto '$2' ($3). $GUIDA_ERRORI"
  elif [ "$6" != no ]; then
    # Con il registro pieno "pochi errori" vuol dire solo che non se ne scrivono più.
    presenti="${presenti}errori_app "
  fi
  [ "$4" -lt "$(soglia_di errori_difetti "$ERRORI_APP_DIFETTI")" ] ||
    problema errori_difetti "$4 difetti dell'app nelle ultime 24 ore, soprattutto '$5'. $GUIDA_ERRORI"
  case "$6" in
    no) ;;
    tutto) problema errori_pieno "il registro degli errori dell'app è pieno per oggi: un guasto lungo o un abuso, e finché dura non se ne vedono altri. $GUIDA_ERRORI" ;;
    *) problema errori_pieno "il registro degli errori dell'app ha finito il posto del giorno per '$6': un guasto lungo o un abuso. $GUIDA_ERRORI" ;;
  esac
else
  presenti="${presenti}errori_app errori_difetti errori_pieno "
  # Con il database giù lo dice già il controllo 2.
  if [ -n "$database_giu" ]; then
    presenti="${presenti}errori_conteggio "
  else
    problema errori_conteggio "il database risponde ma il conteggio degli errori dell'app no: manca la migrazione 0101 o è cambiata private.picco_errori_app."
  fi
fi

# 2c. Segreto di Apple per Auth: un JWT, la scadenza è nel secondo pezzo. Scaduto, nessuno entra più
#     con Apple da Android e dal sito. Il postino ne firma uno suo a ogni chiamata e non c'entra.
segreto_apple="$(valore_env "$ENV_FILE" SUPABASE_AUTH_EXTERNAL_APPLE_SECRET)"
if [ -n "$segreto_apple" ]; then
  corpo="$(printf '%s' "$segreto_apple" | cut -d. -f2 | tr '_-' '/+')"
  while [ $((${#corpo} % 4)) -ne 0 ]; do corpo="$corpo="; done
  scade="$(printf '%s' "$corpo" | base64 -d 2>/dev/null |
    sed -n 's/.*"exp"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' || true)"
  if [ -z "$scade" ]; then
    problema segreto_apple "non riesco a leggere la scadenza del segreto di Apple (SUPABASE_AUTH_EXTERNAL_APPLE_SECRET). Va rifatto: 'Accendere Apple' in docs/guida/accesso.md."
  elif [ "$scade" -le "$ora" ]; then
    problema segreto_apple "il segreto di Apple è scaduto: da Android e dal sito non si entra con Apple. Come rifarlo: 'Accendere Apple' in docs/guida/accesso.md."
  elif [ $((scade - ora)) -lt 2592000 ]; then
    problema segreto_apple "il segreto di Apple scade tra $(((scade - ora) / 86400)) giorni. Come rifarlo: 'Accendere Apple' in docs/guida/accesso.md."
  fi
fi

# 2d. Accesso Apple (0102): "<revoche ferme> <persone senza chiave>". Si contano le righe e non gli
#     errori del postino, che con Apple spento non ne scrive. La stessa funzione toglie i valori in
#     chiaro scaduti.
GUIDA_APPLE="Cosa fare: 'Se la revoca Apple non riesce' in docs/guida/produzione.md."
if apple="$(sql "select revoche_ferme || ' ' || senza_chiave from private.stato_accesso_apple()")" &&
  printf '%s' "$apple" | grep -Eqx '[0-9]+ [0-9]+'; then
  [ "${apple% *}" -eq 0 ] ||
    problema apple_revoche "account eliminati da più di un giorno e ancora collegati ad Apple: ${apple% *}. Dopo 30 giorni non si potranno più scollegare. $GUIDA_APPLE"
  [ "${apple#* }" -lt "$(soglia_di apple_senza_chiave "$APPLE_SENZA_CHIAVE")" ] ||
    problema apple_senza_chiave "${apple#* } persone entrate con Apple in sette giorni senza la chiave per scollegarle quando eliminano l'account. $GUIDA_APPLE"
else
  presenti="${presenti}apple_revoche apple_senza_chiave "
  if [ -n "$database_giu" ]; then
    presenti="${presenti}apple_conteggio "
  else
    problema apple_conteggio "il database risponde ma il conteggio dell'accesso Apple no: manca la migrazione 0102 o è cambiata private.stato_accesso_apple."
  fi
fi

# 2e. Codici sbagliati del secondo fattore (0103): quante persone sono arrivate alla soglia nelle
#     ultime 24 ore. La stessa funzione toglie le righe più vecchie.
if codici="$(sql "select private.stato_codici_sbagliati()")" &&
  printf '%s' "$codici" | grep -Eqx '[0-9]+'; then
  [ "$codici" -eq 0 ] ||
    problema fattore_codici "$codici persone dello staff hanno 10 o più codici di accesso sbagliati nelle ultime 24 ore: la loro password è probabilmente in mano a un altro. Cosa fare: 'Tanti codici sbagliati' in docs/guida/produzione.md."
else
  presenti="${presenti}fattore_codici "
  if [ -n "$database_giu" ]; then
    presenti="${presenti}fattore_conteggio "
  else
    problema fattore_conteggio "il database risponde ma il conteggio dei codici sbagliati no: manca la migrazione 0103 o è cambiata private.stato_codici_sbagliati."
  fi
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
# più partono domani alle 8, le push subito. Il tetto degli avvisi ha un evento suo
# (tetto_email_avvisi), che qui non conta: è basso apposta.
if [ -n "$log_postino" ] && printf '%s\n' "$log_postino" | grep -q '"evento":"tetto_email"'; then
  problema errore_tetto_email "il tetto giornaliero delle email del postino è pieno: le email in più partono domani alle 8 (le notifiche push subito). Se succede spesso, alza email_al_giorno con il piano di Sweego." \
    "le email delle notifiche di oggi sono finite: le altre partono domani alle 8. Chi ha l'app riceve comunque la notifica sul telefono."
fi

a_posto() { # testo
  if manda "Galluccio ($(hostname)): tutto a posto, $1."; then rm -f "$file"; fi
}
# Problemi chiusi, per il tecnico: un avviso "torna a posto" per gli stati; gli errori puntuali
# scadono dopo 6 ore. "offset" è il file del collegamento prima della 0052: lo sposta --collega.
for file in "$STATO"/*; do
  [ -f "$file" ] || continue
  chiave="$(basename "$file")"
  case "$presenti" in *" $chiave "*) continue ;; esac
  case "$chiave" in
    offset) ;;
    errore_*) [ "$(eta "$file")" -lt "$RIPETI_SECONDI" ] || rm -f "$file" ;;
    postino) a_posto "il postino è di nuovo in salute" ;;
    database) a_posto "il database risponde di nuovo" ;;
    coda) a_posto "la coda dei messaggi è di nuovo in pari" ;;
    email) a_posto "è cominciato un giorno nuovo per la quota delle email" ;;
    errori_app) a_posto "gli errori dell'app sono tornati pochi" ;;
    apple_revoche) a_posto "nessun account eliminato è rimasto collegato ad Apple" ;;
    apple_senza_chiave) a_posto "chi entra con Apple ha di nuovo la chiave per scollegarlo" ;;
    apple_conteggio) a_posto "il conteggio dell'accesso Apple funziona di nuovo" ;;
    fattore_codici) a_posto "nessuno ha più tanti codici di accesso sbagliati nelle ultime 24 ore" ;;
    fattore_conteggio) a_posto "il conteggio dei codici sbagliati funziona di nuovo" ;;
    segreto_apple) a_posto "il segreto di Apple è stato rinnovato" ;;
    errori_difetti) a_posto "i difetti dell'app nelle ultime 24 ore sono tornati pochi" ;;
    errori_pieno) a_posto "il registro degli errori dell'app ha di nuovo posto" ;;
    errori_conteggio) a_posto "il conteggio degli errori dell'app funziona di nuovo" ;;
    disco) a_posto "lo spazio su disco è tornato sopra il 15%" ;;
    *) rm -f "$file" ;;
  esac
done

# Problemi chiusi, per i proprietari: il primo giro senza il problema fa partire la calma (il file
# passa da "aperto" all'ora); dopo 15 minuti di calma, fuori dalla fascia di silenzio, il messaggio
# "a posto". Gli errori puntuali (tetto delle email) non hanno "a posto" e si dimenticano dopo 6
# ore, come per il tecnico. Senza proprietari collegati non c'è nessuno a cui dirlo.
if [ "$SALONE_NOTO" -eq 0 ]; then
  # Database giù: non si sa se i problemi sono davvero chiusi. La calma riparte quando torna.
  for _f in "$STATO"/salone/*; do
    [ -f "$_f" ] || continue
    echo aperto > "$_f"
  done
else
  for _f in "$STATO"/salone/*; do
    [ -f "$_f" ] || continue
    chiave="$(basename "$_f")"
    case "$presenti" in *" $chiave "*) continue ;; esac
    case "$(cat "$_f" 2>/dev/null || true)" in '' | *[!0-9]*) echo "$ora" > "$_f"; continue ;; esac
    if [ -z "$CHAT_SALONE" ]; then rm -f "$_f"; continue; fi
    case "$chiave" in
      postino) testo="le notifiche ai clienti sono ripartite." ;;
      coda) testo="le notifiche ai clienti sono di nuovo puntuali." ;;
      email) testo="le email sono di nuovo disponibili." ;;
      *) testo="" ;;
    esac
    if [ -z "$testo" ]; then
      [ "$(eta "$_f")" -lt "$RIPETI_SECONDI" ] || rm -f "$_f"
      continue
    fi
    [ "$(eta "$_f")" -ge "$CALMA_SECONDI" ] && ! in_silenzio || continue
    if al_salone "$testo"; then rm -f "$_f"; fi
  done
fi

exit "$invii_falliti"
