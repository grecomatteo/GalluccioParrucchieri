"""Legge le risposte dell'API dei bot di Telegram per controlli.sh (allarmi della VPS, T3-14).

Uso (sempre con python3 -I, la risposta di Telegram sullo standard input):
  telegram.py nome            risposta di getMe -> nome utente del bot, se valido
  telegram.py aggiornamenti   risposta di getUpdates -> una riga per aggiornamento:
                                "U <update_id>"            ogni aggiornamento (per l'offset)
                                "C <chat_id> <codice>"     "/start <codice>" da una chat privata
                                "A <chat_id>"              un altro messaggio da una chat privata
Scrive solo numeri e codici controllati: niente testi, nomi o altri dati delle persone, che lo
script non deve vedere né salvare.
"""

import json
import re
import sys

CODICE = re.compile(r"/start(?:@\w+)?\s+([0-9a-f]{32})")
NOME = re.compile(r"[A-Za-z][A-Za-z0-9_]{3,30}[Bb][Oo][Tt]")


def intero(valore):
    return valore if isinstance(valore, int) and not isinstance(valore, bool) else None


def nome(risposta):
    utente = risposta.get("result") if risposta.get("ok") is True else None
    valore = utente.get("username") if isinstance(utente, dict) else None
    if isinstance(valore, str) and NOME.fullmatch(valore):
        print(valore)


def aggiornamenti(risposta):
    elenco = risposta.get("result") if risposta.get("ok") is True else None
    if not isinstance(elenco, list):
        return
    for agg in elenco:
        if not isinstance(agg, dict) or intero(agg.get("update_id")) is None:
            continue
        print(f"U {agg['update_id']}")
        messaggio = agg.get("message")
        if not isinstance(messaggio, dict):
            continue
        chat = messaggio.get("chat")
        if not isinstance(chat, dict) or chat.get("type") != "private":
            continue
        numero = intero(chat.get("id"))
        # Le chat private sono numeri positivi che stanno in un bigint del database.
        if numero is None or numero <= 0 or numero >= 2**63:
            continue
        testo = messaggio.get("text")
        trovato = CODICE.fullmatch(testo.strip()) if isinstance(testo, str) else None
        print(f"C {numero} {trovato.group(1)}" if trovato else f"A {numero}")


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("nome", "aggiornamenti"):
        print("Uso: telegram.py nome|aggiornamenti", file=sys.stderr)
        return 2
    try:
        risposta = json.load(sys.stdin)
    except (ValueError, UnicodeDecodeError):
        return 0
    if isinstance(risposta, dict):
        (nome if sys.argv[1] == "nome" else aggiornamenti)(risposta)
    return 0


if __name__ == "__main__":
    sys.exit(main())
