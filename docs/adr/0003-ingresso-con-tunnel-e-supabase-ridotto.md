---
status: accepted
data: 2026-12-10
---

# Ingresso solo da Cloudflare Tunnel, Supabase ridotto con budget di risorse

Il backend gira sulla VPS di Matteo accanto a servizi già in produzione (Feedway, iduefratelli), che non hanno reverse proxy né porte web aperte: il traffico entra solo da Cloudflare Tunnel. Abbiamo scelto di fare lo stesso: un container **`cloudflared` nel nostro compose**, con le regole del tunnel nella repo, che lascia passare solo i percorsi dell'API (`/auth/v1/`, `/rest/v1/`, `/storage/v1/`, `/realtime/v1/`); nessuna porta pubblicata, Studio solo da Tailscale. Supabase gira **ridotto** (senza Supavisor, Vector, Logflare ed Edge Functions; Studio e postgres-meta a richiesta) dentro un **budget comune** di 1 core e 2,5 GiB (slice di systemd), misurato sufficiente con ampio margine: 0,5 GiB a riposo, 1,2 GiB al picco. Lo stesso modello vale per la VPS di produzione, qualunque sia.

## Opzioni considerate

- **Reverse proxy (Caddy o Traefik) con porte 80/443 aperte**: scartato, apre porte che oggi sulla VPS sono chiuse a tre livelli e aggiunge certificati da gestire.
- **Tunnel verso il gateway senza regole per percorso**, come proposto inizialmente: scartato, il gateway ufficiale instrada anche Studio e postgres-meta (SQL qualsiasi) protetti solo da una password.
- **Stack Supabase completo** (con log e pooler, 4 GB consigliati): scartato, non serve e non sta nel budget accanto agli altri servizi.

## Conseguenze

- Cloudflare termina l'HTTPS e vede il traffico in chiaro: entra tra i responsabili del trattamento dell'informativa privacy (ST-09).
- Limiti di Cloudflare: 100 MB per richiesta (upload grandi a pezzi con TUS), circa 100 secondi per risposta.
- Auth deve leggere l'indirizzo del cliente da `CF-Connecting-IP`, altrimenti i suoi limiti per IP diventano un limite unico per tutti.
- Niente log centralizzati né sezione log di Studio: si usano i log di Docker con rotazione.
- Il dump automatico della VPS non basta a ripristinare Supabase: serve il nostro backup dei dati con una procedura di ripristino provata.
- I file ufficiali di Supabase stanno copiati in `infra/supabase/` a una versione fissa: ogni aggiornamento li confronta con la release nuova.

Dettagli e prove: [guida di produzione](../guida/produzione.md).
