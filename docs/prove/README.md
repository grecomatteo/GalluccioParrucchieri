# Come si provano le versioni

Ogni versione (0.N.0, una per tappa) si prova prima di passare alla successiva, sempre nello stesso modo. Questa pagina spiega il metodo; il copione da dare alla chat che fa le prove è [sessione-di-prova.md](sessione-di-prova.md).

## Chi fa cosa

| Chi                                                    | Cosa fa                                                                                                                                                                                             |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Chat di prova** (Claude Code sul computer di Matteo) | segue il copione: prepara il computer, lancia i controlli automatici, prova l'app nel browser contro il backend locale vero, guida Matteo nelle prove a mano, scrive il report. Non corregge niente |
| **Matteo**                                             | avvia la chat, fa le poche prove a mano (telefono, sensazione, gusto), manda il report nel thread delle prove del progetto                                                                          |
| **Thread delle prove** (nel progetto)                  | legge il report, corregge i problemi con PR normali (test, revisione, documentazione), aggiorna copione e guida di prova con le prove che mancavano, chiede a Matteo solo le decisioni di prodotto  |

La chat di prova non tocca il codice per due motivi: le correzioni devono passare da test, revisione e coda di merge come tutto il resto, e una chat sul computer che cambia file mentre i thread del progetto lavorano sulla stessa area creerebbe conflitti.

## Il ciclo

1. **Sessione di prova**: la chat segue [il copione](sessione-di-prova.md) sulla guida di prova della tappa (`docs/guida/prova-tappa-N.md`) e scrive `REPORT-<versione>-<data>.md`.
2. **Smistamento**: il thread delle prove legge il report, conferma ogni problema (riproducendolo), lo classifica e decide l'ordine. Bloccanti e Gravi si correggono prima di andare avanti; Medi e Piccoli si raggruppano in poche PR; le Idee che cambiano il prodotto diventano una domanda a Matteo o una voce in [decisioni aperte](../decisioni-aperte.md).
3. **Correzioni**: una PR per problema o per gruppo di problemi simili, ognuna con il test che avrebbe trovato il problema (così non torna più) e la documentazione aggiornata. Nella descrizione della PR c'è il codice del problema (per esempio `0.2.0-P3`).
4. **Riprova**: una sessione più corta con lo stesso copione, solo sulle prove fallite più un giro completo della prenotazione per essere sicuri di non aver rotto altro. Il report della riprova dice per ogni problema: risolto, non risolto, peggiorato.
5. **Chiusura**: quando non restano Bloccanti né Gravi, la versione è provata. I report vanno in [report/](report/) e il copione si aggiorna con quello che è servito.

## Gravità

| Gravità       | Quando                                                                                  | Cosa succede                                |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------------------------- |
| **Bloccante** | l'app non si usa, si perdono dati, si vedono o si cambiano i dati di un altro cliente   | si corregge subito, prima di tutto il resto |
| **Grave**     | una funzione non va (non si prenota, non si sposta, un errore senza via d'uscita)       | si corregge prima di chiudere la versione   |
| **Medio**     | funziona ma male: lento, confonde, un messaggio sbagliato, rotto su un solo dispositivo | si corregge nella versione, raggruppato     |
| **Piccolo**   | estetica, testi, allineamenti                                                           | si corregge raggruppato                     |
| **Idea**      | non è un errore, è un suggerimento                                                      | domanda a Matteo o decisione aperta         |

## Dove si prova

Oggi **sul computer**, con il backend locale in Docker: è l'unico posto pronto, si azzera in un comando e permette anche le prove distruttive. Sempre in una cartella dedicata, `Documenti\GalluccioParrucchieri-TEST`, separata da quella in cui si lavora: la crea la chat di prova la prima volta, e da lì si aggiorna con `git pull`. Il database in Docker invece è uno solo per tutto il computer: la sessione di prova lo azzera, dopo averlo chiesto. Quando ci saranno la VPS e una build di sviluppo (decisioni VPS-01, VPS-02, ST-07), il copione avrà altre due parti:

- **telefono vero con la build di sviluppo**: notifiche, calendario, tastiera vera, velocità su un Android economico (la misura che conta per la regola di velocità del progetto);
- **server di prova**: la stessa sessione contro il backend sulla VPS, con email vere, prima di ogni uscita sugli store.

## Cosa resta nella repo

- [prompt-iniziale.md](prompt-iniziale.md): il testo da incollare nella chat di prova per partire, con il contesto e l'elenco dei file da allegare.
- [sessione-di-prova.md](sessione-di-prova.md): il copione, uguale per ogni versione.
- `docs/guida/prova-tappa-N.md`: cosa provare in quella versione e cosa deve succedere.
- [report/](report/): i report ricevuti, uno per sessione, con le schermate più utili.
- Sul computer, in `prove-locali/` (ignorata da git): script, schermate e diario di ogni sessione.
