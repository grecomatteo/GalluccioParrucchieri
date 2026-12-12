#!/bin/sh
# Prepara i file segreti del postino dal file dei segreti (supabase.env), che resta l'unica fonte:
#   postino-db     password del ruolo "postino" (POSTINO_DB_PASSWORD; se manca la genera e la
#                  aggiunge in fondo al file dei segreti)
#   expo-token     token d'accesso di Expo per le push (EXPO_ACCESS_TOKEN)
#   smtp-password  password SMTP di Sweego, la stessa di Auth (SMTP_PASS)
# Li scrive in SEGRETI_DIR (predefinito /etc/galluccio/secrets) di proprietà dell'utente del
# container (1000, "node") con permessi 400: Compose monta i file segreti con i permessi dell'host
# e il postino non gira come root. Riscrive un file solo se il valore è cambiato.
# La lancia compose.sh prima di ogni comando: non serve chiamarla a mano.
# Uso: sudo sh infra/scripts/segreti-postino.sh <file dei segreti>
set -eu
ENV_FILE="${1:?Uso: segreti-postino.sh <file dei segreti>}"
[ -r "$ENV_FILE" ] || { echo "File dei segreti non leggibile: $ENV_FILE" >&2; exit 1; }
UTENTE="${POSTINO_UID:-1000}"

# Ultimo valore di una variabile, senza le virgolette intorno (come le legge Compose).
valore() {
  v="$(sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1)"
  case "$v" in
    \"*\") v="${v#\"}"; v="${v%\"}" ;;
    \'*\') v="${v#\'}"; v="${v%\'}" ;;
  esac
  printf '%s' "$v"
}

DIR="$(valore SEGRETI_DIR)"
DIR="${DIR:-/etc/galluccio/secrets}"
[ -d "$DIR" ] || mkdir -m 700 -p "$DIR"

if [ -z "$(valore POSTINO_DB_PASSWORD)" ]; then
  nuova="$(openssl rand -hex 32)"
  [ "${#nuova}" -eq 64 ] || { echo "Generazione della password del postino non riuscita" >&2; exit 1; }
  # Una riga vuota già presente si sostituisce, altrimenti si aggiunge in fondo.
  if grep -q '^POSTINO_DB_PASSWORD=$' "$ENV_FILE"; then
    sed -i "s/^POSTINO_DB_PASSWORD=\$/POSTINO_DB_PASSWORD=$nuova/" "$ENV_FILE"
  else
    printf '\n# Password del ruolo "postino" (generata da segreti-postino.sh).\nPOSTINO_DB_PASSWORD=%s\n' "$nuova" >> "$ENV_FILE"
  fi
  echo "Generata POSTINO_DB_PASSWORD in $ENV_FILE: salvane una copia nel gestore di password." >&2
fi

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
