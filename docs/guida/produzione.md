# Messa in produzione del backend

Come si installa, si protegge, si aggiorna e si ripristina il backend su una VPS. Vale uguale per la VPS di prova di Matteo (mgvps) e per quella di produzione, ancora da scegliere (VPS-01 in [decisioni aperte](../decisioni-aperte.md)). Il perché delle scelte è in [ADR 0003](../adr/0003-ingresso-con-tunnel-e-supabase-ridotto.md); com'è fatto il database è in [backend](backend.md).

## Com'è fatto

```
App e sito ──HTTPS──▶ Cloudflare (DNS, certificato, cache, limite dei login)
                          │ tunnel in uscita dalla VPS: nessuna porta aperta
                          ▼
VPS  ┌─ galluccio (un progetto Compose, budget comune: 1 core, 2,5 GiB) ───────────┐
     │ cloudflared ─▶ api-gw (Envoy) ─▶ auth · rest · storage(+imgproxy) · realtime │
     │                                     └──────────▶ db (Postgres 17)          │
     │ studio + meta: spenti; a richiesta solo su 127.0.0.1, aperti via Tailscale │
     └─────────────────────────────────────────────────────────────────────────────┘
```

Tutto sta in `infra/`:

| Percorso                                          | Cosa contiene                                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `infra/compose.yml`                               | i servizi, con limiti, reti e regole di sicurezza (spiegate in testa al file)                                                                           |
| `infra/.env.example`                              | l'elenco delle variabili, senza segreti                                                                                                                 |
| `infra/cloudflared/config.yml`                    | le regole del tunnel: quali percorsi arrivano al gateway                                                                                                |
| `infra/systemd/galluccio.slice`                   | il budget di risorse comune a tutti i container                                                                                                         |
| `infra/scripts/compose.sh`                        | lancia `docker compose` con il file dei segreti giusto; tutti i comandi passano da qui                                                                  |
| `infra/scripts/genera-segreti.sh`                 | crea il file dei segreti con chiavi nuove                                                                                                               |
| `infra/scripts/migrazioni.sh`                     | applica le migrazioni nuove di `supabase/migrations/` (mai il seed)                                                                                     |
| `infra/scripts/backup.sh`                         | copia di dati, schema e file di Storage                                                                                                                 |
| `infra/scripts/ripristina.sh`                     | ripristino su un backend nuovo                                                                                                                          |
| `infra/scripts/pulizia-registro.sh`               | cancella dal registro degli accessi di Auth le voci più vecchie di 90 giorni e dall'elenco degli account eliminati le righe più vecchie di 90 giorni    |
| `infra/systemd/galluccio-pulizia.{service,timer}` | lanciano la pulizia ogni notte alle 3:30                                                                                                                |
| `infra/supabase/`                                 | file ufficiali di Supabase self-hosted **v0.8.6**, copiati senza modifiche (gateway, script SQL di avvio, generazione delle chiavi), licenza Apache 2.0 |

Rispetto al compose ufficiale mancano apposta: **Supavisor** (usiamo solo PostgREST, non servono connessioni dirette al database), **Vector e Logflare** (i log restano quelli di Docker, con rotazione), **Edge Functions** (si aggiungono con la prima funzione server: revoca del token Apple, BE-04, o notifiche). Studio e postgres-meta stanno nel profilo `pannello`, spenti di default.

Consumi misurati il 10/12/2026 con le nostre migrazioni: circa 0,5 GiB a riposo, 1,2 GiB al picco con Studio acceso. Con 1 core: 556 letture al secondo, 6–7 login al secondo, 200 connessioni Realtime senza problemi.

### Regole (controllate in CI)

`scripts/__tests__/compose-produzione.test.js` fallisce se una di queste si rompe:

- nessuna porta pubblicata, tranne Studio su `127.0.0.1` nel profilo `pannello`;
- `mem_limit` e `cpus` su ogni servizio, e tutti dentro il budget comune (`cgroup_parent`);
- immagini fissate a una versione, niente `latest`, niente `container_name` (i nomi sono `galluccio-<servizio>-1`, così due installazioni non si scontrano);
- niente `privileged`, `network_mode: host` o socket di Docker; `no-new-privileges` ovunque; `cap_drop: ALL` dove l'immagine lo permette (tutti tranne Postgres, Envoy e Studio);
- database e servizi interni solo sulla rete `interna` (`internal: true`, nessuna uscita); escono solo Auth (SMTP, Google, Apple), cloudflared e Studio quando è acceso;
- le regole del tunnel lasciano passare solo `/auth/v1/`, `/rest/v1/`, `/storage/v1/`, `/realtime/v1/`;
- la pulizia del registro rifiuta un numero di giorni non intero o sotto 30, e il timer gira ogni notte recuperando le notti perse.

## Ingresso: Cloudflare Tunnel

Sulla VPS non si apre nessuna porta: il container `cloudflared` apre un tunnel **in uscita** verso Cloudflare, che riceve il traffico su `api.<dominio>` e lo manda dentro.

**Il gateway non basta da solo.** Envoy, oltre all'API, instrada anche Studio (`/`), postgres-meta (`/pg/`, che esegue SQL qualsiasi) e `/mcp`, protetti solo da utente e password. Per questo le regole del tunnel (`infra/cloudflared/config.yml`) fanno passare solo i percorsi dell'API, e Studio e meta restano spenti. Le regole bloccano anche:

- i percorsi che Envoy riscrive prima di instradare: `..`, `/./`, `//`, barre rovesciate e le forme codificate (`%2e`, `%2f`, `%5c`). Senza questa regola `/rest/v1/../../pg/` diventerebbe `/pg/` e `/auth/v1//admin/users` diventerebbe `/auth/v1/admin/users`;
- `/auth/v1/admin` (gestione degli utenti con la chiave segreta: solo dall'interno);
- `/realtime/v1/api` (gestione dei tenant di Realtime).

Per controllare una regola senza rete:

```bash
docker run --rm -v "$PWD/infra/cloudflared/config.yml:/c.yml:ro" cloudflare/cloudflared:2026.12.0 \
  tunnel --config /c.yml ingress rule https://api.example.it/pg/query
```

### Impostazioni sul pannello di Cloudflare (una volta per dominio)

1. **Dominio** `.it` del salone (VPS-04): registrato presso un registrar italiano o europeo (Cloudflare Registrar non vende i `.it`), con i DNS spostati su Cloudflare e DNSSEC attivo.
2. **Tunnel**: Zero Trust → Reti → Tunnel → crea un tunnel con configurazione **locale** (non dal pannello: le regole stanno nella repo). Il file delle credenziali va in `/etc/galluccio/secrets/cloudflared.json`, di proprietà dell'utente del container (`sudo chown 65532:65532` e `chmod 400`): Compose lo monta con i permessi dell'host e cloudflared non gira come root, quindi con root 600 il tunnel non parte. L'UUID va in `CLOUDFLARED_TUNNEL_ID`. DNS: `api` come CNAME verso `<UUID>.cfargotunnel.com`, nuvola arancione.
3. **Cache**: regola "Bypass cache" per `api.<dominio>` tranne `/storage/v1/object/public/*` e `/storage/v1/render/image/public/*`. Storage serve anche i file **privati** con `cache-control: max-age=3600` (il valore predefinito degli upload di supabase-js) e Cloudflare mette in cache per estensione (`.jpg`, `.mp4`): senza la regola una foto privata potrebbe finire nella cache. Le foto pubbliche della vetrina invece conviene tenerle in cache.
4. **Limite dei login** (la regola di rate limit gratuita della zona): per IP sui percorsi `/auth/v1/token`, `/auth/v1/verify`, `/auth/v1/otp`, `/auth/v1/recover`, `/auth/v1/signup`. Sul piano gratuito periodo e blocco sono fissi a 10 secondi: proposta 5 richieste ogni 10 secondi per IP. Copre la parte "limiti sul proxy" della revisione R-01.
5. **Limiti di Cloudflare da sapere**: al massimo 100 MB per richiesta (gli upload grandi usano TUS a pezzi da 6 MB) e circa 100 secondi per una risposta (errore 524).

### L'indirizzo vero del cliente

Dietro tunnel e gateway Auth vedrebbe ogni richiesta arrivare dallo stesso indirizzo, e i suoi limiti "per IP" diventerebbero un limite unico per tutti: un malintenzionato bloccherebbe il login a chiunque. Per questo il compose imposta `GOTRUE_RATE_LIMIT_HEADER=CF-Connecting-IP`: l'intestazione la scrive Cloudflare e chi passa dal tunnel non può falsificarla. Provato in locale: dopo 30 codici sbagliati dallo stesso indirizzo Auth risponde 429, mentre un altro indirizzo continua a passare.

## Installazione passo passo

Ogni intervento sulla VPS lo approva Matteo, con backup e rollback scritti prima. Comandi da utente con `sudo`.

1. **Budget di risorse** (una volta): `sudo cp infra/systemd/galluccio.slice /etc/systemd/system/ && sudo systemctl daemon-reload`. Docker deve usare il driver cgroup di systemd (predefinito su Ubuntu 24.04). Rollback: togliere il file e `CGROUP_PARENT` vuoto.
2. **Codice**: la repo in `/opt/apps/galluccio/`, su un tag di release (`git checkout <tag>`).
3. **Segreti**: `sudo sh infra/scripts/genera-segreti.sh` crea `/etc/galluccio/secrets/supabase.env` (cartella root 700, file 600) con chiavi nuove; poi si completano a mano indirizzi, `CLOUDFLARED_TUNNEL_ID` e SMTP. Una copia va nel gestore di password di Matteo, e la cartella entra nel backup cifrato della macchina.
4. **Credenziali del tunnel** in `/etc/galluccio/secrets/cloudflared.json` (`chown 65532:65532`, `chmod 400`, vedi sopra).
5. **Avvio**: `sudo sh infra/scripts/compose.sh up -d`, poi `sudo sh infra/scripts/compose.sh ps` finché tutti sono `healthy`. Le immagini sono tutte disponibili per arm64.
6. **Migrazioni**: `sudo sh infra/scripts/migrazioni.sh --prova` (elenca), poi senza `--prova`. Mai `supabase/seed.sql`. Sempre con lo stack avviato e `healthy`: dalla 0013 le migrazioni creano il bucket delle foto, e la tabella `storage.buckets` la prepara il servizio Storage al primo avvio.
7. **Primo proprietario**: dopo che si è registrato dall'app, la riga in `ruoli_utente` (SQL in [backend](backend.md)), da Studio o con `compose.sh exec db psql`.
8. **Pulizia notturna del registro** (una volta): `sudo cp infra/systemd/galluccio-pulizia.service infra/systemd/galluccio-pulizia.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now galluccio-pulizia.timer`. Prova subito con `sudo systemctl start galluccio-pulizia.service && journalctl -u galluccio-pulizia -n 5`. Rollback: `systemctl disable --now galluccio-pulizia.timer` e togliere i due file.
9. **Prove a mano**: registrazione, email in italiano con il codice "valido 10 minuti", recupero password, prenotazione; `https://api.<dominio>/pg/query` e `https://api.<dominio>/` devono rispondere 404.

### Studio (pannello di amministrazione)

```bash
sudo sh infra/scripts/compose.sh --profile pannello up -d studio   # accende studio e meta
sudo tailscale serve --bg --https=8443 http://127.0.0.1:54323         # solo dalla tailnet
sudo sh infra/scripts/compose.sh --profile pannello stop studio meta # dopo l'uso
```

Studio self-hosted non ha ruoli: chi lo apre è amministratore del database. Per questo resta spento e mai su internet.

## Auth: stessi valori del locale

`supabase/config.jsonc` configura solo lo stack locale. In produzione gli stessi valori sono scritti nel servizio `auth` di `infra/compose.yml`; quando si cambia un valore in uno dei due posti, si cambia anche nell'altro e in questa tabella.

| Regola                                            | `supabase/config.jsonc`                                              | Variabile nel compose                                                                                          | Valore                                                                                        |
| ------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Conferma dell'email obbligatoria                  | `auth.email.enable_confirmations`                                    | `GOTRUE_MAILER_AUTOCONFIRM`                                                                                    | `false`                                                                                       |
| Codice di 6 cifre                                 | `auth.email.otp_length`                                              | `GOTRUE_MAILER_OTP_LENGTH`                                                                                     | `6`                                                                                           |
| Codice valido 10 minuti                           | `auth.email.otp_expiry`                                              | `GOTRUE_MAILER_OTP_EXP`                                                                                        | `600`                                                                                         |
| Un codice al massimo ogni 60 secondi              | `auth.email.max_frequency`                                           | `GOTRUE_SMTP_MAX_FREQUENCY`                                                                                    | `60s`                                                                                         |
| Password: almeno 8 caratteri                      | `auth.minimum_password_length`                                       | `GOTRUE_PASSWORD_MIN_LENGTH`                                                                                   | `8`                                                                                           |
| Password: lettere e numeri                        | `auth.password_requirements`                                         | `GOTRUE_PASSWORD_REQUIRED_CHARACTERS`                                                                          | `abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789`                             |
| Cambio password con riconferma                    | `auth.email.secure_password_change`                                  | `GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION`                                                     | `true`                                                                                        |
| Cambio email confermato da entrambi gli indirizzi | `auth.email.double_confirm_changes`                                  | `GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED`                                                                    | `true`                                                                                        |
| Durata del token di accesso                       | `auth.jwt_expiry`                                                    | `GOTRUE_JWT_EXP` (da `JWT_EXPIRY`)                                                                             | `3600`                                                                                        |
| Rotazione dei refresh token                       | `auth.enable_refresh_token_rotation`, `refresh_token_reuse_interval` | `GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED`, `GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL`               | `true`, `10`                                                                                  |
| Niente accessi anonimi                            | `auth.enable_anonymous_sign_ins`                                     | `GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED`                                                                      | `false`                                                                                       |
| Indirizzi di ritorno                              | `auth.site_url`, `auth.additional_redirect_urls`                     | `GOTRUE_SITE_URL`, `GOTRUE_URI_ALLOW_LIST` (da `SITE_URL`, `ADDITIONAL_REDIRECT_URLS`)                         | solo `galluccioparrucchieri://**` e il dominio del sito: **mai** `exp://**` né `localhost`    |
| Testi delle email in italiano                     | `auth.email.template.*`, `auth.email.notification.*`                 | `GOTRUE_MAILER_TEMPLATES_<TIPO>` (un **indirizzo** da cui scaricare il file) e `GOTRUE_MAILER_SUBJECTS_<TIPO>` | **da fare** con il fornitore email (VPS-02): i file di `supabase/templates/` serviti dal sito |
| Avvisi di password ed email cambiate              | `auth.email.notification.password_changed`, `email_changed`          | `GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED`, `GOTRUE_MAILER_NOTIFICATIONS_EMAIL_CHANGED_ENABLED`    | `true`                                                                                        |
| Invii di email all'ora (per tutto il servizio)    | `auth.rate_limit.email_sent` (in locale 2)                           | `GOTRUE_RATE_LIMIT_EMAIL_SENT` (da `RATE_LIMIT_EMAIL_SENT`)                                                    | `20` con il piano gratuito di Sweego (100 al giorno), `100` con quello a pagamento            |
| Verifiche del codice per IP ogni 5 minuti         | `auth.rate_limit.token_verifications`                                | `GOTRUE_RATE_LIMIT_VERIFY`                                                                                     | `30`, per indirizzo vero grazie a `GOTRUE_RATE_LIMIT_HEADER`                                  |

`<TIPO>` è `CONFIRMATION`, `RECOVERY`, `EMAIL_CHANGE`, `REAUTHENTICATION` per i codici e `PASSWORD_CHANGED_NOTIFICATION`, `EMAIL_CHANGED_NOTIFICATION` per gli avvisi. Finché i testi non sono collegati, Auth manda i suoi in inglese: si collegano prima di aprire ai clienti.

### Email: Sweego

Le email di Auth (codice di registrazione, recupero password, avvisi) partono da **Sweego** (VPS-02), fornitore francese con dati in Francia, dal `.it` del salone. Chi entra con Google o Apple non riceve il codice di conferma, quindi ogni accesso social è un'email in meno.

- **Piano**: gratuito, 100 email al giorno, senza logo di Sweego nelle email. Se all'apertura le registrazioni superano la quota, si passa per un mese al piano da 10 € (20.000 al mese) e si alza `RATE_LIMIT_EMAIL_SENT` a 100.
- **Dominio**: nel pannello di Sweego si aggiunge il dominio del salone e si mettono nel DNS i record che Sweego mostra (SPF, DKIM, DMARC). Finché il dominio non è verificato, le email non partono.
- **Credenziali**: nel pannello, sezione Credentials, si creano utente e password SMTP legati al dominio; vanno in `SMTP_USER` e `SMTP_PASS` del file dei segreti, mai altrove. La password si vede una volta sola: copia subito nel gestore di password di Matteo.
- **Server**: `smtp.sweego.io`, porta 587 con STARTTLS (la 25 è chiusa sulla VPS). L'host è quello indicato dalle integrazioni pubbliche di Sweego: si ricontrolla nel pannello quando si creano le credenziali.
- **Mittente**: `SMTP_ADMIN_EMAIL`, per esempio `noreply@<dominio>.it`, con nome "Galluccio Parrucchieri".
- **Clienti Apple con email nascosta**: chi entra con Apple può scegliere "Nascondi la mia email"; le email verso `@privaterelay.appleid.com` arrivano solo se il dominio e l'indirizzo mittente sono registrati presso Apple (passo in [accesso](accesso.md#accendere-apple)).

## Backup e ripristino

**Il dump automatico della VPS da solo non basta.** Su mgvps uno script fa `pg_dumpall` di ogni Postgres prima del backup cifrato. Provato il 10/12/2026: il dump si crea, ma ripristinato su un Supabase nuovo dà 77 errori e **0 utenti recuperati**, perché lo schema di Auth di un'installazione nuova non coincide con quello salvato. Lo teniamo come rete in più, ma il backup che conta è il nostro:

- `sudo sh infra/scripts/backup.sh` scrive in `/srv/backups/galluccio/<data>/`: `dati.sql.gz` (solo dati di `auth`, `storage`, `public` e `private`, dove sta il collegamento tra barbieri e account), `account_eliminati.csv` (id e data degli account eliminati, VPS-05), `schema.sql.gz` (per riferimento) e `storage.tar.gz` (foto e video, che nel database non ci sono). Lo script si ferma con un errore se un dump è incompleto o se una migrazione ha messo tabelle in uno schema nuovo non coperto (si aggiunge in `backup.sh` e `ripristina.sh`). Tiene 14 giorni di copie locali, cancellando solo le proprie cartelle e solo dopo un backup riuscito; da lì le porta fuori il backup cifrato della macchina. Va lanciato prima del backup della macchina (ogni 6 ore su mgvps) e prima di ogni aggiornamento.
- **Ripristino**, su un backend **nuovo** (volumi vuoti): `compose.sh up -d`, `migrazioni.sh`, poi `ripristina.sh /srv/backups/galluccio/<data> [altri elenchi.csv]`. Lo script si rifiuta se trova già degli utenti o se il backup è rovinato o incompleto. Svuota public, private e le tabelle di Storage (dalla 0013 le migrazioni creano il bucket delle foto, che altrimenti bloccherebbe il caricamento), carica i dati e, nella stessa transazione, **rifà l'eliminazione degli account eliminati dopo quel backup**: legge `account_eliminati.csv` del backup stesso e di tutti i backup più recenti nella stessa cartella, più gli elenchi passati a mano. Se qualcosa non va (anche un elenco rovinato) non carica niente. Provato il 10/12/2026: utenti, profili, collegamenti dei barbieri, foto e login tornano come prima; quattro account eliminati dopo il backup (dall'app, dal pannello, dopo l'ultimo backup) restano eliminati, con gli appuntamenti anonimi e il login rifiutato.
- **Account eliminati dopo l'ultimo backup.** Stanno solo nel database che si sta sostituendo. Se quel database si legge ancora, prima di spegnerlo si salva l'elenco e lo si passa a `ripristina.sh`: `sudo sh infra/scripts/compose.sh exec -T db psql -U postgres -h localhost -d postgres -c "\copy private.account_eliminati to stdout with (format csv)" > /root/eliminati.csv`. Se non si legge più (macchina persa), si perdono le eliminazioni fatte dopo l'ultimo backup, come tutti gli altri dati di quel periodo: si rifanno a mano appena il cliente lo segnala, e per questo il backup gira spesso (ogni 6 ore su mgvps).
- Il ripristino si prova davvero a ogni tappa, su una cartella temporanea o una macchina di prova.
- Dove vanno le copie fuori dalla VPS: VPS-03 (proposta: storage S3 in UE con contratto GDPR).
- I dump di Postgres 17.6 contengono righe `\restrict`: si ripristinano solo con un `psql` almeno 17.6 (quello dentro il container va bene).

### Pulizia del registro degli accessi

Auth scrive una voce in `auth.audit_log_entries` a ogni accesso, uscita e rinnovo del token, con indirizzo IP ed email, e non la cancella mai. Ogni notte alle 3:30 `pulizia-registro.sh` cancella le voci **più vecchie di 90 giorni** (decisione T1-10): bastano per capire un abuso o un accesso strano, e il GDPR chiede di non tenere i dati personali più del necessario. Le copie di backup le tengono al massimo altri 14 giorni in locale, più quanto dura la copia fuori dalla VPS (VPS-03). I 90 giorni vanno scritti nell'informativa privacy (ST-09).

- Il numero di giorni si cambia con `PULIZIA_GIORNI` (per esempio in un `systemctl edit galluccio-pulizia.service`, riga `Environment=PULIZIA_GIORNI=120`); sotto 30 lo script si rifiuta.
- Le sessioni scadute, i token di rinnovo revocati e i flussi di accesso vecchi li pulisce Auth da solo; il registro invece cresce senza limite.
- Quando un cliente elimina l'account, le sue voci si cancellano subito con il resto (`elimina_account`).
- Nella stessa passata si tolgono dall'elenco degli account eliminati (VPS-05) le righe più vecchie di **90 giorni** (`ELIMINATI_GIORNI`, minimo 14). L'elenco deve durare almeno quanto la copia di backup più vecchia, ovunque sia: se le copie fuori dalla VPS (VPS-03) durano di più, si alza `ELIMINATI_GIORNI` allo stesso valore.
- Il registro resta in Postgres (non si spegne con `GOTRUE_AUDIT_LOG_DISABLE_POSTGRES`): serve allo scarico dei dati del cliente e a indagare su un abuso, cosa che i log dei container, che ruotano ogni 30 MB, non permettono.

## Aggiornamenti

- **Immagini**: Renovate apre una PR quando esce una versione nuova (gruppo "stack Supabase", sempre con revisione). Prima di unirla si confronta `infra/supabase/` con la release ufficiale corrispondente di Supabase self-hosted (cambi a gateway, SQL di avvio, variabili) e si legge il loro CHANGELOG.
- **Sulla VPS**, a mano: `backup.sh`, `git checkout <tag>`, `compose.sh pull`, `compose.sh up -d`, `migrazioni.sh`, prove a mano. Se applica almeno una migrazione, `migrazioni.sh` riavvia da solo il postino (quando c'è ed è acceso): le impostazioni di un ruolo, come i tempi massimi del postino della 0025, valgono solo per le connessioni aperte dopo. Il postino non ha stato, quindi il riavvio non perde messaggi (ADR 0005). Un servizio nuovo che si collega con un ruolo proprio va aggiunto all'elenco in `migrazioni.sh`. Rollback: tag precedente e `up -d`; se il database è cambiato, ripristino del backup appena fatto.
- **Mai** `docker compose down -v` o `docker system prune --volumes` sulla VPS: cancellano i dati.

## GDPR e regole degli store

Ogni scelta del backend si controlla contro il GDPR e le regole di App Store e Google Play (regola di Matteo). Qui c'è quello che riguarda la produzione; i testi dell'informativa e dei moduli degli store sono ST-09.

**Fornitori che trattano dati dei clienti per conto del salone** (responsabili del trattamento, art. 28): ognuno va nell'informativa e con ognuno serve un accordo sul trattamento dei dati (DPA) firmato o accettato prima di aprire.

| Fornitore                  | Cosa vede                                           | Dove                             | Accordo                                                                                                                                       |
| -------------------------- | --------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| VPS di produzione (VPS-01) | tutto il database e le foto                         | UE (Germania o Finlandia)        | DPA del fornitore (per Hetzner si firma dal pannello)                                                                                         |
| Cloudflare                 | tutto il traffico in chiaro, perché termina l'HTTPS | rete mondiale, società negli USA | DPA incluso nei termini, con clausole contrattuali standard e Data Privacy Framework per il trasferimento fuori UE                            |
| Sweego (email)             | indirizzo email, nome e testo delle email di Auth   | Francia                          | [DPA di Sweego](https://www.sweego.io/data-privacy-agreement-dpa) da firmare; l'elenco dei suoi sub-fornitori va controllato prima di firmare |
| Copie dei backup (VPS-03)  | copia cifrata di database e foto                    | da scegliere in UE               | DPA del fornitore; con un Google Drive personale non c'è, per questo VPS-03 propone uno storage UE                                            |
| Google e Apple (accesso)   | che il cliente entra nell'app del salone            | USA                              | non sono responsabili del salone: il cliente li sceglie e accetta i loro termini; l'informativa dice quali dati arrivano (nome, email)        |

**Conservazione**, da scrivere uguale nell'informativa: registro degli accessi 90 giorni (sopra), copie di backup 14 giorni in locale più la durata della copia fuori dalla VPS, log dei container circa 30 MB a servizio. Quando un cliente elimina l'account, i suoi dati spariscono subito dal database; dai backup escono alla scadenza della copia. Un ripristino non li riporta in vita: `ripristina.sh` rifà le eliminazioni con l'elenco degli account eliminati (solo id e data, 90 giorni, VPS-05), che va citato anche nell'informativa.

**mgvps resta per le prove**: niente dati di clienti veri finché non c'è il DPA del fornitore e la decisione VPS-01.

**Store**: l'eliminazione dell'account dall'app (App Store 5.1.1(v), Google Play) c'è già (`elimina_account`); con Apple serve anche la revoca del token (BE-04). L'accesso con Apple accanto a Google è obbligatorio su iOS. Le email verso i clienti che nascondono l'indirizzo con Apple richiedono la registrazione del mittente (sopra). Le schede "Privacy" di App Store e "Sicurezza dei dati" di Google Play devono elencare anche l'indirizzo IP, che Auth conserva nel registro degli accessi e nelle sessioni.

## Sito web

Il sito non è ancora online: il tunnel oggi lascia passare solo l'API, e dove servirlo (Cloudflare o un container sulla VPS) si decide quando si prepara. Una regola vale comunque, e chi prepara il server o la configurazione del proxy la scrive lì:

**Le rotte dinamiche servono il loro file per ogni id.** `npx expo export` crea un file HTML per ogni schermata, e per le rotte con un parametro un file solo con il nome tra parentesi quadre: `/appuntamenti/<id>` diventa `appuntamenti/[id].html`. Il server deve rispondere a qualsiasi `/appuntamenti/<id>` con quel file e lo stato 200, come fa `npx expo serve`. Se risponde 404, o con la pagina di un'altra rotta, React riprende un HTML diverso da quello che si aspetta e la pagina si rompe (errore #418 nella console). Lo stesso vale per ogni rotta `[parametro]` che si aggiunge: l'elenco sono i file con le parentesi quadre in `dist/`.

## Controlli prima di aprire ai clienti

1. **Segreti nuovi** generati con `genera-segreti.sh`, mai quelli d'esempio; copia nel gestore di password.
2. **Solo l'API è pubblica**: dall'esterno `/`, `/pg/`, `/mcp` e `/auth/v1/admin/users` rispondono 404.
3. **Impostazioni di Cloudflare** fatte: cache e limite dei login (sopra).
4. **Secondo fattore per lo staff.** L'account del proprietario vede i dati di tutti i clienti: prima di andare online si accende il TOTP (`auth.mfa.totp` in locale, `GOTRUE_MFA_TOTP_ENROLL_ENABLED` e `GOTRUE_MFA_TOTP_VERIFY_ENABLED` nel compose, oggi spenti in entrambi) e il gestionale lo chiede ai ruoli dello staff.
5. **Migrazioni senza seed.**
6. **Pulizia dei registri** attiva: `systemctl list-timers galluccio-pulizia.timer` mostra la prossima notte (sopra). I log dei container ruotano da soli (10 MB × 3 per servizio).
7. **Backup** provato con un ripristino, con la stessa conservazione scritta nell'informativa privacy (ST-09).
8. **GDPR**: accordi sul trattamento dei dati firmati o accettati con tutti i fornitori della tabella [GDPR e regole degli store](#gdpr-e-regole-degli-store), e gli stessi fornitori elencati nell'informativa.
9. **Email**: dominio verificato su Sweego, mittente registrato presso Apple per l'email nascosta, testi in italiano collegati e provati (anche verso un indirizzo `@privaterelay.appleid.com`).
10. **Controlli automatici sul database vero**: i lint di Studio senza avvisi, come `npm run db:controlli` in CI.
11. **Sito**: aprendo direttamente l'indirizzo di una rotta dinamica (per esempio `/appuntamenti/<un id vero>`) il server risponde 200 e la console del browser non mostra errori ([Sito web](#sito-web)).

## Come si aggiorna questa pagina

Ogni PR che cambia `infra/` o una regola di Auth in `supabase/config.jsonc` aggiorna qui la parte corrispondente.
