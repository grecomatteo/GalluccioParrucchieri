# Verificatore SCRAM-SHA-256 di una password letta da stdin, nel formato che Postgres accetta in
# `alter role ... password '<verificatore>'`. Così la password in chiaro non arriva mai a Postgres:
# né nei log, né in pg_stat_statements. Uso: printf '%s' "$password" | python3 -I scram.py
import base64, hashlib, hmac, os, sys

password = sys.stdin.buffer.read()
sale = os.urandom(16)
iterazioni = 4096
salata = hashlib.pbkdf2_hmac("sha256", password, sale, iterazioni)
chiave_client = hmac.new(salata, b"Client Key", hashlib.sha256).digest()
chiave_server = hmac.new(salata, b"Server Key", hashlib.sha256).digest()
b64 = lambda b: base64.b64encode(b).decode()
print(f"SCRAM-SHA-256${iterazioni}:{b64(sale)}${b64(hashlib.sha256(chiave_client).digest())}:{b64(chiave_server)}")
