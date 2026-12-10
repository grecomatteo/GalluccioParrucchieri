#!/bin/sh
# Cancella dal registro degli accessi di Auth (auth.audit_log_entries) le voci più vecchie di
# PULIZIA_GIORNI giorni (predefinito 90): ogni voce contiene IP ed email, e il GDPR chiede di
# non tenerle più del necessario. Lo lancia ogni notte galluccio-pulizia.timer.
# Uso: sudo sh infra/scripts/pulizia-registro.sh
set -eu
GIORNI="${PULIZIA_GIORNI:-90}"
case "$GIORNI" in
  '' | *[!0-9]*) echo "PULIZIA_GIORNI deve essere un numero intero di giorni: '$GIORNI'" >&2; exit 1 ;;
esac
[ "$GIORNI" -ge 30 ] || { echo "PULIZIA_GIORNI sotto 30 non è ammesso: servono per indagare su un abuso" >&2; exit 1; }
INFRA="$(cd "$(dirname "$0")/.." && pwd)"
cancellate="$(sh "$INFRA/scripts/compose.sh" exec -T db psql -U postgres -h localhost -d postgres \
  -v ON_ERROR_STOP=1 -X -q -At \
  -c "with via as (delete from auth.audit_log_entries
        where created_at < now() - make_interval(days => $GIORNI) returning 1)
      select count(*) from via")"
echo "Registro degli accessi: cancellate $cancellate voci più vecchie di $GIORNI giorni."
