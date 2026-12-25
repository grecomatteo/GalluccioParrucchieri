# Piano della tappa 4: fedeltà

Come si costruisce la [specifica della tappa 4](../spec/tappa-4-fedelta.md): diciannove PR rivedibili (meno di ~500 righe scritte a mano ciascuna) in tre corsie, due revisioni critiche a metà strada, la revisione critica finale e la chiusura. Le regole di lavoro sono quelle di [`../flusso-git.md`](../flusso-git.md) e di [`../../AGENTS.md`](../../AGENTS.md).

Stato: scritto il 23/12/2026 con effort alto (regola 18) e rivisto lo stesso giorno in un thread separato (regola 10, report `handoff/tappa-4/REVISIONE-piano.md` nella cartella del progetto), con le correzioni già qui e nella specifica. Migrazioni riservate alla tappa: blocco **0053–0069** (0053–0057 e 0065–0067 previste qui; il resto per le correzioni delle revisioni). Le correzioni della prova della 0.3.0 usano numeri dal **0070**, assegnati dal coordinatore.

## Le correzioni della 0.3.0

Matteo non ha ancora provato la 0.3.0. Quello che trova può toccare agenda, dettaglio dell'appuntamento, clienti e notifiche, cioè le stesse aree di questa tappa. Quindi:

- una correzione della 0.3.0 passa davanti nella coda di merge; chi lavora sulla stessa area aggiorna il branch con `main` prima di proseguire;
- le PR 13, 14 e 16 (agenda, dettaglio, elenco clienti) partono per ultime tra quelle possibili: danno alla prova il tempo di arrivare;
- **chi ridefinisce una funzione del database parte dalla sua ultima definizione su `main` il giorno della PR** e la rilegge subito prima del merge, perché con `create or replace` vince l'ultima applicata. Le funzioni a rischio sono nella tabella dei file condivisi.

## Cosa può partire subito

Dopo la revisione del piano, senza aspettarsi a vicenda:

| Pezzo            | PR  | Perché può partire                                                                    |
| ---------------- | --- | ------------------------------------------------------------------------------------- |
| Carta e timbri   | 1   | Solo `supabase/`, `scripts/stress-*.js`, tipi generati e documentazione               |
| Componente carta | 9   | Solo `src/components/carta-fedelta/`, token e catalogo; dati finti, nessuna schermata |

## Mappa delle aree

Due PR vanno in parallelo solo se non toccano la stessa area.

| Area               | Cartelle e file                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database           | `supabase/`, `scripts/stress-*.js`, `src/lib/database.types.ts`                                                                                                    |
| Postino            | `servizi/postino/`                                                                                                                                                 |
| Carta (componente) | `src/components/carta-fedelta/`, `design/tokens.json`, `src/theme/`, `DESIGN.md`                                                                                   |
| Carta (cliente)    | `src/lib/carta/`, `src/app/(cliente)/carta.tsx`, `src/components/prenotazione/passo-conferma.tsx`                                                                  |
| Fine giornata      | `src/lib/gestionale/fine-giornata.ts`, `src/components/fine-giornata/`, `src/app/(gestionale)/agenda/fine-giornata.tsx`, `src/lib/navigazione/menu-gestionale.tsx` |
| Clienti            | `src/lib/gestionale/scheda-cliente.ts`, `src/components/clienti/`, `src/app/(gestionale)/clienti/`                                                                 |
| Salone             | `src/lib/gestionale/carta.ts`, `src/app/(gestionale)/salone/carta.tsx`, `src/lib/navigazione/voci-salone.ts`                                                       |
| Notifiche (app)    | `src/lib/notifiche/`, `src/app/(cliente)/profilo/notifiche.tsx`                                                                                                    |
| Prova e rilascio   | `docs/guida/prova-tappa-4.md`, `CHANGELOG.md`, `README.md`, versione in `package.json` e `app.config.ts`                                                           |

File e funzioni condivisi, sempre in questo ordine:

| File o funzione                                            | PR che lo toccano, in ordine                                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| `src/lib/database.types.ts`, `0006_permessi.test.sql`      | 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 (generati o riallineati, mai fusi a mano) |
| `0028_revisione_r1_database.test.sql` (elenco R6)          | ogni PR con una funzione o tabella nuova leggibile dall'API             |
| `private.esporta_miei_dati_base`                           | 1 → 6 (preferenze) → 8                                                  |
| `private.blocca_appuntamenti_cliente`                      | 1 (`fatto_da`, `usato_da`)                                              |
| `private.appuntamento_prima_di_aggiornare`                 | 2 (vuota `confermato_il`)                                               |
| `cancella_account`, `annulla_prima_di_cancellare_profilo`  | 8                                                                       |
| `private.prepara_appuntamento`                             | 8 (è il trigger di ogni prenotazione)                                   |
| `salone_nuovo_appuntamento`, `crea_serie`                  | 5 (scheda appena collegata)                                             |
| `salone_segna_mancato`                                     | 2                                                                       |
| `appuntamento_salone`                                      | 4                                                                       |
| `accoda_notifiche`                                         | 5                                                                       |
| `prendi_lotto`, `prenota_email`                            | 6                                                                       |
| `infra/scripts/pulizia-registro.sh`                        | 3                                                                       |
| `servizi/postino/src/testi.ts`, `esiti.ts`, `ciclo.ts`     | 6                                                                       |
| `design/tokens.json`, `DESIGN.md`                          | 9 → 13 (riga venuto e non venuto)                                       |
| `src/lib/gestionale/chiavi.ts`, `errori.ts`                | 13 → 14 → 15 → 16 → 17 → 18                                             |
| `scripts/schermate.js` e il suo backend finto              | 9 → 11 → 12 → 13 → 14 → 15 → 16 → 17 → 18, nell'ordine di arrivo        |
| `src/components/agenda/dettaglio-appuntamento.tsx`         | 14                                                                      |
| `app.config.ts`, `package.json`, `package-lock.json`       | 12 (`uqr`) → 16 (`expo-camera`) → 20                                    |
| `src/app/informativa.tsx`, `docs/guida/privacy-e-store.md` | 1 → 3 → 5 → 6 → 11 → 16                                                 |
| `src/app/termini.tsx`                                      | 11                                                                      |

## Corsie e ordine

```
Corsia A (database)   1 Carta e timbri ─▶ 2 Conferma ─▶ 3 Premio e codici ─▶ 4 Elenco e scheda ─▶ 5 Collegamento
                                                          ▼ dopo la 5: revisione critica del database (R1)
                      ─▶ 6 Notifiche (con il postino) ─▶ 7 Impostazioni ─▶ 8 Colonne vecchie
Corsia B (cliente)    9 Carta ferma ─▶ 10 Movimento ─▶ 11 Schermata (dopo 1) ─▶ 12 QR (dopo 3)
Corsia C (gestionale) 13 Fine giornata (dopo 2) ─▶ 14 Elenco e scheda (dopo 4) ─▶ 15 Timbri e premi a mano (dopo 3)
                      ─▶ 16 Leggi QR (dopo 3) ─▶ 17 Collegamento (dopo 5 e R1) ─▶ 18 Impostazioni (dopo 7)
                      19 Notifiche nell'app (dopo 6, 13)
                                                          ▼ dopo 12 e 16: revisione critica delle schermate (R2)
                      20 Revisione critica finale ─▶ correzioni ─▶ 21 Prova e chiusura (0.4.0)
```

| Thread                 | PR                               | Quando parte                           |
| ---------------------- | -------------------------------- | -------------------------------------- |
| Database della fedeltà | 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8    | subito dopo la revisione del piano     |
| Carta del cliente      | 9 → 10 → 11 → 12                 | subito; la 11 aspetta la 1, la 12 la 3 |
| Gestionale fedeltà     | 13 → 14 → 15 → 16 → 17 → 18 → 19 | dopo la 2                              |

Tre thread, più quello delle correzioni della 0.3.0. Un quarto thread sul gestionale andrebbe sugli stessi file (`chiavi.ts`, `errori.ts`, elenco clienti) e non farebbe guadagnare tempo.

## Le PR

Per ognuna: titolo (diventa il commit su `main`), area, dipendenze, contenuto, prove. Tutte aggiornano nella stessa PR la documentazione che toccano; quelle con UI allegano gli screenshot principali (regola 6), aggiungono le schermate a `npm run schermate` su tutti i dispositivi (regola 17) e mostrano a Matteo prima e dopo dove si allontanano dalle anteprime (regola 5). Ogni PR del database lancia `db:test`, `db:controlli` e `db:stress` prima del push e scrive i tempi misurati nella descrizione. Ogni PR scrive nella descrizione cosa ha controllato su GDPR e store (regola 13). Firme, colonne e codici d'errore sono nella specifica e non si ripetono: se in una PR cambiano, si corregge la specifica nella stessa PR.

### 1 · `feat(backend): dà una carta con i timbri a ogni cliente` (migrazione 0053)

- **Area:** database. **Dipende da:** niente. **Decisioni:** T4-01, T4-02, F1-05.
- `carte`, `premi`, `private.movimenti_carta`, RLS senza accessi diretti, `private.muovi_carta`, `private.timbra_appuntamento`, nascita della carta con profilo e scheda, riempimento per chi c'è già, impostazioni nuove, `mia_carta`, `esporta_miei_dati_base`, `blocca_appuntamenti_cliente`.
- Se passa le 500 righe si divide: prima tabelle, movimenti, trigger e stress; poi `mia_carta` e scarico dei dati, con il primo numero libero del blocco.
- La migrazione gira con il trigger della coda acceso: riempire i timbri non tocca `appuntamenti`, quindi non manda niente. Un test lo prova.
- A carta piena i tagli valgono zero e i timbri in più si perdono, con il legame al premio che permette di riprenderli (T4-01, deciso da Matteo il 24/12/2026).
- Test `0053_carta_e_timbri.test.sql`: elenco "Carta" della specifica. `a_dieci_timbri_nasce_un_premio`, `il_premio_tiene_lo_sconto_promesso`, `un_appuntamento_un_timbro`, `mai_sotto_zero`, `a_carta_piena_il_taglio_vale_zero`, `un_errore_a_mano_si_annulla_per_intero`, `tolti_con_due_premi_pronti`, `il_timbro_si_toglie_dalla_carta_che_l_ha_avuto`, `il_cliente_non_legge_carte_altrui`.
- Stress: `scripts/stress-fedelta.js` con le invarianti, usate da tutte le PR dopo; 20 sessioni sulla stessa carta; account dello staff eliminato mentre un altro muove le carte che aveva toccato.
- Documentazione: ADR 0007 (registro più totale, alternative scartate: contatore solo, somma al volo), `backend.md`, `CONTEXT.md`, informativa.

### 2 · `feat(backend): conferma la giornata e assegna i timbri` (migrazione 0054)

- **Area:** database. **Dipende da:** 1. **Decisioni:** F1-14, T3-09.
- `confermato_il`, indice parziale, `giornate_da_confermare`, `fine_giornata`, `conferma_giornata`, `salone_correggi_presenza`, `salone_segna_mancato` che rispetta conferma e limite.
- Una funzione sola dice se una persona può agire su un appuntamento in quel giorno (`private.puo_confermare(barbiere uuid, giorno date)`): conferma, correzione e "Rimetti il premio" usano quella.
- Test `0054_conferma_giornata.test.sql`: elenco "Conferma". `chi_e_arrivato_dopo_resta_da_confermare`, `ripetere_non_cambia_niente`, `ultimo_giorno_utile_compreso`, `giorno_del_cambio_dell_ora`, `uno_svolto_confermato_si_puo_annullare`, `il_barbiere_non_conferma_per_un_altro`.
- Stress: cinque persone sullo stesso giorno, conferma contro annullamento, spostamento, correzione, eliminazione dei due account. 60 e 200 appuntamenti nei tempi. `agenda_salone` di un giorno misurata prima e dopo: se peggiora di più di 1 ms la PR si ferma lì.
- Documentazione: `backend.md` (ordine dei lock con le carte), `CONTEXT.md` ("Da confermare").

### 3 · `feat(backend): fa usare il premio con un codice che dura due minuti` (migrazione 0055)

- **Area:** database e pulizia notturna. **Dipende da:** 2. **Decisioni:** ST-03, T4-03, T4-05.
- `private.codici_premio`, le sei funzioni della specifica, `private.pulisci_fedelta()` e la sua riga in `pulizia-registro.sh`.
- L'ora dei test arriva da un codice con `scade_il` scritto a mano, non da attese vere.
- Test `0055_premio_e_codici.test.sql`: elenco "Codici". `riaprire_spegne_il_codice_di_prima`, `letto_in_tempo_si_applica_fino_a_cinque_minuti`, `il_rinnovo_non_spegne_un_codice_letto`, `ripetuta_dalla_stessa_persona`, `usato_da_un_altro_dice_quando`, `rimesso_la_carta_torna_piena`, `a_carta_piena_niente_timbri_a_mano`, `stessa_richiesta_un_timbro`.
- Stress: 20 sessioni sullo stesso codice (un uso), codice nuovo contro uso del vecchio, correzione che toglie il premio mentre si applica.
- Documentazione: `backend.md`, `privacy-e-store.md`, `produzione.md` (pulizia).

### 4 · `feat(backend): elenca i clienti e apre la loro scheda` (migrazione 0056)

- **Area:** database. **Dipende da:** 3. **Decisioni:** T3-05, F1-06.
- `elenco_clienti`, `scheda_cliente`, `storico_cliente`, `appuntamento_salone` con `carta` e `confermato_il`. Una funzione sola decide cosa del telefono vede chi chiede (`private.telefono_per(persona, …)`), usata anche dal dettaglio, che oggi ripete la regola due volte.
- Test `0056_clienti.test.sql`: pagine senza doppioni né buchi quando un cliente si aggiunge tra una e l'altra, omonimi, nomi vuoti, filtri, barbiere e proprietario sullo stesso cliente a 29, 30 e 31 giorni, nessuna email in nessuna risposta (controllo sul testo del JSON).
- Stress: tempi della specifica con 8.000 clienti, prima e cinquantesima pagina, `explain` senza letture intere.
- Documentazione: `backend.md` (elenchi lunghi), `privacy-e-store.md` (chi vede cosa).

### 5 · `feat(backend): passa a un account la storia di chi non aveva l'app` (migrazione 0057)

- **Area:** database. **Dipende da:** 4. **Decisioni:** F1-16, T4-04.
- `salone_collega_cliente`, azione `collegato` nel registro, `accoda_notifiche` che riconosce il passaggio.
- Test `0057_collegamento.test.sql`: elenco "Collegamento". `sovrapposti_futuri_si_ferma_tutto`, `sovrapposti_passati_restano_senza_cliente`, `nessuna_conferma_falsa`, `i_promemoria_futuri_ci_sono`, `il_barbiere_non_collega`.
- Stress: `stress-collegamento.js`, contro nuovo appuntamento sulla scheda, contro un secondo collegamento, contro l'eliminazione dell'account che riceve, contro la pulizia notturna delle schede.
- Documentazione: `backend.md`, `privacy-e-store.md`, informativa (la storia passa sull'account).

**Dopo la 5: revisione critica del database (R1).** Thread separato su `claude-opus-5-6`, effort alto (regola 10): registro e totale, trigger su ogni strada che cambia lo stato, ordine dei lock con carte e premi, codici (scadenza, sostituzione, ripetizione), permessi e minimizzazione, collegamento e sue corse. Report in `/mnt/project-files/handoff/tappa-4/REVISIONE-database.md`. Le correzioni entrano prima della 6 e della 17. Le PR 6 (che cambia la coda), 7 e 8 vengono dopo: le rivede la R2 se sono già unite, altrimenti la revisione finale, che comincia da lì.

### 6 · `feat(notifiche): avvisa del premio pronto e della giornata da confermare` (migrazione 0065)

- **Area:** database e postino. **Dipende da:** R1. **Decisione:** T4-06.
- **Primo passo:** ricontrollare su `main` l'elenco della specifica: chi legge `coda_notifiche.appuntamento_id` o `periodo_previsto` in `pg_proc`. I test di oggi su coda e postino devono passare **senza modifiche**: se uno va cambiato, è un segnale di comportamento cambiato. Uniche eccezioni gli elenchi chiusi, che si allungano: le funzioni del ruolo `postino` nel test `0014`, permessi e R6.
- Il tipo nuovo non si può usare in un indice della stessa migrazione (specifica, 0065).
- Colonne e vincolo della coda, tipi, preferenze `avviso_premio` e `avvisi_staff_fine_giornata` (grant per colonna, scarico dei dati), `accoda_promemoria_conferma`, ore di silenzio, scarti all'invio, testi ed email del postino, chiamata ogni 5 minuti nel ciclo.
- Test `0065_notifiche_fedelta.test.sql`: elenco "Coda". `corretto_entro_dieci_minuti_non_parte`, `di_sera_slitta_alle_nove`, `un_promemoria_al_giorno`, `niente_da_confermare_niente_messaggio`, `tetto_pieno_rinuncia_all_email`, `ultimo_appuntamento_oltre_mezzanotte`. Postino: unitari sui testi in quattro fusi, integrazione con telefono ed email finti.
- Stress: `stress-notifiche.js` e `stress-budget-email.js` con i tipi nuovi in mezzo ai vecchi; `prendi_lotto` non rallenta.
- Rilascio: migrazione e postino insieme (un postino vecchio chiude un tipo sconosciuto come fallito).
- Documentazione: `notifiche.md`, ADR 0005 (aggiornamento), `backend.md`, `produzione.md`, informativa.

### 7 · `feat(backend): fa cambiare la carta dal gestionale` (migrazione 0066)

- **Area:** database. **Dipende da:** 6.
- `salva_carta_fedelta`, `anteprima_carta_fedelta`.
- Test `0066_impostazioni_carta.test.sql`: limiti, versione vecchia, abbassare a 4 con carte a 3, 4 e 9 (un premio e 5 persi), rialzare a 12 con premi pronti, barbiere rifiutato, testo di soli spazi.
- Stress: cambio con 8.000 carte sotto 2 secondi mentre si conferma una giornata, e nessuna carta resta con `timbri ≥ N` (senza la serratura succede); le notifiche dei premi nascono tutte ma non toccano il tetto delle email.
- Documentazione: `backend.md`.

### 8 · `chore(backend): toglie nome e telefono scritti negli appuntamenti` (migrazione 0067)

- **Area:** database. **Dipende da:** 7. **Decisione:** T3-06.
- Colonne e vincolo via, con il controllo che siano vuote; `prepara_appuntamento`, `cancella_account`, `annulla_prima_di_cancellare_profilo`, `esporta_miei_dati_base`, tipi, test `0021` e `0027`.
- Test: prenotazione di un cliente, eliminazione dall'app e dal pannello, scarico; nessuna funzione che nomina ancora le colonne (`pg_proc`); la migrazione che si ferma con una riga ancora piena.
- Documentazione: `backend.md`, `CONTEXT.md`.

### 9 · `feat(carta): disegna la carta fedeltà`

- **Area:** componente. **Dipende da:** niente. **Decisione:** F1-17.
- `CartaFedelta` ferma: `src/components/carta-fedelta/{index,fronte,retro,timbro}.tsx` e `disposizione.ts` con `righeTimbri(n: number): number[]` e `misureCarta(larghezza: number): MisureCarta`. Proprietà: `nome`, `numero`, `timbri`, `totale`, `premio: { sconto: number; testo: string } | null`, `lato: 'fronte' | 'retro'`, `retro?: ReactNode`.
- Immagini del telefono generate da uno script accanto a `scripts/apertura-png.js`. Token: via `carta-fedelta.timbri`, dentro misure di retro e QR.
- Test: `righeTimbri` da 4 a 12 (la prima riga mai più corta, somma giusta), carta piena, nome lunghissimo, 240 punti di larghezza, testo al 200%. Catalogo con tutti gli stati.
- Documentazione: `DESIGN.md` (numero di timbri variabile, retro), `design-system.md`. Prima e dopo per Matteo rispetto alle schermate 19 e 20.

### 10 · `feat(carta): la fa seguire il dito e girare`

- **Area:** componente. **Dipende da:** 9. **Decisioni:** ST-02, SW-03, T4-08.
- `movimento.ts` (funzioni pure: freno, inclinazione, lato visibile), `carta-viva.tsx` con gesti, molle, giro, riflesso, ombra, timbro che batte; mouse e tastiera sul sito; riduci movimento.
- Test: freno e limiti uguali al prototipo (valori presi da lì), lato nascosto fuori dallo screen reader, trascinamento verticale che lascia scorrere, contatore dei ridisegni a zero, Invio e spazio.
- Misure: sito con processore rallentato 4 volte (script accanto a quelli dell'apertura) ed emulatore Android con GPU con versioni alternate. Sotto soglia si segue l'ordine della specifica. La misura sull'emulatore è rinviata a prima della chiusura della tappa: serve un computer con GPU.
- Documentazione: ADR 0004 (sezione carta con le misure), `docs/guida/carta.md` (pagina nuova), decisioni ST-02, T4-08.

### 11 · `feat(carta): mostra al cliente timbri e tagli`

- **Area:** carta del cliente. **Dipende da:** 1, 10.
- Sezione "Carta fedeltà" nei termini d'uso (`src/app/termini.tsx`), con i numeri letti dalle impostazioni e non scritti nel testo.
- `src/lib/carta/` (`useMiaCarta()`, `leggiCarta(json: unknown): Carta | null`, testi), schermata con elenco virtualizzato e Riprenota, skeleton, errori, senza rete, ultimo numero visto, riga nella conferma della prenotazione.
- Test: carta che si riempie dall'ultima visita (i timbri battono lo stesso), righe illeggibili, 0 timbri, 1 taglio al premio (singolare), carta piena con la riga che spiega i tagli senza timbro, due sconti pronti, servizio disattivato nello storico, uscita dall'account che toglie l'ultimo numero visto, conferma della prenotazione con la carta che non risponde.
- Documentazione: `carta.md`, `prenotazione.md`, `architettura.md`, informativa ("Carta fedeltà").

### 12 · `feat(carta): mostra il QR del premio`

- **Area:** carta del cliente. **Dipende da:** 3, 11. **Decisione:** T4-05.
- `uqr` (MIT, nessuna dipendenza, versione bloccata, rilettura del pacchetto prima di installarlo) disegnato come un solo tracciato fermo; `useCodicePremio(premio, rileggiCarta)` con rinnovi, scadenza, rilettura ogni 4 secondi; "Sconto usato".
- Test: ora del telefono avanti e indietro di un giorno, app in secondo piano allo scadere, sei rinnovi, premio usato mentre si guarda, rete persa e ritrovata, QR decodificato uguale al codice.
- Prestazioni: disegno del QR fuori dal giro della carta, pacchetto del sito entro il tetto.
- Documentazione: `carta.md`, decisione ST-03.

### 13 · `feat(agenda): conferma chi è venuto a fine giornata`

- **Area:** fine giornata. **Dipende da:** 2. **Decisione:** F1-14.
- `useGiornateDaConfermare`, `useFineGiornata(giorno)`, `useConfermaGiornata`, `useCorreggiPresenza`; schermata, card della barra laterale, avviso in cima all'agenda, elenco oltre il limite (il collegamento alla scheda lo accende la 14).
- Test: 0, 1 e 60 righe; carte piene fuori dal conto dei timbri; filtro per barbiere che manda solo i suoi; riga nuova arrivata a metà che conserva le scelte; saltati mostrati; risposta persa e ripetuta; giorno nell'indirizzo falso, futuro, oltre il limite; barbiere senza appuntamenti; doppio tocco.
- Documentazione: `gestionale.md`, `DESIGN.md` (riga venuto e non venuto).

### 14 · `feat(clienti): apre l'elenco e la scheda dei clienti`

- **Area:** clienti e dettaglio dell'appuntamento. **Dipende da:** 4, 13.
- `useElencoClienti(testo, filtro)` a pagine, `useSchedaCliente(id)`, `useStoricoCliente(id)`; elenco, scheda, due colonne da 900, "Prenota per Marco", riga della carta e "Correggi" nel dettaglio.
- Se passa le 500 righe si divide: prima elenco, poi scheda.
- Test: pagina dopo mentre si cambia filtro (nessun risultato vecchio), id falso, cliente eliminato con la scheda aperta, senza telefono, barbiere senza numero intero, svuotamento della cache all'uscita.
- Documentazione: `gestionale.md`, `privacy-e-store.md`.

### 15 · `feat(clienti): aggiunge timbri e usa il premio dalla scheda`

- **Area:** clienti. **Dipende da:** 3, 14. **Decisione:** T4-03.
- "Aggiungi o togli timbri", "Usa il premio senza QR", "Rimetti il premio".
- Test: `richiesta` nuova a ogni apertura del pannello e uguale tra i tentativi, togliere più di quanto c'è, carta piena (si può solo togliere), timbri persi detti prima della conferma, premio usato intanto da un altro.
- Documentazione: `gestionale.md`.

### 16 · `feat(clienti): legge il QR del premio`

- **Area:** clienti e configurazione nativa. **Dipende da:** 3, 14. **Decisione:** T4-07.
- `expo-camera` con `npx expo install`, plugin senza microfono (`microphonePermission: false`, `recordAudioAndroid: false`), testo della fotocamera uguale nei due plugin; lettore di documenti di Google spento (`expo.camera.document-scanner-enabled=false` in Gradle: è acceso di partenza e non serve); inquadratura in `lettore.native.tsx`, `lettore.tsx` per il sito con il solo codice a mano.
- Test: `expo prebuild` in CI o test sulla configurazione: `NSCameraUsageDescription` con i due usi, nessun `RECORD_AUDIO` nel manifest, nessun `expo-camera` né richiesta esterna nel pacchetto del sito. QR estraneo, letture ripetute, permesso negato per sempre, uscita e ritorno (fotocamera spenta e riaccesa), esito perso.
- Documentazione: `gestionale.md`, `privacy-e-store.md` (ML Kit in "Sicurezza dei dati"), informativa, `sviluppo-locale.md` (serve una build nuova; Expo Go ha già la fotocamera).

**Dopo la 12 e la 16: revisione critica delle schermate (R2).** Thread separato, stesso modello ed effort: movimento e prestazioni, accessibilità della carta, ogni dispositivo, testi, flusso QR tra due telefoni, fine giornata con molti appuntamenti; e il database arrivato dopo la R1 (6, 7, 8). Report in `REVISIONE-schermate.md`. Poi un punto di prova facoltativo per Matteo.

### 17 · `feat(clienti): collega un cliente senza app al suo account`

- **Area:** clienti. **Dipende da:** 5, R1, 14. **Decisione:** F1-16.
- Candidati, ricerca tra chi ha l'app (`elenco_clienti` con `con_app`), conferma con i due nomi e i timbri che si perdono, sovrapposti con il collegamento all'appuntamento da spostare.
- Test: barbiere che apre l'indirizzo, nessun candidato, account eliminato tra scelta e conferma, sovrapposti, scheda che dopo non c'è più (si va su quella dell'account).
- Documentazione: `gestionale.md`, `privacy-e-store.md`.

### 18 · `feat(salone): imposta timbri, premio e fine giornata`

- **Area:** Salone. **Dipende da:** 7, 9.
- `/salone/carta` con anteprima viva, conto di chi riceve subito il premio e dei timbri che si perdono, riga accesa in `voci-salone.ts`.
- Test: limiti, testo vuoto, anteprima lenta che arriva dopo un altro numero (si scarta), versione vecchia, uscita con modifiche non salvate come gli altri moduli.
- Documentazione: `gestionale.md`.

### 19 · `feat(notifiche): apre la carta e la fine giornata dal telefono`

- **Area:** notifiche dell'app. **Dipende da:** 6, 11, 13.
- `datiNotifica` con i tipi senza appuntamento (unione chiusa: `appuntamentoId` o `giornata` o niente), percorsi `/carta` e `/agenda/fine-giornata`, canali Android (`promemoria` per il premio, `salone` per la giornata; `fine_giornata` è un avviso dello staff anche per `eAvvisoStaff`), i due interruttori.
- Test: `giornata` falsa, avviso dello staff su un telefono dove ora c'è un cliente, app chiusa, tipo sconosciuto.
- Documentazione: `notifiche.md`.

### 20 · Revisione critica finale della tappa (regola 10)

- Thread separato su `claude-opus-5-6`, effort alto, prima della prova di Matteo: verifica totale della regola 15 con il backend vero e due sessioni insieme, prestazioni della 16, dispositivi della 17, compliance della 13 (ML Kit, informativa, testo del premio), documentazione. Attenzione particolare a: nessuna strada che dia timbri doppi o tolga un premio usato, messaggi vecchi della coda invariati, collegamento, `agenda_salone` ancora nei tempi, permessi del manifest.
- Report in `/mnt/project-files/handoff/tappa-4/REVISIONE-finale.md`; correzioni con PR normali (migrazioni 0061 e seguenti).

### 21 · `chore(versione): 0.4.0, chiusura della tappa 4`

- **Area:** prova e rilascio. **Dipende da:** 20 e correzioni.
- `docs/guida/prova-tappa-4.md`: tre account, due dispositivi; giornata confermata in tempo e in ritardo, correzione, dieci timbri dati a mano per arrivare al premio senza dieci tagli, QR letto, scaduto e riusato, codice a mano dal sito, collegamento, impostazioni, promemoria, senza rete.
- Screenshot in `docs/guida/immagini/tappa-4/` e allegati a Matteo; versione, `CHANGELOG.md`, README, tabella delle versioni, decisioni chiuse, handoff. Tag e release li pubblica Matteo da un collegamento già compilato (la sessione non può).

## Dalla specifica alle PR

| Parte della specifica                      | PR                     |
| ------------------------------------------ | ---------------------- |
| Timbri, premi, impostazioni, scarico       | 1                      |
| Conferma, limite, correzioni               | 2, 13                  |
| Codici e premio                            | 3, 12, 15, 16          |
| Elenco, scheda, storico, telefono          | 4, 14                  |
| Collegamento                               | 5, 17                  |
| Premio pronto, promemoria di fine giornata | 6, 19                  |
| Impostazioni della carta                   | 7, 18                  |
| Colonne vecchie                            | 8                      |
| Carta: disegno, movimento, schermata       | 9, 10, 11              |
| Riga nella conferma della prenotazione     | 11                     |
| Card "Fine giornata" e avviso nell'agenda  | 13                     |
| Riga della carta nel dettaglio             | 14                     |
| Compliance e informativa                   | 1, 3, 5, 6, 11, 16, 20 |

## Cosa serve da fuori

| Serve                                                         | Per                          | Chi                                                          |
| ------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------ |
| Prova della 0.3.0                                             | 13, 14                       | Matteo; non blocca, ma prima arriva meno si rifà             |
| Telefono Android, meglio economico, con una build di sviluppo | movimento (10), QR (16)      | come nella tappa 3; senza, valgono emulatore e sito          |
| Limite di 7 giorni e nessun blocco per chi manca              | niente: sono già impostabili | Luigi, quando capita (F1-14, F1-06)                          |
| Conferma sulle operazioni a premio (T4-09)                    | pubblicazione, tappa 6       | chi segue la contabilità del salone; non blocca questa tappa |

## Rischi

| Rischio                                                                    | Cosa si fa                                                                                        |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Timbri doppi o persi con più persone che confermano                        | Indice unico, una strada sola per muovere la carta, invariante nello stress da subito (1)         |
| Una prenotazione che fallisce dopo aver tolto le colonne vecchie           | Elenco delle quattro funzioni, test su `pg_proc` e prenotazione vera nella 8                      |
| Stallo tra conferme, correzioni, collegamento ed eliminazione dell'account | Carte prese tutte insieme in ordine di id, ordine unico nella specifica, scenari in 1, 2, 3, 5    |
| La coda smette di mandare i messaggi di oggi                               | Test esistenti intoccabili nella 6, elenco delle funzioni toccate, revisione finale               |
| `agenda_salone` oltre i 30 ms                                              | Non si tocca; misura prima e dopo nella 2; se serve spazio, una PR di ottimizzazione a parte      |
| Carta a scatti sui telefoni economici                                      | Solo trasformazioni e opacità, immagini pronte, misure nella 10, rinunce in ordine già scritto    |
| Trascinare la carta impedisce di scorrere                                  | Il gesto parte solo in orizzontale; prova sul telefono girato                                     |
| QR illeggibile su schermi piccoli o con luce bassa                         | Misura minima, fondo bianco, decodifica automatica dagli screenshot, codice scritto sotto         |
| Storia di una persona data a un'altra                                      | Solo il proprietario, due nomi a confronto, mai in automatico                                     |
| Permesso del microfono o richieste esterne portati da `expo-camera`        | Test sulla configurazione e sul pacchetto del sito (16)                                           |
| Correzioni della 0.3.0 sulle stesse funzioni e schermate                   | Passano davanti, numeri dal 0070, definizioni rilette prima del merge                             |
| Un cliente scopre tardi che i tagli a carta piena non contano              | Lo dicono notifica, schermata della carta e termini; al banco lo dicono dettaglio e fine giornata |

## Da ricordare per la tappa 5

- La coda accetta messaggi senza appuntamento: gli avvisi ai clienti partono da lì, con il consenso F1-12.
- I filtri dell'elenco clienti (premio pronto, senza app) non si usano per scegliere a chi mandare offerte senza consenso.
- I numeri del salone contano gli appuntamenti `svolto` e `mancato`: diventano veri solo con le giornate confermate; quelle oltre il limite vanno dette a parte.
