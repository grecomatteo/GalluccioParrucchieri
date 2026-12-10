#!/bin/sh
# Lancia docker compose sul backend di produzione con il file dei segreti giusto.
# Uso: sudo sh infra/scripts/compose.sh <comando compose>   (es. up -d, ps, logs auth)
set -eu
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${GALLUCCIO_ENV:-/etc/galluccio/secrets/supabase.env}"
[ -r "$ENV_FILE" ] || { echo "File dei segreti non leggibile: $ENV_FILE" >&2; exit 1; }
exec docker compose --project-directory "$INFRA" --env-file "$ENV_FILE" -f "$INFRA/compose.yml" "$@"
