# Piano della tappa 5: avvisi e contenuti

Come si costruisce la [specifica della tappa 5](../spec/tappa-5-avvisi-e-contenuti.md): diciassette PR rivedibili (meno di ~500 righe scritte a mano ciascuna) in tre corsie, due revisioni critiche a metà strada, la revisione critica finale e la chiusura. Le regole di lavoro sono quelle di [`../flusso-git.md`](../flusso-git.md) e di [`../../AGENTS.md`](../../AGENTS.md).

Stato: scritto il 25/12/2026 con effort alto (regola 18). Rivisto lo stesso giorno in un thread separato (regola 10, report `handoff/tappa-5/REVISIONE-piano.md` nella cartella del progetto), con le correzioni già qui e nella specifica. Migrazioni riservate alla tappa: blocco **0080–0095** (PR 1: 0080; PR 2: 0081 e 0082; PR 3: 0083, 0084 e 0085; PR 4: 0086; PR 5: 0087; PR 6: 0088; video, se si fanno: 0089; correzioni delle revisioni: 0090–0095). Il 25/12 l'ultima su `main` è la 0068 e nessun ramo aperto usa numeri più alti; i 0070–0079 restano alle correzioni della prova della 0.3.0.

## Cosa resta della tappa 4

La tappa 4 non è chiusa: restano il codice dello sconto, "Leggi il QR", il collegamento dei clienti e la revisione finale. Toccano `app.config.ts`, `package.json`, `chiavi.ts`, `errori.ts`, la scheda cliente e forse la coda. Quindi:

- le correzioni della tappa 4 passano davanti nella coda di merge; chi lavora sulla stessa area aggiorna il branch con `main` prima di proseguire;
- la PR 4 (coda e postino) parte solo **dopo** la revisione finale della tappa 4: cambia le stesse funzioni che quella revisione rilegge;
- le PR 7 e 8 (foto) partono dopo "Leggi il QR", che cambia i testi dei permessi in `app.config.ts`;
- chi ridefinisce una funzione parte dalla sua ultima definizione su `main` il giorno della PR e la rilegge subito prima del merge.

## Cosa può partire subito

Dopo la revisione del piano, senza aspettare la fine della tappa 4:

| Pezzo            | PR  | Perché può partire                                                       |
| ---------------- | --- | ------------------------------------------------------------------------ |
| Consensi         | 1   | Solo `supabase/`, tipi generati e documentazione; la coda non c'entra    |
| Lavori e vetrina | 2   | Tabelle nuove; di esistente tocca solo la regola dei percorsi delle foto |

## Mappa delle aree

Due PR vanno in parallelo solo se non toccano la stessa area.

| Area                 | Cartelle e file                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database             | `supabase/`, `scripts/stress-*.js`, `src/lib/database.types.ts`                                                                                                                             |
| Postino e infra      | `servizi/postino/`, `infra/scripts/`, `infra/supabase/`                                                                                                                                     |
| Contenuti gestionale | `src/lib/gestionale/{lavori,vetrina,categorie,foto}.ts`, `src/components/contenuti/`, `src/app/(gestionale)/salone/{foto,vetrina}/`                                                         |
| Contenuti cliente    | `src/lib/salone/{lavori,vetrina}.ts`, `src/components/lavori/`, `src/components/vetrina/`, `src/app/{lavori,vetrina}/` (sopra il menu, come `appuntamenti/`), `src/app/(cliente)/index.tsx` |
| Avvisi gestionale    | `src/lib/gestionale/avvisi.ts`, `src/components/avvisi/`, `src/app/(gestionale)/avvisi/`                                                                                                    |
| Avvisi cliente       | `src/lib/avvisi/`, `src/app/i-tuoi-avvisi/`, `src/app/disiscrizione.tsx`, `src/app/(cliente)/profilo/notifiche.tsx`, `src/components/profilo/consenso.tsx`, `src/lib/notifiche/`            |
| Numeri e calendari   | `src/lib/gestionale/{numeri,calendari}.ts`, `src/components/numeri/`, `src/app/(gestionale)/salone/{numeri,calendari}.tsx`                                                                  |
| Prova e rilascio     | `docs/guida/prova-tappa-5.md`, `CHANGELOG.md`, `README.md`, versione in `package.json`, `app.config.ts`, `servizi/postino/package.json`                                                     |

File e funzioni condivisi, sempre in questo ordine:

| File o funzione                                                                   | PR che lo toccano, in ordine                                             |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/lib/database.types.ts`, `0006_permessi.test.sql`                             | 1 → 2 → 3 → 4 → 5 → 6 → 11 (generati o riallineati, mai fusi a mano)     |
| `0028_revisione_r1_database.test.sql` (elenco R6)                                 | ogni PR con una funzione o tabella nuova leggibile dall'API              |
| `private.esporta_miei_dati_base`                                                  | 1 → 3 → 6                                                                |
| `private.profilo_prima_di_aggiornare`, `private.crea_profilo`                     | 1                                                                        |
| `private.blocca_appuntamenti_cliente`                                             | 2 (`consenso_da`)                                                        |
| `private.percorso_foto_barbiere_valido` e policy del bucket                       | 2                                                                        |
| `prendi_lotto`, `prenota_email`, vincoli e indici di `coda_notifiche`             | 4                                                                        |
| `private.email_inviate_il`, `anteprima_chiusura`, `prendi_avvisi_inattivita`      | 4                                                                        |
| `src/lib/salone/foto.ts`                                                          | 7 (cartelle, proporzioni, larghezze fisse) → 9 → 10                      |
| `infra/scripts/controlli.sh`                                                      | 4                                                                        |
| `infra/scripts/pulizia-registro.sh`                                               | 3                                                                        |
| `infra/supabase/api/envoy/`                                                       | 6                                                                        |
| `servizi/postino/src/{testi,esiti,email,coda,ciclo,main}.ts`                      | 4                                                                        |
| `src/lib/gestionale/chiavi.ts`, `errori.ts`, `src/lib/navigazione/voci-salone.ts` | 7 → 8 → 13 → 14 → 16 → 17                                                |
| `src/app/(cliente)/index.tsx`, `src/lib/salone/copia.ts`                          | 10 → 15                                                                  |
| `src/app/(cliente)/prenota/index.tsx`                                             | 9 (barbiere già scelto)                                                  |
| `scripts/schermate.js` e il suo backend finto                                     | 7 → 8 → 9 → 10 → 12 → 13 → 15 → 14 → 16 → 17 → 11, nell'ordine di arrivo |
| `app.config.ts`, `package.json`, `package-lock.json`                              | 7 (testi dei permessi) → 11 (`expo-video`) → 19                          |
| `src/app/informativa.tsx`, `docs/guida/privacy-e-store.md`                        | 1 → 7 → 12 → 13 → 16 → 17 → 11                                           |
| `DESIGN.md`                                                                       | 9 → 13 → 15 → 16                                                         |

## Corsie e ordine

```
Corsia A (database)    1 Consensi ─▶ 2 Lavori e vetrina ─▶ 3 Motore degli avvisi ─▶ 4 Coda e postino
                                                          ▼ dopo la 4: revisione critica del database (R1)
                       ─▶ 5 Numeri ─▶ 6 Calendari
Corsia B (contenuti)   7 Foto dei lavori (dopo 2) ─▶ 8 Vetrina nel gestionale ─▶ 9 Pagine del cliente ─▶ 10 Home
Corsia C (avvisi e     12 Consenso e disiscrizione (dopo 1) ─▶ 13 Avvisi pronti (dopo 3) ─▶ 15 Campanella
 salone)               (dopo 4, 10) ─▶ 14 Avvisi scritti a mano ─▶ 16 Numeri (dopo 5) ─▶ 17 Calendari (dopo 6)
                                                          ▼ dopo la 10 e la 15: revisione critica delle schermate (R2)
                       11 Video (dopo 10 e la scelta T5-07; può uscire dalla tappa)
                       18 Revisione critica finale ─▶ correzioni ─▶ 19 Prova e chiusura (0.5.0)
```

| Thread              | PR                          | Quando parte                                                             |
| ------------------- | --------------------------- | ------------------------------------------------------------------------ |
| Database di tappa 5 | 1 → 2 → 3 → 4 → 5 → 6       | dopo la revisione del piano; la 4 dopo la revisione finale della tappa 4 |
| Contenuti           | 7 → 8 → 9 → 10 → 11         | dopo la 2                                                                |
| Avvisi e salone     | 12 → 13 → 15 → 14 → 16 → 17 | dopo la 1; la 13 aspetta la 3                                            |

Contenuti e Avvisi si incontrano solo in `chiavi.ts`, `errori.ts`, `voci-salone.ts` e nella Home: per la Home l'ordine è 10 e poi 15.

**La 15 passa davanti alla 14**: una notifica Android su un canale che il telefono non conosce non si mostra ([Expo](https://docs.expo.dev/push-notifications/sending-notifications/)), e il canale `novita` nasce con la 15. Per lo stesso motivo nessun avviso pronto si accende, neanche sul backend di prova, prima che la 15 sia unita.

## Da tenere d'occhio in ogni revisione

I cinque casi che la specifica rende possibili e che più facilmente toccano una persona vera. Ognuno ha il suo test nella PR indicata.

1. Un avviso a tutti ritarda la conferma di chi sta prenotando, o le toglie il posto tra le email del giorno (4).
2. "Non ti vediamo da 5 settimane" a chi è venuto ieri, perché la giornata non è confermata (3).
3. Un account che si elimina mentre parte l'invio ferma l'invio a tutti gli altri (3).
4. La foto pubblicata con la posizione del telefono dentro, o senza aver scelto sul permesso (2, 7).
5. Il calendario di un barbiere che non lavora più nel salone e continua a mostrare gli appuntamenti (6).

## Le PR

Per ognuna: titolo (diventa il commit su `main`), area, dipendenze, contenuto, prove. Tutte aggiornano nella stessa PR la documentazione che toccano; quelle con UI allegano gli screenshot principali (regola 6), aggiungono le schermate a `npm run schermate` su tutti i dispositivi (regola 17) e mostrano a Matteo prima e dopo dove si allontanano dalle anteprime (regola 5). Ogni PR del database lancia `db:test`, `db:controlli` e `db:stress` prima del push e scrive i tempi misurati nella descrizione. Ogni PR scrive cosa ha controllato su GDPR e store (regola 13). Firme, colonne e codici d'errore sono nella specifica: se in una PR cambiano, si corregge la specifica nella stessa PR.

### 1 · `feat(backend): conserva la storia dei consensi e ne aggiunge uno` (migrazione 0080)

- **Area:** database. **Dipende da:** niente. **Decisioni:** T5-01, T5-02, T5-05.
- `consenso_abitudini`, `cambia_consenso`, `private.registro_consensi` con il suo trigger e la riga di partenza per chi c'è già, `private.disiscrizioni`, `disiscrivi`, `profilo_prima_di_aggiornare`, `esporta_miei_dati_base`.
- **Primo passo:** cercare in `pg_proc` chi nomina `consenso_promozioni` (oggi `crea_profilo`, `profilo_prima_di_aggiornare`, le due funzioni sui metadati della registrazione, lo scarico) e verificare che la registrazione con Google e Apple scriva una riga sola.
- Test `consensi`: `ogni_cambio_una_riga`, `stesso_valore_nessuna_riga`, `origine_registrazione_app_link_salone`, `versione_del_testo_registrata`, `disiscrizione_con_l_accesso_aperto`, `disiscrizione_con_l_accesso_di_un_altro`, `il_salone_toglie_ma_non_accende`, `il_secondo_chiede_il_primo`, `spento_il_primo_si_spegne_il_secondo`, `gettone_falso_stessa_risposta`, `un_cliente_non_legge_il_registro`.
- Stress: 20 cambi insieme sullo stesso profilo (la storia finisce con il valore vero), eliminazione dell'account durante un cambio.
- Documentazione: `backend.md`, `privacy-e-store.md`, `CONTEXT.md`, informativa.

### 2 · `feat(backend): tiene lavori, prodotti e categorie` (migrazione 0081)

- **Area:** database. **Dipende da:** 1 (stessa area). **Decisioni:** F1-15, T5-08, T5-09.
- `categorie`, `lavori`, `prodotti`, le funzioni di lettura e di scrittura della specifica, `private.percorso_pubblico_valido`, policy del bucket per le due cartelle, `blocca_appuntamenti_cliente`.
- Passava le 500 righe, quindi è divisa: prima tabelle, permessi e letture (0081); poi le scritture del proprietario (migrazione 0082, PR `feat(backend): fa pubblicare lavori e prodotti al proprietario`).
- Test `contenuti`: `anon_non_legge_il_permesso`, `senza_scelta_sul_permesso_non_si_pubblica`, `barbiere_e_cliente_non_scrivono`, `percorso_fuori_cartella_rifiutato`, `richiesta_ripetuta_un_lavoro`, `categoria_usata_non_si_elimina`, `prodotto_senza_quantita_ne_pezzo_rifiutato`, `riordino_su_elenco_vecchio_rifiutato`, `lavoro_nascosto_o_categoria_spenta_non_si_vede`, `pagine_senza_doppioni_ne_buchi`. I test di oggi sulle foto dei barbieri passano senza modifiche.
- Stress: 500 lavori e 100 prodotti nei tempi; due proprietari che riordinano insieme; pubblicazione mentre si elimina la categoria; account del proprietario eliminato mentre segna un permesso (0082).
- Documentazione: `backend.md`, `CONTEXT.md` (Lavoro, Prodotto, Categoria).

### 3 · `feat(backend): sceglie a chi mandare gli avvisi e quando` (migrazioni 0083, 0084 e 0085)

- **Area:** database e pulizia notturna. **Dipende da:** 1, 2 (stessa area). **Decisioni:** T5-01, T5-03, T5-06.
- `avvisi_automatici`, `avvisi`, `avvisi_ricevuti`, `onomastici`, impostazioni, `private.destinatari_avviso`, `private.accoda_avvisi`, le funzioni della specifica, scarico dei dati, pulizia a 90 giorni.
- In questa PR il motore scrive solo `avvisi_ricevuti`; la riga in coda arriva con la 4, e con lei il passaggio a "inviato" a coda vuota e `annulla_avviso` su un avviso partito. Il postino non lo chiama ancora: niente parte per sbaglio.
- Se passa le 500 righe si divide: prima tabelle, impostazioni e funzioni del proprietario; poi destinatari e motore. L'elenco degli onomastici sono dati, in un file a parte, controllati due volte (nomi doppi, date che esistono).
- Test `avvisi`: `senza_consenso_niente`, `indirizzo_non_confermato_niente`, `ultima_visita_oltre_12_mesi_niente`, `solo_il_primo_consenso_niente_assenza`, `sotto_i_quattordici_niente`, `terzo_in_trenta_giorni_saltato`, `trenta_giorni_esatti_si_puo`, `visita_non_confermata_conta`, `finestra_di_sette_giorni`, `appuntamento_futuro_escluso`, `compleanno_del_29_febbraio`, `cambia_data_di_nascita_un_augurio_solo`, `acceso_dopo_l_ora_parte_domani`, `oltre_24_ore_non_inviato`, `anteprima_uguale_al_motore`, `nome_vuoto_senza_buchi`, `maria_teresa_prima_di_maria`, `500_saltati_non_fermano_l_invio`.
- Stress `scripts/stress-avvisi-clienti.js`: le invarianti della specifica, due motori insieme, motore contro eliminazione dell'account e contro annullamento, 8.000 clienti.
- Documentazione: `backend.md`, `CONTEXT.md`, `privacy-e-store.md`.

### 4 · `feat(notifiche): spedisce gli avvisi senza rallentare il resto` (migrazione 0086)

- **Area:** database, postino e infra. **Dipende da:** 3 e dalla revisione finale della tappa 4. **Decisioni:** T5-04, T5-05.
- **Primo passo:** ricontrollare in `pg_proc` chi legge `coda_notifiche` (il 25/12 sono una ventina di funzioni) e che cosa fa con una riga senza appuntamento, premio né giornata. **I test di oggi su coda e postino passano senza modifiche**, elenchi chiusi a parte (funzioni del ruolo `postino` nel test `0014`, permessi, R6).
- Tipo `avviso`, colonna, vincoli, indici divisi, `prendi_lotto` in due tempi e slittamento alle 9, scarti all'invio, secondo tetto in `prenota_email`, `private.email_di_servizio_il` usata anche da `anteprima_chiusura` e `prendi_avvisi_inattivita`, evento `tetto_email_avvisi`, riga in coda dal motore, chiamata ogni 5 minuti, testi, email con disiscrizione, canale, scadenza, allarme in `controlli.sh`.
- Test `avvisi_in_coda`: `prima_il_servizio_poi_gli_avvisi`, `consenso_tolto_dopo_l_accodamento`, `fermato_a_meta_sparisce_dalla_campanella`, `fermato_non_conta_nei_due`, `notifica_gia_arrivata_resta`, `in_invio_finche_la_coda_non_e_vuota`, `tetto_degli_avvisi_non_tocca_le_conferme` (con gli avvisi del giorno già spediti le conferme ne hanno ancora 60), `tetto_avvisi_pieno_nessun_allarme`, `indirizzo_non_confermato_scartato`, `tetto_a_zero_nessuna_email`, `oltre_le_21_slitta_o_scade`, `gia_letto_non_si_spedisce`. Postino: unitari su testi, `List-Unsubscribe`, caratteri speciali nell'HTML; integrazione con telefono ed email finti.
- Stress: `stress-notifiche.js` e `stress-budget-email.js` con 8.000 avvisi in mezzo; `stress-avvisi-clienti.js` con `annulla_avviso` contro l'eliminazione dell'account (senza l'ordine dei lock della specifica va in stallo: riprodotto nella revisione), contro `prendi_lotto` e contro la lettura del cliente; il tempo di `prendi_lotto` misurato prima e dopo.
- Rilascio: migrazione e postino insieme.
- Documentazione: `notifiche.md`, ADR 0005 (aggiornamento: due corsie nella stessa coda), `produzione.md` (tetto a zero finché il sito non è online, e come alzarlo), informativa.

**Dopo la 4: revisione critica del database (R1).** Thread separato su `claude-opus-5-6`, effort alto (regola 10): consensi e loro prova, destinatari, limite dei due, corse del motore, coda e tetti, permessi sui contenuti, minimizzazione. Report in `/mnt/project-files/handoff/tappa-5/REVISIONE-database.md`. Le correzioni entrano prima della 14 e della 15.

### 5 · `feat(backend): conta appuntamenti, clienti e carte per periodo` (migrazione 0087)

- **Area:** database. **Dipende da:** R1. **Decisione:** T5-10.
- `numeri_salone` e gli indici che servono, solo se la misura dice che servono.
- Test `numeri`: `confronto_a_parita_di_tempo`, `settimana_del_cambio_dell_ora`, `marzo_31_contro_febbraio`, `da_confermare_a_parte`, `cliente_collegato_contato_una_volta`, `premio_disfatto_non_conta`, `barbiere_rifiutato`, `nessun_importo_nella_risposta`; e un conteggio ingenuo, scritto in un altro modo, confrontato su 200 periodi a caso.
- Stress: tempi della specifica con 30.000 appuntamenti mentre si conferma una giornata.
- Documentazione: `backend.md`, `CONTEXT.md`.

### 6 · `feat(backend): pubblica gli appuntamenti in un calendario privato` (migrazione 0088)

- **Area:** database e gateway. **Dipende da:** 5. **Decisione:** T5-11.
- **Primo passo:** rotta dedicata `/rest/v1/rpc/calendario` nel gateway, prima di `rest-v1-protected`, senza chiave e con il log senza indirizzo. Già provata nella revisione del piano con immagini e configurazione di produzione; qui diventa un test che resta: `text/calendar`, 404 per il gettone sbagliato, le altre funzioni senza chiave ancora a 401, gettone assente dal log.
- `calendari_collegati`, le cinque funzioni, `calendario`, formato del log nel gateway, scarico dei dati, ADR 0008 (file dal database, alternative scartate).
- Test `calendari`: `gettone_mai_nel_database`, `rigenerato_il_vecchio_da_404`, `ruolo_tolto_404`, `scheda_staccata_404`, `nome_nascosto_di_partenza`, `mai_telefono_ne_cognome`, `righe_a_75_byte_con_accenti`, `virgole_e_a_capo_protetti`, `sei_calendari_rifiutato`. Il file si legge con un lettore iCalendar vero nei test di integrazione (dipendenza di solo sviluppo, versione bloccata e riletta).
- Stress: 50 letture insieme di un calendario di 12 mesi mentre si prenota.
- Documentazione: `backend.md`, `produzione.md` (log), `privacy-e-store.md`.

### 7 · `feat(salone): pubblica le foto dei lavori`

- **Area:** contenuti gestionale. **Dipende da:** 2 e "Leggi il QR" della tappa 4. **Decisioni:** F1-15, T5-08.
- `scegliFoto` e `preparaFoto` escono da `foto-barbiere.ts` in `src/lib/gestionale/foto.ts` con cartella e misura come parametri; i barbieri usano quella. `urlFoto` accetta le tre cartelle, le proporzioni vere e solo le cinque larghezze fisse. Poi `useLavoriSalone()`, `useSalvaLavoro()`, `useTogliLavoro()`; griglia, modulo, tipi di taglio; testi dei permessi di galleria e fotocamera.
- Se passa le 500 righe si divide: prima foto condivisa e griglia, poi modulo e categorie.
- Test: **nessun caricamento prima della scelta sul permesso**, nessuna scelta già fatta e pulsante che lo dice; uscita a metà che toglie il file; doppio tocco; rete persa durante il caricamento e di nuovo "Pubblica" (stessa `richiesta`, stesso file); permesso negato per sempre; foto da 48 megapixel; **la foto pubblicata non ha posizione né modello del telefono**; barbiere che apre l'indirizzo.
- Documentazione: `gestionale.md`, `privacy-e-store.md`, informativa (foto delle persone).

### 8 · `feat(salone): gestisce i prodotti in vetrina`

- **Area:** contenuti gestionale. **Dipende da:** 7. **Decisione:** T5-09.
- `useVetrinaSalone()`, `useSalvaProdotto()`, `useOrdinaProdotti()`; griglia, modulo (`campo-prezzo`), reparti, ordine con `elenco-riordinabile`; `prezzoPerUnita(centesimi: number, quantita: number, unita: Unita): string | null` in `src/lib/salone/vetrina.ts`.
- Test: `prezzoPerUnita(1400, 100, 'ml')` = "140 €/l", `(990, 75, 'g')` = "132 €/kg", a pezzo senza prezzo per unità; nessuna scelta tra quantità e pezzo (non si salva); prezzo "14", "14,5", "14.50", "0", "1.400,00"; cambio della foto con la vecchia che si cancella; riordino rifiutato e ricaricato.
- Documentazione: `gestionale.md`.

### 9 · `feat(lavori): mostra lavori e vetrina ai clienti`

- **Area:** contenuti cliente. **Dipende da:** 2 (dati finti finché la 8 non c'è).
- `useLavori(filtro)` a pagine, `useVetrina()`; `/lavori`, `/lavori/[id]`, `/vetrina`; griglia sfalsata con due elenchi già misurati (`disponiInColonne(lavori, colonne): Lavoro[][]`, la colonna più corta prende il prossimo); "Prenota con Andrea", con `/prenota?barbiere=` che arriva fino al passo 2 invece di `chiunque`.
- Titolo e descrizione delle due pagine per i motori di ricerca (`src/lib/salone/sito.ts`). `/lavori/<id>` è una rotta variabile dell'export statico: serve la stessa regola di `/appuntamenti/<id>` sul server e nelle prove.
- Se passa le 500 righe si divide: prima lavori, poi vetrina.
- Test: barbiere non più attivo o che non fa il servizio scelto (si torna a "Chiunque" e lo si dice); cambio di filtro mentre arriva una pagina; id falso o lavoro tolto; visitatore che accede e ritrova il barbiere; screen reader con tipo, barbiere e data al posto di "immagine".
- Prestazioni: scorrimento di 200 foto misurato sul sito rallentato; se l'elenco di serie non basta si valuta una libreria, con la misura prima e dopo.
- Documentazione: `home.md` diventa anche la pagina di lavori e vetrina, `prenotazione.md`, `DESIGN.md` (griglia sfalsata).

### 10 · `feat(home): aggiunge i nostri lavori e la vetrina`

- **Area:** contenuti cliente. **Dipende da:** 9.
- `useContenutiHome()`, due caroselli con sagome di caricamento, `versioneCopia` a 2 con la copia vecchia scartata senza errori.
- Test: nessun lavoro, nessun prodotto, uno solo; errore dei contenuti che non rompe il resto della Home; telefono senza rete con la copia della versione 1.
- Prestazioni: primo contenuto della Home e peso delle immagini misurati prima e dopo.
- Documentazione: `home.md`.

### 12 · `feat(profilo): chiede il secondo consenso e fa smettere dalle email`

- **Area:** avvisi cliente. **Dipende da:** 1. **Decisioni:** T5-01, T5-05.
- Seconda riga in `/profilo/notifiche`, `src/lib/consensi/testi.ts` con le versioni, `cambia_consenso` per tutti e due gli interruttori e versione nei metadati della registrazione, **`cambia_consenso` con la spunta mostrata appena il codice dell'email è confermato** (chi ha registrato prima quell'indirizzo può averla accesa al posto suo: revisione della PR 1), pagina `/disiscrizione` del sito, testi nell'informativa (compresi nome per l'onomastico e 12 mesi).
- Test: indirizzo registrato da un altro con la spunta accesa, poi dal titolare senza (dopo il codice è spenta); spegnere la prima con la seconda accesa; disiscriversi con l'accesso aperto sul sito; rete persa a metà (l'interruttore torna dov'era); pagina senza gettone; **aprire la pagina non chiama il server**; doppio tocco; pagina esclusa dai motori di ricerca.
- Documentazione: `notifiche.md`, `privacy-e-store.md`.

### 13 · `feat(avvisi): accende e cambia gli avvisi pronti`

- **Area:** avvisi gestionale. **Dipende da:** 3, 12.
- La scheda diventa la cartella `src/app/(gestionale)/avvisi/`; `useAvvisiSalone()`, `useSalvaAvvisoAutomatico()`; elenco, modulo, anteprima "Come lo vede il cliente" (la stessa funzione di resa del segnaposto del database, con un test che confronta le due).
- Test: acceso dopo l'ora di oggi (dice "da domani"); testo al limite; versione vecchia; barbiere che apre l'indirizzo; uscita con modifiche.
- Documentazione: `gestionale.md`, `DESIGN.md` (anteprima del messaggio).

### 14 · `feat(avvisi): programma un avviso ai clienti`

- **Area:** avvisi gestionale. **Dipende da:** 13, 15, R1. **Decisioni:** T5-03, T5-04.
- `useAnteprimaAvviso(scelte)` (attesa di 300 ms, risposte vecchie scartate), `useSalvaAvviso()`, `useAnnullaAvviso()`; modulo, riepilogo, "Invia adesso" con i cinque minuti.
- Test: zero destinatari; tutti al limite; doppio tocco su Invia (un avviso solo); annullato nell'istante in cui parte; ora fuori dalle 9–20:30; data passata; email spenta dal tetto a zero con la riga che lo spiega; due proprietari.
- Documentazione: `gestionale.md`, `notifiche.md`.

### 15 · `feat(avvisi): mostra gli avvisi al cliente`

- **Area:** avvisi cliente e Home. **Dipende da:** 4, 10, R1. **Decisione:** T5-06.
- `useMieiAvvisi()` (una lettura sola per campanella ed elenco), `/i-tuoi-avvisi` e il dettaglio, campanella in Home, tipo `avviso` in `datiNotifica` e `percorsoDellaNotifica`, canale Android `novita` ("Offerte e novità"). `/i-tuoi-avvisi/<id>` è una rotta variabile: stessa regola sul server di `/appuntamenti/<id>`.
- Test: avviso arrivato mentre si legge l'elenco (resta da leggere); avviso di un altro account; sconto scaduto con l'ora del telefono sbagliata (vale quella del server); app chiusa; tipo sconosciuto su un'app vecchia; notifica su un'app senza il canale (non si mostra: resta nella campanella); uscita dall'account che svuota l'elenco.
- Documentazione: `notifiche.md`, `home.md`, `DESIGN.md` (campanella).

**Dopo la 10 e la 15: revisione critica delle schermate (R2).** Thread separato, stesso modello ed effort: pubblicazione in meno di un minuto, griglia e Home su ogni dispositivo, testi, accessibilità, flusso completo di un avviso su due telefoni, disiscrizione; e il database arrivato dopo la R1 (5, 6). Report in `REVISIONE-schermate.md`. Poi un punto di prova facoltativo per Matteo.

### 16 · `feat(salone): mostra i numeri del salone`

- **Area:** numeri e calendari. **Dipende da:** 5. **Decisione:** T5-10.
- `useNumeriSalone(periodo, giorno)`, "Tessera numero", "Barra di confronto", `segmenti` e frecce, collegamento alla fine giornata.
- Test: periodo vuoto; meno di 20 appuntamenti; primo trimestre di uso; frecce veloci (vince l'ultima); nomi di servizi lunghissimi; barre lette dallo screen reader; nessuna freccia oltre oggi e prima del primo appuntamento.
- Documentazione: `gestionale.md`, `DESIGN.md`.

### 17 · `feat(salone): collega l'agenda al calendario del telefono`

- **Area:** numeri e calendari. **Dipende da:** 6. **Decisioni:** F1-08, T5-11.
- `useCalendari()`, creazione, copia, apertura di Google, Apple (`webcal://`) e Outlook, rigenera, scollega.
- Test: indirizzo che non si rivede dopo l'uscita dalla schermata; appunti negati; nessun calendario installato; barbiere senza scheda; il testo che avvisa prima di accendere il nome.
- Prova a mano con un account Google e un iPhone veri, con il backend di prova raggiungibile da fuori: senza, si segna rimandata alla tappa 6, come le prove sui telefoni.
- Documentazione: `gestionale.md`, `privacy-e-store.md`, informativa dello staff.

### 11 · `feat(lavori): aggiunge i video brevi` (migrazione 0089, separabile)

- **Area:** contenuti. **Dipende da:** 10 e dalla scelta T5-07. Il numero resta 11 perché chiude la corsia dei contenuti, ma è l'ultima a partire.
- **Primo passo, una prova da buttare:** un video di 30 secondi da iPhone e uno da Android economico, scelti, preparati, caricati e rivisti sui due telefoni e sul sito. Si misurano peso, attesa e formato. Se un video di Android non si vede su iPhone o sul sito, la PR si ferma e si torna da Matteo con quello che si è visto.
- Bucket `salone-video` (50 MB), `expo-video`, copertina, durata e peso controllati prima del caricamento, avanzamento, posizione e audio tolti dal file (`togliDatiVideo(file)`, funzione pura provata su file veri), riproduzione solo con un tocco e senza audio.
- Test: 30,4 secondi, file enorme, caricamento interrotto e ripreso da capo, nessun `RECORD_AUDIO` nel manifest, nessuna posizione nel file pubblicato, "riduci movimento", dati del telefono risparmiati (parte solo se si tocca).
- Se la tappa è pronta e questa no, la 0.5.0 esce senza e la PR passa alla tappa dopo.

### 18 · Revisione critica finale della tappa (regola 10)

- Thread separato su `claude-opus-5-6`, effort alto, prima della prova di Matteo: verifica totale della regola 15 con il backend vero, prestazioni della 16, dispositivi della 17, compliance della 13, documentazione. Attenzione particolare a: nessuna strada che scriva a chi non ha il consenso, nessun terzo avviso in 30 giorni, messaggi di servizio invariati, colonne del permesso mai pubbliche, gettoni mai nei log.
- Report in `/mnt/project-files/handoff/tappa-5/REVISIONE-finale.md`; correzioni con PR normali.

### 19 · `chore(versione): 0.5.0, chiusura della tappa 5`

- **Area:** prova e rilascio. **Dipende da:** 18 e correzioni.
- `docs/guida/prova-tappa-5.md`: tre account, due dispositivi; consensi accesi e spenti, compleanno di oggi, avviso inviato e fermato, terzo avviso saltato, disiscrizione, lavoro e prodotto pubblicati con il cronometro, prenotazione da un lavoro, numeri confrontati con l'agenda, calendario collegato e spento.
- Screenshot in `docs/guida/immagini/tappa-5/` e allegati a Matteo; versione, `CHANGELOG.md`, README, tabella delle versioni, decisioni chiuse, handoff.

## Dalla specifica alle PR

| Parte della specifica                      | PR                         |
| ------------------------------------------ | -------------------------- |
| Consensi, storia, disiscrizione            | 1, 12                      |
| Destinatari, limite, orari, avvisi pronti  | 3, 13                      |
| Avvisi scritti a mano, anteprima           | 3, 14                      |
| Canali, tetto delle email, precedenza      | 4                          |
| Campanella, notifica, sconto di compleanno | 3, 15                      |
| Lavori e permesso di chi compare           | 2, 7, 9                    |
| Vetrina e prezzo per unità                 | 2, 8, 9                    |
| Sezioni in Home                            | 10                         |
| Video                                      | 11                         |
| Numeri                                     | 5, 16                      |
| Calendari                                  | 6, 17                      |
| Compliance e informativa                   | 1, 3, 4, 7, 12, 16, 17, 18 |

## Cosa serve da fuori

| Serve                                                                     | Per                                  | Chi                                                                 |
| ------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| Fine della tappa 4 (revisione finale)                                     | 4                                    | thread della tappa 4                                                |
| Dove vive il sito, e se i file passano da Cloudflare                      | 11, email degli avvisi               | tappa 6 (T5-07); non blocca il resto                                |
| Testi degli avvisi pronti come li direbbe Luigi                           | niente: si parte da testi nostri     | Luigi, quando capita                                                |
| Foto vere di lavori e prodotti                                            | prova più credibile, tappa 6 (F1-10) | Luigi                                                               |
| Foglio per il permesso delle foto, prezzo per unità, sconto di compleanno | pubblicazione, tappa 6               | chi segue privacy e contabilità del salone; non blocca questa tappa |
| Account Google e iPhone per provare i calendari                           | 17                                   | come nelle tappe prima; senza, vale il lettore iCalendar nei test   |

## Rischi

| Rischio                                                                              | Cosa si fa                                                                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Un avviso arriva a chi non lo vuole                                                  | Consenso controllato due volte (scelta e invio), invariante nello stress, attenzione della R1           |
| Le conferme rallentano o non partono                                                 | Messaggi di servizio sempre primi, indici divisi, test di oggi intoccabili (4)                          |
| L'account email sospeso per una segnalazione di spam, e con lui i codici di accesso  | Email degli avvisi spente finché il sito non è online, tetto basso, solo a chi non ha notifiche (T5-04) |
| La coda cambia mentre la tappa 4 si chiude                                           | La 4 aspetta la revisione finale della tappa 4                                                          |
| Foto pubblicata senza permesso                                                       | Scelta obbligatoria senza valore di partenza, vincolo nel database, rimozione in due tocchi             |
| Il file `.ics` funziona con il gateway ma non con il tunnel o con un calendario vero | Gateway già provato; il resto si prova nella 17, o nella tappa 6 con il backend raggiungibile da fuori  |
| Google Calendar aggiorna tardi e un barbiere si fida                                 | Testo onesto nella schermata; l'agenda dell'app resta quella vera                                       |
| I numeri sembrano sbagliati finché non si confermano le giornate                     | "Da confermare" a parte con il collegamento; confronto con un conteggio ingenuo nei test                |
| Video pesanti, formati diversi, regole di Cloudflare                                 | PR separabile, prova da buttare prima, colonna `tipo` già pronta                                        |
| Griglia a scatti sui telefoni economici                                              | Misure dal database, miniature della larghezza giusta, misura nella 9                                   |

## Da ricordare per la tappa 6

- Alzare `email_promozionali_al_giorno` da 0 a 10 quando sito e disiscrizione sono raggiungibili, e provarla da una casella Gmail e da una iCloud.
- Informativa e termini: secondo consenso, storia dei consensi, avvisi ricevuti, foto delle persone, calendari esterni.
- Schede degli store: su App Store lo scopo "pubblicità o marketing dello sviluppatore" per email, nome e ID del dispositivo, e l'equivalente nella "Sicurezza dei dati" di Google Play; gli avvisi promozionali sono facoltativi e si spengono dall'app; foto caricate solo dal salone. Rileggere le regole di Google Play sulle notifiche promozionali.
- Testi e orari degli avvisi pronti riletti da Luigi prima di accenderli.
- La revisione di Matteo di tutta l'app, prima dell'invio agli store: è nella [mappa delle tappe](README.md#tappa-6-passaggio-obbligatorio-prima-dellinvio).
