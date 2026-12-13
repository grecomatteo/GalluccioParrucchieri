# Piano della tappa 3: agenda del salone

Come si costruisce la [specifica della tappa 3](../spec/tappa-3-agenda.md): ventidue PR rivedibili (meno di ~500 righe scritte a mano ciascuna) in tre corsie, due revisioni critiche a metà strada, la revisione critica finale e la chiusura. Le regole di lavoro sono quelle di [`../flusso-git.md`](../flusso-git.md) e di [`../../AGENTS.md`](../../AGENTS.md).

Stato: proposta del 13/12/2026, scritta con effort alto (regola 18) e da far rivedere a un thread separato prima di iniziare lo sviluppo (regola 10). Migrazioni riservate alla tappa: blocco **0030–0044** (0030–0036 previste qui; il resto per le correzioni delle revisioni, su richiesta al coordinatore). Le correzioni della 0.2 che arrivano dalle prove di Matteo usano numeri dal 0045, assegnati dal coordinatore, e possono arrivare in qualunque momento: chi tocca gli stessi file aggiorna il branch con `main` come per ogni altra PR.

## Cosa può partire subito

La 0.2 è chiusa e Matteo la prova nei prossimi giorni. Le sue correzioni toccano soprattutto le schermate del cliente (`src/app/(cliente)/`, `src/app/appuntamenti/`, `src/components/prenotazione/`), che questa tappa non tocca. Partono subito, senza aspettare nessuno:

| Pezzo                | PR  | Perché può partire                                                                                            |
| -------------------- | --- | ------------------------------------------------------------------------------------------------------------- |
| Database dell'agenda | 1   | Solo `supabase/`, `scripts/stress-*.js`, `src/lib/database.types.ts`, `docs/guida/backend.md`                 |
| Allarmi della VPS    | 9   | Solo `infra/` e `docs/guida/produzione.md`; serve prima la risposta del thread della VPS sul canale di avvisi |

Tutto il resto aspetta le PR indicate in ogni scheda.

## Mappa delle aree

Due PR possono andare in parallelo solo se non toccano la stessa area.

| Area                | Cartelle e file                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Database            | `supabase/`, `scripts/stress-db.js` e `scripts/stress-*.js`, `src/lib/database.types.ts`                                                        |
| Postino             | `servizi/postino/` (testi, email, `.ics`, test)                                                                                                 |
| Infra               | `infra/` (compose, script, timer), `docs/guida/produzione.md`                                                                                   |
| Navigazione staff   | `src/app/(gestionale)/_layout.tsx`, `src/app/_layout.tsx`, `src/lib/navigazione/` (menu del gestionale, deviazioni per ruolo), `src/lib/ruolo/` |
| Dati del gestionale | `src/lib/gestionale/` (agenda, appuntamenti del salone, clienti, chiusure, serie, orari, impostazioni, accessi, errori)                         |
| Agenda              | `src/app/(gestionale)/agenda/`, `src/components/agenda/`                                                                                        |
| Salone              | `src/app/(gestionale)/salone/`, `src/components/salone/`                                                                                        |
| Notifiche (app)     | `src/lib/notifiche/` (tipi dello staff, canale `salone`)                                                                                        |
| Design system       | `src/components/<componente>/` nuovi o cambiati, `design/tokens.json`, `src/theme/`, `DESIGN.md`, `docs/guida/design-system.md`                 |
| Prova e rilascio    | `docs/guida/prova-tappa-3.md`, `CHANGELOG.md`, `README.md`, versione in `package.json` e `app.config.ts`                                        |

File condivisi, sempre in questo ordine (chi viene dopo aggiorna il branch con `main` prima di toccarli):

| File                                                 | PR che lo toccano, in ordine                                                                                                        |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/database.types.ts`                          | 1 → 2 → 3 → 4 → 5 → 6, con la 7 dove capita (generato con `npm run db:tipi`, mai a mano: chi arriva dopo lo rigenera)               |
| `supabase/tests/database/0006_permessi.test.sql`     | come sopra; chi arriva dopo riallinea l'elenco                                                                                      |
| `scripts/stress-db.js` (indice degli scenari)        | come sopra                                                                                                                          |
| `servizi/postino/src/testi.ts`                       | 2 → 4 → 5 → 6 → 8 (ogni PR del database che aggiunge un tipo di messaggio aggiunge anche il suo testo: vedi sotto)                  |
| `scripts/schermate.js`                               | 10 → 12 → 13 → 14 → 15 → 16 → 17 → 18 → 19 → 20a → 20b → 21, nell'ordine di arrivo: chi è secondo aggiorna con `main`               |
| `app.config.ts`, `package.json`, `package-lock.json` | 20b (`expo-image-picker`, `expo-image-manipulator`, testi dei permessi); il lockfile si rigenera con `npx expo install`, mai a mano |
| `src/app/_layout.tsx`                                | 10 (deviazione per ruolo); poi nessuno                                                                                              |
| `src/lib/notifiche/tipi.ts`                          | 15                                                                                                                                  |
| `DESIGN.md`, `design/tokens.json`                    | 10 (barra laterale) → 12 (blocco dell'agenda, `agenda.quarto`) → 16 (campo con suggerimenti, se cambia)                             |
| `CONTEXT.md`                                         | 2 (registro delle modifiche) → 3 (scheda senza app) → 6 (serie); "Staff" è già entrato con il piano                                 |
| `docs/guida/gestionale.md` (pagina nuova)            | la crea la 10; ogni PR dell'app aggiunge la sua sezione                                                                             |
| `docs/guida/privacy-e-store.md`                      | 1 → 2 → 3 → 6 → 7 → 20b                                                                                                             |

**Tipo di messaggio e testo insieme.** Una PR del database che aggiunge un tipo alla coda (`modificata_dal_salone`, `staff_*`, `annullata_per_chiusura`, `serie_*`) aggiunge nella stessa PR il testo nel postino e il suo test: così su `main` non esiste mai un tipo che il postino non sa scrivere. È l'unica eccezione alla mappa delle aree, e tocca solo `servizi/postino/src/testi.ts` e i suoi test.

## Corsie e ordine

```
Corsia A (database)   1 Staff e agenda ─▶ 2 Operazioni del salone ─▶ 3 Clienti senza app ─▶ 4 Tempo reale e avvisi ai barbieri ─▶ 5 Chiusure ─▶ 6 Fissi
                      └▶ 7 Orari, regole e accessi (dopo 1, in un secondo thread)
                                       ▼ dopo la 3: revisione critica intermedia del database (R1)
Corsia B (postino e infra)  9 Allarmi della VPS (subito, con il canale della VPS) · 8 .ics di annullamento (dopo 5)
Corsia C (app)        10 Gestionale per ruolo (dopo 1) ─▶ 11 Dati dell'agenda (dopo 2) ─▶ 12 Giorno ─▶ 13 Settimana ed elenco
                      14 Dettaglio e azioni (dopo 12) ─▶ 16 Nuovo appuntamento e sposta (dopo 3, 14) ─▶ 17 Fissi (dopo 6)
                      15 Tempo reale e notifiche dello staff (dopo 4, 12)
                                       ▼ dopo la 16: revisione critica delle schermate dell'agenda (R2)
                      20a Servizi (dopo 10) · 20b Barbieri e foto (dopo 7, 10) · 21 Contatti, regole, accessi (dopo 7, 10)
                      19 Orari e fuori orario (dopo 7, 10) · 18 Chiusure e festività (dopo 5, 10)
                                                        ▼
                      22 Revisione critica finale ─▶ correzioni ─▶ 23 Prova e chiusura (0.3.0)
```

Thread consigliati, al più cinque attivi insieme più quelli delle correzioni della 0.2:

| Thread                      | PR                       | Quando parte                                                         |
| --------------------------- | ------------------------ | -------------------------------------------------------------------- |
| Database dell'agenda        | 1 → 2 → 3 → 4 → 5 → 6    | subito                                                               |
| Database del salone e infra | 9 → 7 → 8                | subito (la 9 appena la VPS risponde; la 7 dopo la 1; la 8 dopo la 5) |
| Gestionale e agenda         | 10 → 11 → 12 → 13 → 15   | dopo la 1 (la 11 dopo la 2, la 15 dopo la 4)                         |
| Appuntamenti dal gestionale | 14 → 16 → 17             | dopo la 12 (la 16 dopo la 3, la 17 dopo la 6)                        |
| Salone                      | 20a → 20b → 21 → 19 → 18 | dopo la 10 (20b, 21 e 19 dopo la 7, 18 dopo la 5)                    |

I due thread del database lavorano su tabelle diverse ma sugli stessi file condivisi (tipi generati, fotografia dei permessi, indice dello stress): le PR si uniscono una alla volta, e chi arriva dopo rigenera i tipi e riallinea la fotografia. La 7 non usa niente delle 2–6.

## Le PR

Per ognuna: titolo della PR (diventa il commit su `main`), area, dipendenze, cosa contiene, come si prova. Tutte aggiornano nella stessa PR la documentazione che toccano; le PR con UI allegano gli screenshot principali (regola 6), aggiungono le schermate nuove a `npm run schermate` su tutti i dispositivi (regola 17) e, se cambiano qualcosa rispetto alle schermate approvate, mostrano a Matteo un prima e dopo con il motivo (regola 5). Ogni PR del database lancia `db:test`, `db:controlli` e `db:stress` prima del push; ogni PR misura i tempi indicati nella specifica (regola 16) e li scrive nella descrizione.

### 1 · `feat(backend): apre l'agenda allo staff` (migrazione 0030)

- **Area:** database. **Dipende da:** niente. **Decisioni:** F1-07, T3-05.
- `mio_ruolo()`, `private.e_staff()`, `select` su `appuntamenti` per i barbieri attivi, policy dei barbieri su `profili` tolta, `agenda_salone(dal, giorni, barbieri)` in un `jsonb` solo, `appuntamento_salone(id)` (lo storico arriva con la 2: qui la chiave c'è vuota), `appuntamenti_fuori_orario` allineata (il barbiere vede tutti, senza dati del cliente), `esporta_miei_dati` versione 3 (ruolo e scheda dello staff).
- Script di sviluppo `npm run db:staff -- <email> <ruolo> [barbiere]` per dare un ruolo a un account del database locale (la prova e la produzione usano l'SQL della guida o, dalla 21, "Chi può entrare").
- Test pgTAP `0020_staff_agenda.test.sql`: ruoli (anche barbiere disattivato e senza scheda), nessun dato oltre il nome breve in `agenda_salone`, giorno del cambio dell'ora, 7 giorni più uno; `0006_permessi.test.sql` aggiornato.
- Stress: `agenda_salone` di un giorno sotto 30 ms e di una settimana sotto 60 ms con 21.000 appuntamenti.
- Documentazione: `docs/guida/backend.md` (ruoli: la tabella "Chi è chi" e i permessi del barbiere cambiano; funzioni dell'agenda; numeri delle migrazioni con il blocco 0030–0044), decisioni T3-05, `docs/guida/privacy-e-store.md` (cosa vede il barbiere).

### 2 · `feat(backend): fa gestire gli appuntamenti allo staff` (migrazione 0031)

- **Area:** database (più i testi del postino per il tipo nuovo). **Dipende da:** 1. **Decisioni:** T3-04, T3-08, T3-09.
- Registro `private.storico_appuntamenti` scritto da trigger, `orari_liberi_salone`, `salone_nuovo_appuntamento` (con un cliente dell'app o con nome scritto nelle colonne di oggi: la scheda senza app arriva con la 3), `salone_modifica_appuntamento` con la versione, `salone_annulla_appuntamento`, `salone_segna_mancato`; il trigger tratta da salone lo staff; ordine dei lock come la guida; tipo `modificata_dal_salone` con il testo del postino; lo storico in `appuntamento_salone`.
- Test pgTAP `0021_operazioni_salone.test.sql`: elenco della specifica ("operazioni del salone").
- Stress: staff contro clienti sugli stessi orari (mai sovrapposti, mai `40P01`), due barbieri sullo stesso appuntamento (una sola modifica passa), eliminazione dell'account durante le operazioni dello staff; invariante della coda "un messaggio per operazione".
- Documentazione: `docs/guida/backend.md` (operazioni del salone, registro, ordine dei lock: la frase "le modifiche del proprietario dal gestionale (tappa 3) dovranno passare da una funzione" diventa vera), `docs/guida/notifiche.md` (tipo nuovo), `CONTEXT.md` ("Registro delle modifiche"), decisioni T3-04, T3-08, T3-09, `privacy-e-store.md` (registro, 24 mesi).
- Se supera il limite: lo stress passa a una PR `test(backend)` subito dopo, prima della 3.

### 3 · `feat(backend): ricorda i clienti senza app e li cerca` (migrazione 0032)

- **Area:** database. **Dipende da:** 2. **Decisioni:** T3-06, T2-12, F1-16.
- `clienti_senza_app`, `appuntamenti.cliente_senza_app_id`, spostamento dei nomi scritti finora e vincolo sulle colonne vecchie, `salone_nuovo_appuntamento` con i tre modi (cliente dell'app, scheda esistente, nuova scheda) e `telefono_esistente`, `cerca_clienti` con `pg_trgm` e `unaccent`, `private.pulisci_clienti_senza_app()`, `elimina_cliente_senza_app` per il proprietario; la pulizia notturna (`infra/scripts/pulizia-registro.sh`) chiama la funzione nuova (unica riga fuori dall'area del database, d'accordo con il thread dell'infra).
- Test pgTAP `0022_clienti_senza_app.test.sql`: elenco della specifica ("clienti senza app").
- Stress: `cerca_clienti` sotto 20 ms con 5.000 clienti dell'app e 3.000 senza app; due barbieri che creano la stessa persona con lo stesso telefono insieme (una sola scheda: indice unico parziale sul telefono normalizzato).
- Documentazione: `docs/guida/backend.md`, `CONTEXT.md` ("Cliente senza app": ora ha una scheda), decisioni T3-06 e T2-12 (fatta), `privacy-e-store.md` (schede, 24 mesi, informativa al banco).

**Dopo la 3: revisione critica intermedia del database (R1).** Thread separato su `claude-opus-5-5` con effort alto (regola 10): permessi allargati ai barbieri, funzioni `security definer` nuove, ordine dei lock, registro, dati dei clienti senza app e loro conservazione. Report in `/mnt/project-files/handoff/tappa-3/REVISIONE-database.md`; correzioni con PR normali prima della 4.

### 4 · `feat(backend): aggiorna l'agenda in tempo reale e avvisa i barbieri` (migrazione 0033)

- **Area:** database (più i testi del postino). **Dipende da:** 3. **Decisioni:** T3-03, T3-11.
- **Prima di tutto, una prova:** canale privato con `realtime.send` e policy su `realtime.messages` sulla CLI locale e sull'immagine di Realtime del compose (2.177.1). Se non va, la PR fa solo la parte delle notifiche ai barbieri, T3-03 passa al ripiego (rilettura ogni 30 secondi) e la 15 lo segue.
- Trigger del segnale senza dati personali, policy su `realtime.messages` (riceve solo lo staff, nessuno manda), tipi `staff_nuova`, `staff_spostata`, `staff_disdetta` solo per le azioni del cliente, preferenze `avvisi_staff_prenotazioni` e `avvisi_staff_modifiche` sul profilo (grant per colonna, scarico dei dati), testi del postino (solo push).
- Test pgTAP `0023_tempo_reale_staff.test.sql`: segnale senza dati personali, cliente che prova a iscriversi o a mandare (rifiutato), notifiche solo per le azioni del cliente, barbiere senza account, preferenza spenta.
- Stress: 500 prenotazioni in un minuto non rallentano oltre 1 ms per appuntamento (misura con e senza trigger del segnale).
- Documentazione: `docs/guida/backend.md` (tempo reale), `docs/guida/notifiche.md` (avvisi ai barbieri), decisioni T3-03 e T3-11.

### 5 · `feat(backend): chiude i giorni e avvisa i clienti` (migrazione 0034)

- **Area:** database (più i testi del postino). **Dipende da:** 4. **Decisioni:** T3-02, F1-13, OR-03.
- Motivo `chiusura`, `appuntamenti.chiusura_id`, `anteprima_chiusura`, `chiudi_e_annulla` con il lock dei barbieri, `riepilogo_chiusura`, `riapri_chiusura`, tipo `annullata_per_chiusura` con il testo (mai il motivo), `festivita_nazionali` con le feste fisse (4 ottobre compreso) e `festivita_proposte(anno)`, patrono in `impostazioni_salone`, pulizia di chiusure e periodi finiti da 12 mesi.
- Test pgTAP `0024_chiusure.test.sql`: elenco della specifica ("chiusure").
- Stress: chiusura contro 30 clienti che prenotano negli stessi giorni (invariante: nessun `prenotato` dentro una chiusura senza il suo avviso), `chiudi_e_annulla` con 200 appuntamenti sotto 500 ms.
- Documentazione: `docs/guida/backend.md` (chiusure), `docs/guida/notifiche.md`, decisioni T3-02 e F1-13 (fatta), OR-03 (fatta per la parte del database: la voce è del thread degli orari, aggiornata con il suo accordo o dal coordinatore).

### 6 · `feat(backend): crea gli appuntamenti fissi` (migrazione 0035)

- **Area:** database (più i testi del postino). **Dipende da:** 5. **Decisione:** T3-07.
- `serie_appuntamenti`, `appuntamenti.serie_id`, `anteprima_serie` con le regole del trigger, `crea_serie`, `cambia_serie`, `ferma_serie`, messaggio unico con `galluccio.blocco` (il trigger della coda salta i messaggi singoli solo quando la variabile è impostata nella stessa transazione), tipi `serie_creata` e `serie_cambiata` con i testi, `esporta_miei_dati` versione 4.
- Test pgTAP `0025_appuntamenti_fissi.test.sql`: elenco della specifica ("serie"), più una sessione che imposta `galluccio.blocco` a mano dall'API (non deve poter togliere i messaggi: la variabile vale solo dentro le funzioni, controllato).
- Stress: serie di 52 date contro i clienti che prenotano gli stessi giorni, `anteprima_serie` sotto 150 ms.
- Documentazione: `docs/guida/backend.md` (serie), `CONTEXT.md` ("Appuntamento fisso" con "serie"), decisione T3-07, `privacy-e-store.md`.

### 7 · `feat(backend): salva orari, regole e accessi dal gestionale` (migrazione 0036)

- **Area:** database. **Dipende da:** 1. **Decisioni:** OR-02, T3-12, T3-13.
- `salva_orario` atomico con `lascia_fuori`, `salva_periodo` e la copia per l'anno dopo, `fuori_orario_ok` e "Tieni", `disattiva_barbiere` con `appuntamenti_futuri`, orario del salone copiato al barbiere nuovo, `staff()`, `aggiungi_staff`, `togli_staff` con `ultimo_proprietario`, `private.storico_staff`.
- Il numero della migrazione resta 0036 anche se arriva prima della 2–6: l'ordine dei file lo dà il timestamp, e la 0036 non dipende da loro (la guida lo spiega già per le migrazioni dei thread paralleli).
- Test pgTAP `0026_orari_accessi.test.sql`: elenco della specifica ("orari e accessi").
- Stress: 20 salvataggi della settimana tipo mentre 30 clienti prenotano (nessuno stato intermedio visto da `orari_liberi`), `salva_orario` sotto 100 ms; aggiunta e rimozione dello staff in parallelo con l'ultimo proprietario (mai zero proprietari).
- Documentazione: `docs/guida/backend.md` (orari dal gestionale, accessi: la sezione "Chi è chi" dice come dare il primo ruolo e poi usare l'app), decisioni OR-02 (fatta per il database), T3-12, T3-13, `privacy-e-store.md` (registro degli accessi dello staff).

### 8 · `feat(postino): toglie dal calendario gli appuntamenti annullati`

- **Area:** postino. **Dipende da:** 5.
- `.ics` con `METHOD:CANCEL`, `STATUS:CANCELLED` e lo stesso `UID` della conferma (controllare che la conferma usi l'id dell'appuntamento) nelle email di disdetta, annullamento del salone e chiusura; `SEQUENCE` più alta.
- Test: `.ics` valido confrontato con un testo fisso, `UID` uguale a quello della conferma, prova a mano su Google Calendar e Calendario Apple (l'evento sparisce) con screenshot.
- Documentazione: `docs/guida/notifiche.md` (la riga "Tappa 3: …METHOD:CANCEL" diventa fatta).

### 9 · `chore(produzione): manda gli allarmi della VPS e blocca l'immagine del postino`

- **Area:** infra. **Dipende da:** la risposta del thread della VPS sul canale di avvisi che usa già (T3-14). **Decisione:** T3-14.
- Script `infra/scripts/controlli.sh` con timer di systemd ogni 5 minuti: postino fermo, eventi di errore del postino, email del giorno oltre 80, spazio su disco sotto il 15%; un avviso per problema, ripetuto al più ogni 6 ore, e uno quando torna a posto. Immagine di base del postino con il digest (Renovate la aggiorna).
- Prova: lo script provato con il postino spento e con una coda finta vecchia nel compose locale.
- Documentazione: `docs/guida/produzione.md` (allarmi: cosa arriva, cosa fare), decisione T3-14.

### 10 · `feat(gestionale): mostra il gestionale a chi ha un ruolo`

- **Area:** navigazione staff, design system, Salone (solo l'elenco e "Il mio account"). **Dipende da:** 1.
- `src/lib/ruolo/` (lettura di `mio_ruolo` con TanStack Query, riletta al ritorno in primo piano), gruppo `(gestionale)` con il menu di quattro voci (tre per il barbiere), barra laterale da 900 (`BarraLaterale` nel design system, con mini calendario), deviazioni per ruolo nelle due direzioni, "Clienti" e "Avvisi" con "Arriva nella prossima versione", elenco di Salone (schermata 35) con le righe future spente, "Il mio account" (uscire, scaricare i dati, informativa; l'eliminazione spiega di chiedere a Luigi).
- Test RNTL: cliente, barbiere, proprietario, ruolo tolto mentre l'app è aperta, barbiere disattivato, indirizzo del gestionale aperto da un cliente, sito con barra laterale.
- Schermate nuove in `npm run schermate`; screenshot dell'elenco del Salone e della barra laterale accanto alla schermata 35.
- Documentazione: nuova pagina `docs/guida/gestionale.md` (chi lo vede, rotte, menu, come provarlo in locale con `db:staff`), indice della guida, `DESIGN.md` (barra laterale), `docs/guida/accesso.md` (deviazione per ruolo dopo l'accesso).

### 11 · `feat(gestionale): legge e modifica gli appuntamenti del salone`

- **Area:** dati del gestionale. **Dipende da:** 2, 10.
- `src/lib/gestionale/`: `agenda_salone` per giorno e settimana (con preletta del giorno prima e dopo), `appuntamento_salone`, `orari_liberi_salone`, mutazioni del salone con la versione e l'aggiornamento della cache, rilettura ogni 60 secondi e al ritorno in primo piano, `errori.ts` per gli hint nuovi (`fuori_orario` con conferma, `chiuso`, `appuntamento_cambiato`, `non_ancora_iniziato`, `23P01` dei due vincoli), fuso del salone per tutte le date.
- Test con il client finto: fuso del computer diverso dal salone, giorno del cambio dell'ora, versione vecchia, senza rete (lettura vecchia tenuta, scritture rifiutate prima di partire), ogni hint.
- Documentazione: `docs/guida/gestionale.md` (dati e regole lato app).

### 12 · `feat(agenda): mostra il giorno del salone`

- **Area:** agenda, design system. **Dipende da:** 11.
- Vista "Giorno" nelle tre larghezze (colonne, colonna sola con le pillole dei barbieri, striscia dei giorni), `BloccoAgenda` e token `agenda.quarto`, riga dell'ora con un solo timer, pause e chiusure tratteggiate, "libero alle 16:00" (T3-10), scorrimento tra i giorni con Reanimated, tocco su uno spazio libero verso il nuovo appuntamento (che arriva con la 16: fino ad allora il tocco non fa niente), skeleton, "Dati non aggiornati".
- Test RNTL: blocchi e fasce nel posto giusto (anche il giorno del cambio dell'ora), riga dell'ora, appuntamento fuori orario, barbiere senza appuntamenti, screen reader che legge i blocchi, testo al 200% e 310%.
- Prestazioni: profilazione su Android economico (scorrimento a 60 fotogrammi, nessun ridisegno dei blocchi allo scatto del minuto), misura nella descrizione.
- Screenshot accanto alle schermate 22, 24 e 25; prima e dopo per "libero alle" al posto di "posti liberi".
- Documentazione: `DESIGN.md` (blocco dell'agenda, riga dell'ora, token), `docs/guida/gestionale.md`.

### 13 · `feat(agenda): mostra la settimana di un barbiere e l'elenco`

- **Area:** agenda. **Dipende da:** 12.
- Vista "Settimana" (media e larga), vista "Elenco" con i filtri (anche "Annullati"), elenco come vista di partenza con lo screen reader acceso, mini calendario della barra laterale che cambia giorno.
- Test RNTL e schermate; screenshot accanto alla schermata 23.

### 14 · `feat(agenda): apre il dettaglio e annulla o segna chi non è venuto`

- **Area:** agenda. **Dipende da:** 12.
- Rotta `agenda/[id]` (pannello dal basso, finestra da 900), dati del cliente, Chiama, WhatsApp, Annulla con il pannello di conferma che dice chi viene avvisato, Segna come non venuto ed Era venuto, storico. "Sposta" c'è ma porta al selettore della 16 (fino ad allora spento).
- Test RNTL: cliente dell'app, senza app senza telefono, anonimo, appuntamento passato, annullato, non ancora iniziato (niente "non venuto"), versione vecchia all'annullamento, id di un altro salone o malformato nell'indirizzo.
- Screenshot accanto alla schermata 26.

### 15 · `feat(agenda): si aggiorna da sola e avvisa i barbieri sul telefono`

- **Area:** dati del gestionale, notifiche (app), Salone ("Il mio account"). **Dipende da:** 4, 12.
- Iscrizione al canale privato `agenda` (o il ripiego di T3-03), rilettura mirata dei giorni del segnale, nessuna iscrizione per chi non è staff; tipi `staff_*` nell'elenco chiuso delle notifiche, tocco che apre `agenda/[id]`, canale Android `salone` creato solo per lo staff, preferenze dello staff in "Il mio account".
- Test: segnale per un giorno non mostrato (niente rilettura), Realtime giù (ripiego), notifica dello staff su un telefono che ora è di un cliente (ignorata).
- Prova vera: due telefoni, una prenotazione dal cliente e l'agenda che cambia (video), notifica al barbiere (Android).
- Documentazione: `docs/guida/notifiche.md` (parte app dello staff), `docs/guida/gestionale.md`.

### 16 · `feat(agenda): segna un appuntamento nuovo e sposta quelli esistenti`

- **Area:** agenda, design system (campo con suggerimenti). **Dipende da:** 3, 14.
- Rotta `agenda/nuovo`: "Chi viene?" con `cerca_clienti` (attesa di 150 ms, richieste vecchie annullate, lettere in oro), nome nuovo con nome, cognome e telefono, "È Franco P.?" per un telefono già noto, servizio, barbiere, giorni e orari liberi del salone, ora a mano con la conferma fuori orario, salvataggio bloccato al secondo tocco e al tasto indietro. "Sposta" dal dettaglio usa lo stesso selettore con la riga "Stai spostando".
- Test RNTL: ricerca con accenti e prefisso, nessun risultato, nome nuovo, telefono già noto, orario perso a metà, cliente già impegnato a quell'ora, fuori orario confermato e no, dentro una chiusura, sposta su un altro barbiere e un altro servizio, tastiera aperta su ogni campo.
- Screenshot accanto alle schermate 27 e 46.
- Documentazione: `DESIGN.md` (campo con suggerimenti, se cambia), `docs/guida/gestionale.md`.

**Dopo la 16: revisione critica delle schermate dell'agenda (R2).** Thread separato su `claude-opus-5-5` con effort alto: correttezza delle date e dei fusi, doppi tocchi, rete assente o lenta, accessibilità della griglia, prestazioni su Android economico, ogni dispositivo, coerenza con le anteprime. Report in `/mnt/project-files/handoff/tappa-3/REVISIONE-agenda.md`; correzioni prima della 17.

### 17 · `feat(agenda): crea e modifica gli appuntamenti fissi`

- **Area:** agenda. **Dipende da:** 6, 16.
- "Si ripete" nel nuovo appuntamento (schermata 28), anteprima delle date con gli esiti del server, "Salva 28 appuntamenti", dettaglio di un appuntamento della serie con "Solo questo" e "Questo e i successivi", "Ferma la serie", "Rinnova" dieci giorni prima della fine.
- Test RNTL: anteprima con ogni esito, fine oltre 12 mesi, cambio a metà serie, serie fermata, doppio tocco su "Salva".
- Screenshot accanto alla schermata 28.

### 18 · `feat(salone): chiude i giorni con l'avviso ai clienti`

- **Area:** Salone. **Dipende da:** 5, 10.
- Elenco delle chiusure, nuova chiusura (schermata 41, giornate intere o alcune ore, anteprima del messaggio e degli appuntamenti), riepilogo (schermata 42) con Chiama, riapertura, festività proposte per l'anno dopo; per il barbiere sola lettura senza motivi.
- Test RNTL: chiusura senza appuntamenti, con clienti senza app, in corso da riaprire, festività già chiuse, doppio tocco su "Chiudi".
- Screenshot accanto alle schermate 41 e 42; prima e dopo per il riepilogo senza "l'ha letto".

### 19 · `feat(salone): cambia orari e periodi e sistema gli appuntamenti fuori orario`

- **Area:** Salone. **Dipende da:** 7, 10.
- Schermata degli orari (38) con pillole, orario base, periodi, modifica dei giorni con le fasce, "Copia su…", nuovo periodo con l'aiuto sul nome, "Ripeti l'anno prossimo", conferma con il numero di appuntamenti che restano fuori, sezione "Fuori orario" con Sposta, Annulla e Tieni.
- Test RNTL: fasce che si accavallano (errore del server mostrato sul giorno giusto), 24:00, giorno di riposo, periodo di 367 giorni, conferma annullata, "Tieni".
- Screenshot accanto alla schermata 38.

### 20a · `feat(salone): cambia servizi e prezzi`

- **Area:** Salone. **Dipende da:** 10.
- Elenco dei servizi (36) con l'ordine (trascinando e con "Sposta su/giù"), modulo (37) con durata a passi di 5, prezzo con i centesimi, chi lo fa, visibile; spegnere con il numero di appuntamenti futuri; cancellare solo senza appuntamenti.
- Test RNTL: prezzo con la virgola e con il punto, 0 € (ammesso dal database, `prezzo_centesimi >= 0`: l'app lo mostra come "Gratis"), durata fuori dai limiti del database (5–480), nome doppio, servizio spento che sparisce dalla prenotazione del cliente.
- Screenshot accanto alle schermate 36 e 37.

### 20b · `feat(salone): cambia i barbieri e le loro foto`

- **Area:** Salone, `app.config.ts`, `package.json`. **Dipende da:** 7, 20a.
- `npx expo install expo-image-picker expo-image-manipulator` (documentazione della versione del SDK letta prima, regola di `AGENTS.md`); testi dei permessi in italiano; elenco e modulo dei barbieri, foto ritagliata e ridotta in WebP sul telefono, caricata con un nome nuovo, file vecchio cancellato dopo; "Disattiva" con il rifiuto `appuntamenti_futuri` e il collegamento alla chiusura già compilata.
- Test: foto rifiutata dallo Storage (troppo grande, tipo sbagliato), caricamento interrotto (il barbiere tiene la foto vecchia), permesso negato, barbiere con appuntamenti futuri.
- Controllo della catena delle dipendenze nuove (supply chain) nella descrizione.
- Screenshot del modulo; prova vera su Android con la fotocamera.
- Documentazione: `docs/guida/gestionale.md`, `docs/guida/privacy-e-store.md` (permessi della fotocamera e della galleria), `docs/guida/backend.md` (la cancellazione della foto vecchia "lo farà il gestionale" diventa fatta).

### 21 · `feat(salone): cambia contatti, regole delle prenotazioni e accessi`

- **Area:** Salone. **Dipende da:** 7, 10.
- Contatti e mappa con i controlli di formato, patrono; regole delle prenotazioni con i limiti del database; "Chi può entrare" con aggiungi per email, togli, ultimo proprietario.
- Test RNTL: formati sbagliati (errore sotto il campo), limite di disdetta cambiato e rispettato dall'app del cliente (test d'integrazione sul database locale), email inesistente, togliere se stesso da proprietario unico.
- Screenshot.

### 22 · Revisione critica finale della tappa (regola 10)

- Thread separato su `claude-opus-5-5`, effort alto, prima della prova di Matteo. Attenzione particolare a: permessi allargati ai barbieri e minimizzazione, funzioni del salone e ordine dei lock, chiusure (nessun appuntamento dentro una chiusura senza avviso), serie e fusi, registro e dati dello staff (Statuto dei lavoratori), schede senza app e loro conservazione, tempo reale senza dati personali, messaggi (uno per operazione, mai il motivo della chiusura), gestione degli accessi, permessi degli store per fotocamera e galleria, prestazioni dell'agenda su Android economico, ogni dispositivo, verifica totale della regola 15. Skill: `pr-review-toolkit:review-pr`, `superpowers:requesting-code-review`, trailofbits (insecure-defaults, differential-review, supply-chain-risk-auditor su `expo-image-picker` ed `expo-image-manipulator`, static-analysis), `design:accessibility-review`, unslop-anything, no-ai-slop sui testi.
- Report in `/mnt/project-files/handoff/tappa-3/REVISIONE-finale.md`; correzioni con PR normali (migrazioni 0037 e seguenti).

### 23 · `chore(versione): 0.3.0, chiusura della tappa 3`

- **Area:** prova e rilascio. **Dipende da:** 22 e correzioni.
- Guida di prova passo-passo in `docs/guida/prova-tappa-3.md`: tre account (proprietario, barbiere, cliente), due telefoni o telefono e sito; agenda che si aggiorna da sola, nuovo appuntamento con e senza app, sposta e cambia servizio, fisso con una chiusura in mezzo, chiusura con riepilogo, orario con fuori orario, servizi e foto, accessi dati e tolti, notifiche al barbiere, senza rete.
- Screenshot delle schermate principali in `docs/guida/immagini/tappa-3/` e allegati a Matteo. Versione 0.3.0, `CHANGELOG.md`, README, tabella delle versioni in `docs/piano/README.md`, decisioni della tappa chiuse o passate alla tappa 4, handoff in `/mnt/project-files/handoff/tappa-3/`. Tag e release li pubblica Matteo (la sessione non può: vedi l'handoff della tappa 2).

## Cosa serve da fuori

| Serve                                                                        | Per                                         | Chi                                                   |
| ---------------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------- |
| Canale di avvisi già usato sulla VPS (email, Telegram o altro) e come usarlo | allarmi (9)                                 | thread della VPS, tramite il coordinatore             |
| Un secondo account per la prova come barbiere                                | prova della tappa (23)                      | Matteo (un'email qualsiasi)                           |
| Telefono Android con la build di sviluppo                                    | tempo reale (15), foto (20b)                | come nella tappa 2                                    |
| Se i barbieri sono dipendenti o collaboratori di Luigi                       | informativa per lo staff e registro (T3-08) | Luigi, con chi assiste il salone; non blocca la tappa |
| Santo patrono del comune del salone                                          | festività (18)                              | Luigi; nel frattempo vuoto                            |

## Rischi

| Rischio                                                                                | Cosa si fa                                                                                                                       |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Canali privati di Realtime non disponibili nella versione self-hosted                  | Prova come primo passo della 4; ripiego sulla rilettura ogni 30 secondi già scritto (T3-03)                                      |
| Appuntamento creato dentro una chiusura mentre la chiusura si salva                    | Lock dei barbieri nello stesso ordine delle prenotazioni; scenario dello stress con l'invariante                                 |
| Messaggi doppi o mancanti con serie, chiusure e operazioni dello staff                 | Messaggi decisi dal database, variabile di blocco solo dentro le funzioni, invariante "un messaggio per operazione" nello stress |
| Stallo tra operazioni dello staff, prenotazioni ed eliminazione dell'account (`40P01`) | Ordine dei lock unico, scritto nella guida e provato nello stress                                                                |
| Due barbieri che modificano lo stesso appuntamento                                     | Versione (`aggiornato_il`) passata dall'app; `appuntamento_cambiato` e rilettura                                                 |
| Agenda lenta sui telefoni economici (molti blocchi, timer, ridisegni)                  | Un solo timer, blocchi semplici, liste virtualizzate nell'elenco, profilazione nella 12 e nella revisione R2                     |
| Fusi e ora legale nella griglia e nelle serie                                          | Fuso del salone ovunque, test nel giorno del cambio dell'ora (23 e 25 ore) nel database e nell'app                               |
| Il barbiere vede più dati di quanti gliene servono                                     | Funzioni con colonne scelte, policy su `profili` tolta, fotografia dei permessi, revisione R1                                    |
| Quota email di Sweego con gli avvisi del salone (sempre anche per email)               | Allarme a 80 (9); le notifiche ai barbieri sono solo push; un solo messaggio per serie e per chiusura                            |
| Due thread del database sugli stessi file condivisi                                    | Unione una alla volta, tipi rigenerati, fotografia dei permessi riallineata da chi arriva dopo                                   |
| Correzioni della 0.2 in parallelo                                                      | Toccano soprattutto aree del cliente; migrazioni dal 0045; aggiornamento con `main` prima del merge come sempre                  |
| PR oltre le ~500 righe (2, 12, 16)                                                     | Stress della 2 in una PR `test(backend)` a parte se serve; nella 12 e nella 16 i componenti del design system in una PR prima    |

## Da ricordare per la tappa 4

- La conferma di fine giornata parte dagli appuntamenti `prenotato` già iniziati (venuti di partenza) e da quelli `mancato` segnati in questa tappa.
- Le colonne `nome_cliente` e `telefono_cliente` di `appuntamenti` si tolgono dopo la 0.3.0, con la scheda cliente e il collegamento a un account (F1-16).
- La card "Fine giornata" della barra laterale e la riga "Carta fedeltà" del dettaglio hanno già il loro posto.
