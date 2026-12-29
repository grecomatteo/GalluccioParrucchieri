#!/bin/sh
# Prepara i file segreti del postino dal file dei segreti (supabase.env), che resta l'unica fonte:
#   postino-db     password del ruolo "postino" (POSTINO_DB_PASSWORD; se manca la genera e la
#                  aggiunge in fondo al file dei segreti)
#   expo-token     token d'accesso di Expo per le push (EXPO_ACCESS_TOKEN)
#   smtp-password  password SMTP di Sweego, la stessa di Auth (SMTP_PASS)
#   apple-p8       chiave .p8 di Apple, su una riga in base64 (APPLE_CHIAVE_P8)
#   apple-cifratura  chiave che cifra nel database quelle di Apple dei clienti
#                  (APPLE_CHIAVE_CIFRATURA; se manca la genera). Persa questa, le revoche in attesa
#                  non si possono più fare: va nel gestore di password come le altre
# Li scrive in SEGRETI_DIR (predefinito /etc/galluccio/secrets) di proprietà dell'utente del
# container (1000, "node") con permessi 400: Compose monta i file segreti con i permessi dell'host
# e il postino non gira come root. Riscrive un file solo se il valore è cambiato.
# La lancia compose.sh prima di ogni comando: non serve chiamarla a mano.
# Uso: sudo sh infra/scripts/segreti-postino.sh <file dei segreti>
set -eu
ENV_FILE="${1:?Uso: segreti-postino.sh <file dei segreti>}"
[ -r "$ENV_FILE" ] || { echo "File dei segreti non leggibile: $ENV_FILE" >&2; exit 1; }
UTENTE="${POSTINO_UID:-1000}"

. "$(cd "$(dirname "$0")" && pwd)/valore-env.sh"
valore() { valore_env "$ENV_FILE" "$1"; }

DIR="$(valore SEGRETI_DIR)"
DIR="${DIR:-/etc/galluccio/secrets}"
[ -d "$DIR" ] || mkdir -m 700 -p "$DIR"

# genera <NOME> <a cosa serve>: 64 cifre esadecimali nel file dei segreti, se il valore manca.
genera() {
  [ -z "$(valore "$1")" ] || return 0
  nuova="$(openssl rand -hex 32)"
  [ "${#nuova}" -eq 64 ] || { echo "Generazione di $1 non riuscita" >&2; exit 1; }
  # Una riga vuota già presente si sostituisce, altrimenti si aggiunge in fondo.
  if grep -q "^$1=\$" "$ENV_FILE"; then
    sed -i "s/^$1=\$/$1=$nuova/" "$ENV_FILE"
  else
    printf '\n# %s (generata da segreti-postino.sh).\n%s=%s\n' "$2" "$1" "$nuova" >> "$ENV_FILE"
  fi
  echo "Generata $1 in $ENV_FILE: salvane una copia nel gestore di password." >&2
}
genera POSTINO_DB_PASSWORD 'Password del ruolo "postino"'
genera APPLE_CHIAVE_CIFRATURA 'Cifra nel database le chiavi di Apple dei clienti'

scrivi() { # file valore
  destinazione="$DIR/$1"
  if [ -f "$destinazione" ] && printf '%s' "$2" | cmp -s - "$destinazione"; then return 0; fi
  tmp="$(mktemp "$DIR/.$1.XXXXXX")"
  printf '%s' "$2" > "$tmp"
  chown "$UTENTE:$UTENTE" "$tmp"
  chmod 400 "$tmp"
  mv -f "$tmp" "$destinazione"
}

umask 077
scrivi postino-db "$(valore POSTINO_DB_PASSWORD)"
scrivi expo-token "$(valore EXPO_ACCESS_TOKEN)"
scrivi smtp-password "$(valore SMTP_PASS)"
scrivi apple-p8 "$(valore APPLE_CHIAVE_P8)"
scrivi apple-cifratura "$(valore APPLE_CHIAVE_CIFRATURA)"
