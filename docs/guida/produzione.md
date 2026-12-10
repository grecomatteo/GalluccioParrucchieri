# Messa in produzione del backend: checklist di sicurezza

Cosa va controllato prima che il Supabase della VPS riceva clienti veri. Nasce dalla revisione critica delle fondamenta del backend (problemi R-01 e R-09, I-04): la configurazione sicura della repo vale **solo in locale**, la produzione va impostata a parte. L'installazione è seguita nella decisione BE-01 ([decisioni aperte](../decisioni-aperte.md)); il come è fatto il backend è in [backend](backend.md).

## Perché serve

`supabase/config.jsonc` configura lo stack locale avviato dalla CLI. Il Supabase self-hosted (compose ufficiale in Docker) non lo legge: si configura con variabili d'ambiente, e dove una manca usa il valore predefinito del servizio, che spesso è meno prudente del nostro (password da 6 caratteri, codice valido 1 ora, nessuna regola sui caratteri). Senza questa lista la produzione partirebbe con quei valori senza che nessuno se ne accorga.

## Auth: stessi valori del locale

Nel servizio `auth` del compose (GoTrue), ogni riga di `supabase/config.jsonc` ha la sua variabile. Quando si cambia un valore in uno dei due posti, si cambia anche nell'altro e in questa tabella.

| Regola                                            | `supabase/config.jsonc`                                              | Variabile in produzione                                                                                        | Valore                                                                                     |
| ------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Conferma dell'email obbligatoria                  | `auth.email.enable_confirmations`                                    | `GOTRUE_MAILER_AUTOCONFIRM`                                                                                    | `false`                                                                                    |
| Codice di 6 cifre                                 | `auth.email.otp_length`                                              | `GOTRUE_MAILER_OTP_LENGTH`                                                                                     | `6`                                                                                        |
| Codice valido 10 minuti                           | `auth.email.otp_expiry`                                              | `GOTRUE_MAILER_OTP_EXP`                                                                                        | `600`                                                                                      |
| Un codice al massimo ogni 60 secondi              | `auth.email.max_frequency`                                           | `GOTRUE_SMTP_MAX_FREQUENCY`                                                                                    | `60s`                                                                                      |
| Password: almeno 8 caratteri                      | `auth.minimum_password_length`                                       | `GOTRUE_PASSWORD_MIN_LENGTH`                                                                                   | `8`                                                                                        |
| Password: lettere e numeri                        | `auth.password_requirements`                                         | `GOTRUE_PASSWORD_REQUIRED_CHARACTERS`                                                                          | `abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789`                          |
| Cambio password con riconferma                    | `auth.email.secure_password_change`                                  | `GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION`                                                     | `true`                                                                                     |
| Cambio email confermato da entrambi gli indirizzi | `auth.email.double_confirm_changes`                                  | `GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED`                                                                    | `true`                                                                                     |
| Durata del token di accesso                       | `auth.jwt_expiry`                                                    | `GOTRUE_JWT_EXP`                                                                                               | `3600`                                                                                     |
| Rotazione dei refresh token                       | `auth.enable_refresh_token_rotation`, `refresh_token_reuse_interval` | `GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED`, `GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL`               | `true`, `10`                                                                               |
| Niente accessi anonimi                            | `auth.enable_anonymous_sign_ins`                                     | `GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED`                                                                      | `false`                                                                                    |
| Indirizzi di ritorno                              | `auth.site_url`, `auth.additional_redirect_urls`                     | `GOTRUE_SITE_URL`, `GOTRUE_URI_ALLOW_LIST`                                                                     | solo `galluccioparrucchieri://**` e il dominio del sito: **mai** `exp://**` né `localhost` |
| Testi delle email in italiano                     | `auth.email.template.*`, `auth.email.notification.*`                 | `GOTRUE_MAILER_TEMPLATES_<TIPO>` (un **indirizzo** da cui scaricare il file) e `GOTRUE_MAILER_SUBJECTS_<TIPO>` | i file di `supabase/templates/`, serviti dal sito o dal proxy                              |
| Avvisi di password ed email cambiate              | `auth.email.notification.password_changed`, `email_changed`          | `GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED`, `GOTRUE_MAILER_NOTIFICATIONS_EMAIL_CHANGED_ENABLED`    | `true`                                                                                     |
| Invii di email all'ora (per tutto il servizio)    | `auth.rate_limit.email_sent` (in locale 2)                           | `GOTRUE_RATE_LIMIT_EMAIL_SENT`                                                                                 | da tarare sul fornitore SMTP (ST-06), indicativamente 100                                  |
| Verifiche del codice per IP ogni 5 minuti         | `auth.rate_limit.token_verifications`                                | `GOTRUE_RATE_LIMIT_VERIFY`                                                                                     | `30`                                                                                       |

`<TIPO>` è `CONFIRMATION`, `RECOVERY`, `EMAIL_CHANGE`, `REAUTHENTICATION` per i codici e `PASSWORD_CHANGED_NOTIFICATION`, `EMAIL_CHANGED_NOTIFICATION` per gli avvisi. Dopo l'installazione si prova a mano: registrazione, codice, recupero password, e si controlla che l'email arrivi in italiano e dica "10 minuti".

## Controlli obbligatori prima di aprire ai clienti

1. **Segreti nuovi.** Chiavi JWT, chiave segreta, password di Postgres e del pannello generate da zero, mai quelle d'esempio del compose. Stanno solo sulla VPS, con le convenzioni dei segreti già in uso lì.
2. **Solo l'API è pubblica**, in HTTPS dietro il reverse proxy. Database, Studio, Realtime interno, Analytics: solo da rete privata (Tailscale).
3. **Limiti sul reverse proxy** per `/auth/v1/verify`, `/auth/v1/otp`, `/auth/v1/recover`, `/auth/v1/token` e `/auth/v1/signup`: per IP e complessivi. Auth limita solo per IP, e il codice di 6 cifre si potrebbe indovinare con molti IP diversi (R-01).
4. **Secondo fattore per lo staff.** L'account del proprietario vede i dati di tutti i clienti: prima di andare online gli serve un secondo fattore (TOTP, `GOTRUE_MFA_TOTP_ENROLL_ENABLED` e `GOTRUE_MFA_TOTP_VERIFY_ENABLED`), da chiedere nel gestionale per i ruoli dello staff.
5. **Migrazioni senza seed.** In produzione si applicano solo le migrazioni; `supabase/seed.sql` contiene dati finti e non va mai eseguito.
6. **Pulizia dei registri.** Il registro degli accessi di Auth (`auth.audit_log_entries`) conserva IP ed email senza scadenza: va svuotato periodicamente (per esempio oltre 90 giorni) per la limitazione della conservazione del GDPR. Vale anche per i log di Kong, del proxy e di Analytics.
7. **Backup** del database cifrati e provati con un ripristino, con la stessa conservazione scritta nell'informativa privacy (ST-09).
8. **Controlli automatici sul database vero**: `supabase issues` (o i lint del pannello) senza avvisi, come in CI.

## Come si aggiorna questa pagina

Ogni PR che cambia una regola di Auth in `supabase/config.jsonc` aggiorna la riga corrispondente qui. Quando la produzione esiste, la tabella dice anche dove sta il file con le variabili sulla VPS.
