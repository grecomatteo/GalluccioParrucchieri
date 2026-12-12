# Piano della tappa 2: prenotazione

Come si costruisce la [specifica della tappa 2](../spec/tappa-2-prenotazione.md): quindici PR rivedibili (meno di ~500 righe scritte a mano ciascuna) in tre corsie, più la revisione critica e la chiusura. Le regole di lavoro sono quelle di [`../flusso-git.md`](../flusso-git.md) e di [`../../AGENTS.md`](../../AGENTS.md).

Stato: proposta del 10/12/2026, scritta mentre la tappa 1 è in corso, corretta dopo la revisione critica del piano (regola 10; report in `handoff/tappa-2/REVISIONE-piano.md` nella cartella del progetto). Migrazioni riservate alla tappa: blocco **0020–0029** (0020–0023 previste qui; il resto per le correzioni della revisione finale, su richiesta al coordinatore). La 0016 è del thread della VPS.

## Cosa può partire subito, in parallelo alla tappa 1

La tappa 1 lavora su design system, logo, navigazione, accesso, Home e profilo (`src/`, `assets/`, `app.config.ts`) e, nel thread della VPS, su `infra/`. La sua corsia del database (PR 7) è già unita. Due pezzi della tappa 2 non toccano quelle aree e possono partire ora:

| Pezzo                               | PR           | Perché non dà fastidio                                                                                   | Unica attenzione                                                                                                                               |
| ----------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Database della prenotazione         | 1, 2, 3a, 3b | Solo `supabase/`, `scripts/stress-*.js`, `src/lib/database.types.ts` e la pagina `docs/guida/backend.md` | Il thread della VPS usa la 0016: chi arriva secondo aggiorna il branch con `main` e riallinea `0006_permessi.test.sql` e la tabella dei numeri |
| Postino, senza la parte di `infra/` | 4a, 4b       | Cartella nuova `servizi/postino/` con i suoi test; parte dopo la 3b                                      | La parte del compose (4c) si fa d'accordo con il thread della VPS, dopo che ha chiuso le sue PR su `infra/`                                    |

Tutto il resto (schermate e librerie dell'app) aspetta i pezzi della tappa 1 da cui dipende, indicati in ogni scheda. Se la tappa 1 è ancora aperta quando una PR dell'app è pronta a partire, la PR parte lo stesso purché le sue dipendenze siano unite: le aree della tabella sotto non si sovrappongono a quelle della tappa 1, tranne dove è scritto.

## Mappa delle aree

Due PR possono andare in parallelo solo se non toccano la stessa area.

| Area                 | Cartelle e file                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database             | `supabase/`, `scripts/stress-db.js` e `scripts/stress-*.js`, `src/lib/database.types.ts`                                                                                                                   |
| Postino              | `servizi/postino/` (codice, test, `package.json` e lockfile propri, `Dockerfile`), job di CI del postino in `.github/workflows/ci.yml`; `servizi/` escluso da `tsconfig.json`, Jest ed ESLint della radice |
| Infra del postino    | `infra/compose.yml` (servizio `postino`), `infra/scripts/` (segreti, pulizia notturna), `docs/guida/produzione.md`                                                                                         |
| Dati di prenotazione | `src/lib/prenotazione/`, `src/lib/appuntamenti/`                                                                                                                                                           |
| Prenota              | `src/app/(cliente)/prenota/` (al posto di `prenota.tsx` della tappa 1), `src/components/prenotazione/`                                                                                                     |
| Appuntamenti         | `src/app/appuntamenti/`, `src/components/appuntamenti/`                                                                                                                                                    |
| Calendario           | `src/lib/calendario/`                                                                                                                                                                                      |
| Notifiche (app)      | `src/lib/notifiche/`, `src/app/notifiche.tsx` (la schermata che spiega)                                                                                                                                    |
| Profilo e Home       | `src/app/(cliente)/profilo/notifiche.tsx`, la card del prossimo appuntamento in `src/components/home/`                                                                                                     |
| Prova e rilascio     | `docs/guida/prova-tappa-2.md`, `eas.json` (credenziali push)                                                                                                                                               |

File condivisi, sempre in questo ordine (chi viene dopo aggiorna il branch con `main` prima di toccarli):

| File                                                  | PR che lo toccano, in ordine                                                                                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.config.ts`                                       | tappa 1 (1, 6, 15, 17) → 7 (plugin `expo-calendar`) e 10 (plugin `expo-notifications`, canali), nell'ordine in cui arrivano: chi è secondo aggiorna con `main` |
| `package.json`, `package-lock.json`                   | 7, 10 (e 4a solo nel suo `servizi/postino/package.json`); il lockfile si rigenera con `npx expo install`, mai a mano                                           |
| `src/lib/database.types.ts`                           | 1 → 2 → 3a → 3b (generato con `npm run db:tipi`)                                                                                                               |
| `supabase/tests/database/0006_permessi.test.sql`      | 0016 della VPS (se tocca i permessi) → 1 → 2 → 3a → 3b                                                                                                         |
| `tsconfig.json`, `jest.config.js`, `eslint.config.js` | 4a (esclude `servizi/`)                                                                                                                                        |
| `infra/scripts/pulizia-registro.sh`                   | PR della VPS → 4c (chiama `private.pulisci_notifiche()`)                                                                                                       |
| `src/lib/ritorno.ts` (`vaiDopoAccesso`)               | tappa 1 (8) → 10 (passa dalla schermata delle notifiche dopo il primo accesso)                                                                                 |
| `.github/workflows/ci.yml`                            | tappa 1 (2) → 4a (job del postino)                                                                                                                             |

## Corsie e ordine

```
Corsia A (database)    1 Orari liberi ─▶ 2 Spostare ─▶ 3a Dispositivi ─▶ 3b Coda        (subito)
Corsia B (postino)                                                      └▶ 4a Push ─▶ 4b Email ─▶ 4c Compose
                                                                           (4a dopo 3b; 4c dopo la VPS)
Corsia C (app)         5 Dati (dopo 1, 2 e PR 8 della tappa 1) ─▶ 6 Passi 1 e 2 ─▶ 7 Conferma e calendario
                       8 Elenco e disdetta (dopo 2, 5) ─▶ 9 Sposta e riprenota (dopo 7, 8)
                       10 Notifiche nell'app (dopo 3a e PR 10 della tappa 1) ─▶ 11 Profilo e Home (dopo 7, 9, PR 12 e 13 della tappa 1)
                                                        ▼
                       12 Revisione critica ─▶ correzioni ─▶ 13 Prova e chiusura
```

Thread consigliati, al più quattro attivi insieme contando quelli della tappa 1:

| Thread                   | PR              | Quando parte                                                                   |
| ------------------------ | --------------- | ------------------------------------------------------------------------------ |
| Database della tappa 2   | 1 → 2 → 3a → 3b | subito                                                                         |
| Postino                  | 4a → 4b → 4c    | dopo la 3b; la 4c dopo le PR della VPS                                         |
| Prenotazione nell'app    | 5 → 6 → 7       | dopo la PR 8 della tappa 1 (livello dati), la 1 e la 2                         |
| Appuntamenti e notifiche | 8 → 9 → 10 → 11 | dopo la 5; la 9 dopo la 7; la 10 dopo la 3a e la PR 10 della tappa 1 (accesso) |

Oggi i thread attivi della tappa 1 sono già più di quattro: parte subito solo il thread del database, che tocca solo `supabase/` e gli script di stress; gli altri partono man mano che la tappa 1 libera posti e unisce le loro dipendenze.

## Le PR

Per ognuna: titolo della PR (diventa il commit su `main`), area, dipendenze, cosa contiene, come si prova. Tutte aggiornano nella stessa PR la documentazione che toccano; le PR con UI allegano gli screenshot principali (regola 6) e, se cambiano qualcosa rispetto alle schermate approvate, un prima e dopo per Matteo (regola 5). Ogni PR del database lancia `db:test`, `db:controlli` e `db:stress` prima del push.

### 1 · `feat(backend): calcola gli orari liberi` (migrazione 0020)

- **Area:** database. **Dipende da:** niente. **Decisioni:** T2-05, T2-10.
- `private.orario_prenotabile(...)` con le regole di oggi più ora legale (orari locali inesistenti e doppi esclusi) e preavviso; `private.prepara_appuntamento` riscritto per usarla, con gli stessi codici d'errore più `troppo_presto` (i test di oggi devono passare senza cambi). Colonna `minuti_preavviso` nel grant per colonna.
- `public.orari_liberi(...)` e `public.primi_posti_liberi(...)` (`security definer`, `stable`, solo `authenticated`), con parametri controllati e `ignora` solo del chiamante.
- Test pgTAP: elenco della specifica ("Orari liberi" nei test), con un file nuovo `0011_orari_liberi.test.sql`; `0006_permessi.test.sql` aggiornato.
- Stress: scenario di **equivalenza** con il trigger (impostazioni casuali, settimane del cambio dell'ora, clienti senza appuntamenti per quel servizio), letture e prenotazioni in parallelo, prestazioni di "Chiunque" sotto i 150 ms con 20.000 appuntamenti e di `primi_posti_liberi` senza posti sotto i 300 ms. Se una funzione per ogni orario candidato non sta nei tempi, `orari_liberi` in SQL a insiemi, con l'equivalenza come garanzia. Nuovo file `scripts/stress-prenotazione.js`.
- `npm run db:tipi`.
- Documentazione: `docs/guida/backend.md` (funzioni, regola sull'ora legale, `troppo_presto`, numeri delle migrazioni con il blocco 0020–0029), `CONTEXT.md` (voce "Orario libero"), decisioni T2-05 e T2-10.
- Se supera il limite: la parte di stress passa a una PR `test(backend)` subito dopo, prima della 2.

### 2 · `feat(backend): sposta gli appuntamenti e li elenca per il cliente` (migrazione 0021)

- **Area:** database. **Dipende da:** 1. **Decisioni:** T2-04, T2-06.
- Colonne `motivo_annullamento` e `sostituisce_id` (fuori dal grant di `insert`); `annulla_appuntamento` scrive il motivo e blocca per primo il profilo; `elimina_account` scrive `account_eliminato`; `sposta_appuntamento(...)` atomica, con lo stesso ordine dei lock di `elimina_account`; `miei_appuntamenti()`; limite anti abuso con `max_modifiche_giornaliere` (disdetta mai bloccata, conto sulle righe esistenti sotto il lock per cliente).
- Test pgTAP (`0012_spostamento.test.sql`): casi della specifica; `esporta_miei_dati` include le colonne nuove dove sono dati della persona (motivo dell'annullamento).
- Stress: spostamenti in parallelo (stesso appuntamento da 20 sessioni, spostamento contro disdetta, verso un orario conteso, spostamenti e disdette durante l'eliminazione dell'account senza mai `40P01`, scambio di orari tra due clienti, prenotazioni parallele al confine del limite); invariante "mai due appuntamenti attivi collegati da `sostituisce_id`".
- Documentazione: `docs/guida/backend.md` (spostare, motivo, ordine dei lock, limite), `CONTEXT.md` (voce "Spostamento", distinta da disdetta e nuova prenotazione).

### 3a · `feat(backend): registra i dispositivi per le notifiche` (migrazione 0022)

- **Area:** database. **Dipende da:** 2. **Decisioni:** T2-07, T2-08.
- `dispositivi_notifiche` con RLS (il cliente vede e toglie i propri, nessun `insert` diretto); `registra_dispositivo(...)` `security definer` con il passaggio del token tra account e il tetto di 10 per account; preferenze dei promemoria su `profili` (grant per colonna); ore dei promemoria su `impostazioni_salone`; `esporta_miei_dati` versione 2 (dispositivi senza token, preferenze).
- Test pgTAP (`0013_dispositivi.test.sql`): ruoli, token di un altro account, undicesimo dispositivo, token malformato, cascata all'eliminazione, scarico versione 2.
- Documentazione: `docs/guida/backend.md` (dispositivi), `docs/guida/accesso.md` (scarico versione 2), decisioni con i dati per l'informativa.

### 3b · `feat(backend): aggiunge la coda delle notifiche` (migrazione 0023)

- **Area:** database. **Dipende da:** 3a. **Decisioni:** T2-02, T2-07, T2-08.
- `private.coda_notifiche` e trigger su `appuntamenti` con le regole della tabella "Quali cambiamenti producono quali messaggi" della specifica; promemoria calcolati dalla data locale; ricevute push; funzioni del postino (prendi un lotto, segna inviata con i ticket, segna fallita, prendi e chiudi le ricevute, togli un token, pulisci) e ruolo `postino` (`nologin` nella migrazione; login e password dallo script dei segreti, mai nella migrazione; mai concesso ad `authenticator`); `NOTIFY` a ogni riga nuova; `esporta_miei_dati` con i messaggi degli ultimi 30 giorni; `private.pulisci_notifiche()` (messaggi a 30 giorni, token a 180 giorni senza uso).
- Nuovo ADR `docs/adr/0005-notifiche-coda-e-postino.md` (perché la coda nel database e un servizio a parte invece di Edge Functions o `pg_net`: Supabase ridotto senza Edge Functions, ADR 0003; transazione unica con l'appuntamento; segreti fuori da Postgres). Il numero 0004 è tenuto dalla tappa 1 per le animazioni: se è ancora libero, si usa il primo libero.
- Test pgTAP (`0014_coda_notifiche.test.sql`): ogni riga della tabella dei messaggi, spostamento con un messaggio solo, ora passata, promemoria nella settimana del cambio dell'ora, nessuna riga per chi non ha account o per appuntamenti già iniziati, cascata, permessi del ruolo `postino`.
- Stress: invarianti della coda dopo operazioni casuali; due chiamate a "prendi un lotto" in parallelo non restituiscono mai la stessa riga; presa del lotto sotto i 50 ms con 100.000 righe.
- Documentazione: `docs/guida/backend.md` (sezione "Notifiche"), `CONTEXT.md` ("Promemoria", "Messaggio di servizio"), decisioni con i dati per l'informativa.

### 4a · `feat(postino): spedisce le notifiche push dalla coda`

- **Area:** postino. **Dipende da:** 3b. **Decisione:** T2-01 (Expo Push Service).
- Servizio Node in TypeScript in `servizi/postino/` con `package.json`, lockfile e immagine Docker propri, dipendenze minime e bloccate (`pg`, nessun SDK superfluo; chiamate HTTP dirette all'API di Expo con il token d'accesso obbligatorio). `servizi/` escluso da `tsconfig.json`, Jest ed ESLint della radice, con i suoi controlli lanciati da `npm run verify`. Collegamento diretto a Postgres (non da un pooler a transazioni), `LISTEN` e giro ogni 30 secondi, lotti con `skip locked`, tentativi 1/5/15 minuti su `429` e `5xx`, al massimo 100 messaggi per richiesta, ricevute dopo 15 minuti ed entro 24 ore, token non validi cancellati, promemoria in ritardo di oltre 30 minuti scartati, preferenze e appuntamento ricontrollati prima di spedire, chiusura pulita su `SIGTERM`, log senza email, token o testi.
- Testi delle notifiche in `servizi/postino/src/testi.ts`, riletti con la checklist anti "aspetto IA" (no-ai-slop, humanizer).
- Test: servizio push finto (conta le richieste), database locale vero per l'integrazione; casi: ricevuta `DeviceNotRegistered`, `429` o `5xx` con nuovo tentativo, appuntamento annullato tra la presa e l'invio, preferenza spenta dopo la creazione, due postini insieme, ora legale nei testi ("domani alle 17:30").
- Job di CI che lancia i test del postino con il database locale.
- Documentazione: nuova pagina `docs/guida/notifiche.md` (flusso completo: evento → coda → postino → telefono; come provarlo in locale), indice della guida.

### 4b · `feat(postino): spedisce le email di servizio`

- **Area:** postino. **Dipende da:** 4a.
- Client SMTP (Sweego), testi delle email in `testi.ts`, HTML minimo con il logo, allegato `.ics` nelle email di conferma e spostamento; regola di T2-11 (email solo a chi non ha un dispositivo attivo; gli avvisi del salone sempre); indirizzo letto da `auth.users` al momento dell'invio; errori salvati troncati e senza indirizzi.
- Test: SMTP finto, email rifiutata, cliente senza dispositivi e con dispositivi, `.ics` valido.
- Documentazione: `docs/guida/notifiche.md` (parte email).

### 4c · `chore(produzione): aggiunge il postino al compose`

- **Area:** infra del postino. **Dipende da:** 4b e dalle PR aperte del thread della VPS su `infra/`.
- Servizio `postino` in `infra/compose.yml` (immagine costruita dal `Dockerfile` con immagine di base bloccata, utente non root, file system in sola lettura, limiti di memoria dentro lo slice, nessuna porta, solo rete interna verso `db` e uscita verso il servizio push e Sweego); segreti in `/etc/galluccio/secrets/` (password del ruolo `postino`, SMTP, token d'accesso di Expo); controllo di salute; `infra/scripts/pulizia-registro.sh` chiama anche `private.pulisci_notifiche()`.
- Documentazione: `docs/guida/produzione.md` (installazione, segreti, cosa guardare se le notifiche non arrivano).

### 5 · `feat(prenotazione): legge gli orari liberi e gli appuntamenti del cliente`

- **Area:** dati di prenotazione. **Dipende da:** 1, 2 (per `miei_appuntamenti`), PR 8 della tappa 1 (TanStack Query).
- `src/lib/prenotazione/`: servizi attivi (con il servizio già prenotato segnato), barbieri per servizio, `orari_liberi` a blocchi di 14 giorni con raggruppamento per giorno e in mattina/pomeriggio nel fuso del salone, `primi_posti_liberi`, "Chiunque" con il primo barbiere libero e il tentativo sul successivo solo per `23P01` del vincolo del barbiere, prenota, `errori.ts` (hint e nome del vincolo → testo). `src/lib/appuntamenti/`: `miei_appuntamenti`, annulla, sposta, invalidazione delle cache (Home compresa).
- Test con client finto: fuso del telefono diverso dal salone (`TZ`), giorno del cambio dell'ora, mezzanotte, nessun orario, rete assente, `23P01` dei due vincoli, ogni hint (anche `troppo_presto`), hint sconosciuto.
- Documentazione: nuova pagina `docs/guida/prenotazione.md` (dati e regole lato app).

### 6 · `feat(prenotazione): aggiunge i passi del servizio e dell'orario`

- **Area:** Prenota. **Dipende da:** 5, PR 5 della tappa 1 (componenti).
- Passo 1 e passo 2 (barbiere, "Chiunque", primo posto libero, giorni, orari, barra di riepilogo), con skeleton, stato vuoto, "Questo orario è appena stato preso", aggiornamento ogni 60 secondi e al ritorno in primo piano, parametri della rotta controllati. Toglie la schermata provvisoria di Prenota della tappa 1.
- Componenti nuovi solo se il design system non li ha (striscia dei giorni, pulsante dell'orario, indicatore dei passi): in `src/components/prenotazione/` se servono solo qui, altrimenti nel design system con la sua guida.
- Test RNTL: scelta, servizio già prenotato, "Chiunque", orario perso, "hai già un appuntamento a quell'ora", parametri sbagliati, screen reader sugli orari, testo al 200%. Controllo sulla build Android con il telefono in un altro fuso (date e ore del salone).
- Screenshot dei due passi accanto alle schermate 10–12.

### 7 · `feat(prenotazione): conferma la prenotazione e la aggiunge al calendario`

- **Area:** Prenota, calendario, `app.config.ts`. **Dipende da:** 6. **Decisione:** T2-09.
- Passo 3 (conferma oro, schermata 13), avviso "dentro il limite", "Indicazioni", "Fine" con la Home aggiornata.
- `npx expo install expo-calendar`; plugin con `writeOnlyAccess` e testo italiano; `src/lib/calendario/` con il modulo di sistema su telefono (nel piano era `addEventWithForm` dell'API nuova a classi; la revisione della PR 7 l'ha sostituita con `createEventInCalendarAsync` di `expo-calendar/legacy`, che non chiede permessi: T2-09) e `.ics` sul sito (generato e liberato come lo scarico dei dati); nessun permesso del calendario su Android (il modulo di sistema non lo chiede).
- Test: evento corretto (fuso, durata, indirizzo, niente nome del cliente), `.ics` valido (testo fisso confrontato), permesso negato.
- Screenshot della conferma; video breve dell'aggiunta al calendario su Android.

### 8 · `feat(appuntamenti): mostra gli appuntamenti del cliente e permette di disdirli`

- **Area:** appuntamenti. **Dipende da:** 2, 5.
- Elenco con Prossimi e Passati, dettaglio, disdetta nel pannello dal basso, contatti oltre il limite, stato vuoto, skeleton. Collegamento "I tuoi appuntamenti" nel profilo solo come voce (una riga, d'accordo con il thread del profilo se è ancora aperto).
- Test RNTL: prima e dopo il limite, appuntamento con barbiere disattivato, disdetta rifiutata dal server, senza rete.
- Screenshot accanto alle schermate 14–16.

### 9 · `feat(appuntamenti): sposta e riprenota un appuntamento`

- **Area:** appuntamenti, Prenota. **Dipende da:** 7 (tocca `prenota/` come la 7), 8. **Decisione:** T2-04.
- "Sposta" dal dettaglio al passo 2 con la riga "Stai spostando"; conferma con `sposta_appuntamento`; "Riprenota" dai passati, con i ripieghi se barbiere o servizio non ci sono più.
- Test: spostamento riuscito, orario perso a metà (il vecchio resta), oltre il limite, cambio di barbiere, prezzo cambiato (la conferma lo dice), riprenota con barbiere disattivato o con il servizio già prenotato.

### 10 · `feat(notifiche): spiega le notifiche, chiede il permesso e registra il telefono`

- **Area:** notifiche (app), `app.config.ts`, `src/lib/ritorno.ts`. **Dipende da:** 3a, PR 8 e 10 della tappa 1. **Decisioni:** T2-01, T2-03, T2-11.
- `npx expo install expo-notifications expo-device`; plugin e canali Android; `projectId` di EAS dalla configurazione (T1-02). Schermata che spiega (una volta per installazione), richiesta del sistema solo da "Attiva", registrazione del token all'avvio con `registra_dispositivo`, rimozione all'avvio se il permesso è spento, rimozione all'uscita prima di chiudere la sessione (senza rete: token da togliere salvato e ritentato), tocco sulla notifica con tipi da un elenco chiuso, notifica in primo piano non mostrata se l'app ha appena detto l'esito. Sul sito nessuna di queste parti (moduli `.web.ts` vuoti).
- Test: primo accesso con e senza permesso, "Non ora", uscita (token tolto anche senza rete: ritenta al prossimo avvio con la sessione nuova o lo lascia scadere lato server), tipo sconosciuto nella notifica, `appuntamento_id` non del cliente.
- Prova vera su Android con la build di sviluppo: notifica di conferma ricevuta e toccata (video allegato); con Expo, "Enhanced Security for Push Notifications" acceso prima della prova.
- Documentazione: `docs/guida/notifiche.md` (parte app), `docs/guida/accesso.md` (passaggio dopo il primo accesso).

### 11 · `feat(profilo): sceglie i promemoria e completa la card in home`

- **Area:** profilo e Home. **Dipende da:** 7, 9, 10, PR 12 e 13 della tappa 1.
- Schermata "Notifiche" del profilo (schermata 18): due interruttori dei promemoria, "Avvisi sul tuo appuntamento: Sempre" con l'email, stato del permesso di sistema con il collegamento alle impostazioni, nota per il sito. "Auguri e sconti" resta quello della tappa 1 (spostato qui se la schermata lo prevede, senza cambiarne il comportamento).
- Card del prossimo appuntamento in Home con "Aggiungi al calendario" e "Sposta" (prima/dopo rispetto alla tappa 1).
- Test: interruttori salvati nel database, permesso negato, sito.
- Screenshot del profilo notifiche e della card.

### 12 · Revisione critica della tappa (regola 10)

- Thread separato su `claude-opus-5-5`, effort alto, prima della prova di Matteo. Attenzione particolare a: equivalenza tra orari liberi e trigger, `security definer` delle funzioni nuove, atomicità dello spostamento, coda e postino (doppi invii, messaggi persi, segreti, log), contenuto delle notifiche sullo schermo bloccato, GDPR (dati nuovi, conservazione, responsabili, scarico versione 2) e regole degli store sui permessi. Skill: `pr-review-toolkit:review-pr`, `superpowers:requesting-code-review`, trailofbits (insecure-defaults, differential-review, supply-chain-risk-auditor su `expo-notifications`, `expo-calendar` e le dipendenze del postino, static-analysis), `design:accessibility-review`, unslop-anything, no-ai-slop sui testi.
- Report in `/mnt/project-files/handoff/tappa-2/REVISIONE-finale.md`; correzioni con PR normali (migrazioni 0024 e seguenti).

### 13 · `chore(prova): prepara la prova della tappa 2 e la chiude`

- **Area:** prova e rilascio. **Dipende da:** 12 e correzioni; da fuori, vedi sotto.
- Credenziali push in EAS (FCM per Android; APNs quando c'è l'account Apple), token d'accesso di Expo obbligatorio per le notifiche, build di prova Android e sito di prova aggiornati, postino acceso sul backend di prova.
- Guida di prova passo-passo in `docs/guida/prova-tappa-2.md`: due telefoni sullo stesso orario, spostare con l'orario conteso, promemoria con un appuntamento fra un'ora e cinque minuti (ore dei promemoria accorciate solo sul backend di prova), uscita e niente più notifiche, email con le notifiche negate.
- Screenshot delle schermate principali in `docs/guida/immagini/tappa-2/` e allegati a Matteo. README aggiornato; decisioni della tappa chiuse o passate alla tappa 3; handoff in `/mnt/project-files/handoff/tappa-2/`.

## Cosa serve da fuori

| Serve                                                                 | Per                                        | Chi                                                              |
| --------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------- |
| "Enhanced Security for Push Notifications" e token d'accesso Expo     | postino (4a), prova (13)                   | nel progetto Expo (T1-02); creazione guidata                     |
| Account Expo e progetto EAS (T1-02)                                   | token push con `projectId`, build di prova | Matteo, se non esiste già                                        |
| Progetto Firebase per le notifiche Android (FCM)                      | push su Android, anche con Expo            | account Google del salone o di Matteo (ST-07); creazione guidata |
| Account Apple (ST-07) e chiave APNs                                   | push su iPhone, TestFlight                 | non blocca la tappa: iPhone si prova sul simulatore senza push   |
| Dominio `.it` (VPS-04) e credenziali Sweego (VPS-02)                  | email di servizio                          | già decisi; servono attivi per la prova                          |
| Mittente registrato presso Apple (email nascoste di Accedi con Apple) | email ai clienti entrati con Apple         | con l'account Apple (ST-07), come per Auth (VPS-02)              |
| Backend di prova online (BE-01)                                       | prova di Matteo                            | come nella tappa 1                                               |
| Conferma di Luigi su preavviso (T2-05) e ore dei promemoria (T2-07)   | valori di partenza                         | Luigi, quando può; nel frattempo valgono le proposte             |

## Rischi

| Rischio                                                                                              | Cosa si fa                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orari liberi e trigger che divergono (un orario mostrato e poi rifiutato)                            | Una sola funzione privata per le regole; scenario di equivalenza nello stress                                                                                                                                                                              |
| Ora legale: orari inesistenti o doppi, promemoria all'ora sbagliata                                  | Regola unica nel database, test sulle due domeniche del cambio, testi del postino provati con `TZ` diversi                                                                                                                                                 |
| Doppio invio o messaggi persi                                                                        | Coda nella stessa transazione dell'appuntamento, `skip locked`, test con due postini, ricontrollo prima di spedire                                                                                                                                         |
| Notifiche che non arrivano su Android (FCM non configurato)                                          | Prova vera nella PR 10 con una build di sviluppo; guida per la configurazione in `docs/guida/notifiche.md`                                                                                                                                                 |
| Quota email di Sweego (100 al giorno nel piano gratuito)                                             | Promemoria solo push; email solo a chi non riceve notifiche (T2-11); limite anti abuso (T2-06); query del conteggio delle email nella guida di produzione (la quota è condivisa con Auth); l'avviso automatico a 80 passa alla tappa 3 con il monitoraggio |
| Stallo tra spostamento o disdetta ed eliminazione dell'account (`40P01`)                             | Ordine dei lock unico (prima il profilo), scenario nello stress che non deve mai vedere `40P01`                                                                                                                                                            |
| Token push rubato usato per mandare notifiche false                                                  | Con Expo, token d'accesso obbligatorio; token mai nei log né nello scarico                                                                                                                                                                                 |
| Il postino fermo senza che nessuno se ne accorga                                                     | Controllo di salute nel compose, guardiano che esce dopo 5 minuti senza giri (Docker lo riavvia), query della riga più vecchia in attesa nella guida di produzione; allarme automatico nella tappa 3                                                       |
| `expo-calendar` 58 diverso dalla versione nota (nel piano `addEventWithForm`, poi sostituita: T2-09) | Documentazione versionata letta nella PR 7; verifica su Android e simulatore iOS                                                                                                                                                                           |
| PR del database o del postino oltre le ~500 righe                                                    | Già divise (3a/3b, 4a/4b); per la 1, lo stress in una PR `test(backend)` a parte                                                                                                                                                                           |
| Conflitti con la tappa 1 su `app.config.ts`, lockfile, `ritorno.ts`                                  | Sequenze nella tabella dei file condivisi; lockfile rigenerato, mai a mano                                                                                                                                                                                 |

## Da ricordare per la tappa 3

- Notifiche ai barbieri (nuova prenotazione, disdetta): la coda le sa già fare per tipo e destinatario; serve solo il tipo nuovo e la preferenza del barbiere.
- Annullamento dal salone e chiusure: `motivo_annullamento` ha già `salone`; la tappa 3 aggiunge `chiusura` e l'avviso con "Riprenota".
- Spostamento dal gestionale: passa da un update del proprietario, e i trigger della coda mandano già il messaggio di spostamento; va provato nella tappa 3.
