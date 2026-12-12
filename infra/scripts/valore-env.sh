# Funzione condivisa dagli script di infra/ (si carica con `. valore-env.sh`, non si lancia).
# valore_env <file> <NOME>: ultimo valore di NOME nel file dei segreti, senza le virgolette intorno,
# come lo legge Compose.
valore_env() {
  _v="$(sed -n "s/^$2=//p" "$1" | tr -d '\r' | tail -n 1)"
  case "$_v" in
    \"*\") _v="${_v#\"}"; _v="${_v%\"}" ;;
    \'*\') _v="${_v#\'}"; _v="${_v%\'}" ;;
  esac
  printf '%s' "$_v"
}
