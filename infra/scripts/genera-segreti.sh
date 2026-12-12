#!/bin/sh
# Crea il file dei segreti di produzione con chiavi nuove, partendo da infra/.env.example.
# Usa gli script ufficiali di Supabase copiati in infra/supabase/utils/ (servono openssl e
# node, oppure docker per node). Non sovrascrive mai un file esistente.
# Uso: sudo sh infra/scripts/genera-segreti.sh [file di destinazione]
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${1:-/etc/galluccio/secrets/supabase.env}"
[ -e "$DEST" ] && { echo "Esiste già: $DEST (non lo tocco)" >&2; exit 1; }
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp "$INFRA/.env.example" "$TMP/.env"
# add-new-auth-keys.sh cerca anche un docker-compose.yml da modificare: gliene diamo uno finto,
# perché il nostro compose usa già le chiavi asimmetriche.
: > "$TMP/docker-compose.yml"
(cd "$TMP" && sh "$INFRA/supabase/utils/generate-keys.sh" --update-env > /dev/null)
(cd "$TMP" && sh "$INFRA/supabase/utils/add-new-auth-keys.sh" --update-env > /dev/null) || true
# La password del ruolo del postino (vedi segreti-postino.sh): solo lettere e cifre.
sed -i "s/^POSTINO_DB_PASSWORD=.*/POSTINO_DB_PASSWORD=$(openssl rand -hex 32)/" "$TMP/.env"
for var in POSTINO_DB_PASSWORD POSTGRES_PASSWORD JWT_SECRET ANON_KEY SERVICE_ROLE_KEY DASHBOARD_PASSWORD JWT_KEYS JWT_JWKS SUPABASE_PUBLISHABLE_KEY SUPABASE_SECRET_KEY; do
  grep -q "^${var}=..*" "$TMP/.env" || { echo "Generazione non riuscita: manca $var" >&2; exit 1; }
done
# Una cartella nuova nasce 700; una che esiste già non si tocca (potrebbe essere di sistema).
[ -d "$(dirname "$DEST")" ] || mkdir -m 700 -p "$(dirname "$DEST")"
cp "$TMP/.env" "$DEST"
chmod 600 "$DEST"
echo "Segreti scritti in $DEST. Completa indirizzi, tunnel, SMTP e token di Expo, poi salvane una copia nel gestore di password."
