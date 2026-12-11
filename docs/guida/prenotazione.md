# Prenotazione e appuntamenti (lato app)

Come l'app legge gli orari liberi, prenota, sposta e disdice. Le regole vere stanno nel database ([backend](backend.md#appuntamenti) e [orari liberi](backend.md#orari-liberi-orari_liberi-primi_posti_liberi-migrazione-0020)): l'app mostra ciò che il server dice e non ha una seconda copia delle regole. Cosa deve fare la tappa è nella [specifica](../spec/tappa-2-prenotazione.md).

Stato: livello dati pronto (PR 5 del [piano](../piano/tappa-2-prenotazione.md)); le schermate arrivano con le PR 6–9.

## Dove sta il codice

| File                               | Cosa fa                                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/prenotazione/catalogo.ts` | servizi attivi, coppie barbiere-servizio, regole del salone mostrate dall'app, prezzo "22,00 €"                                |
| `src/lib/prenotazione/orari.ts`    | `orari_liberi` e `primi_posti_liberi`, date del calendario del salone, raggruppamento per giorno e mattina/pomeriggio          |
| `src/lib/prenotazione/prenota.ts`  | la prenotazione (insert) e "Chiunque" con il passaggio al barbiere successivo                                                  |
| `src/lib/prenotazione/errori.ts`   | ogni rifiuto del server tradotto in titolo, testo e azione della schermata                                                     |
| `src/lib/prenotazione/index.ts`    | hook di TanStack Query: `useServizi`, `useBarbieriServizi`, `useRegole`, `useOrariLiberi`, `usePrimiPostiLiberi`, `usePrenota` |
| `src/lib/appuntamenti/lettura.ts`  | `miei_appuntamenti`, prossimi e passati, limite per spostare o disdire, servizio già prenotato                                 |
| `src/lib/appuntamenti/azioni.ts`   | disdetta (`annulla_appuntamento`) e spostamento (`sposta_appuntamento`)                                                        |
| `src/lib/appuntamenti/index.ts`    | `useMieiAppuntamenti`, `useAnnulla`, `useSposta` e l'invalidazione dopo ogni cambio                                            |

## Dati e cache

| Chiave                                                            | Dato                                       | Personale |
| ----------------------------------------------------------------- | ------------------------------------------ | --------- |
| `['salone', 'servizi']`                                           | servizi attivi in ordine                   | no        |
| `['salone', 'barbieri-servizi']`                                  | chi fa cosa (tabella piccola, letta tutta) | no        |
| `['salone', 'regole']`                                            | fuso, giorni prenotabili, ore del limite   | no        |
| `['prenotazione', 'orari', idUtente, servizio, barbiere, ignora]` | orari liberi a blocchi di 14 giorni        | sì        |
| `['prenotazione', 'primi', idUtente, servizio, barbiere, ignora]` | primo posto libero per barbiere            | sì        |
| `['appuntamenti', 'miei', idUtente]`                              | tutti gli appuntamenti del cliente         | sì        |

Gli orari liberi sono personali perché il server toglie anche quelli che si sovrappongono a un appuntamento del cliente stesso: per questo hanno l'account nella chiave, come ogni dato personale ([architettura](architettura.md#livello-dati)). "Chiunque" usa `chiunque` al posto dell'id del barbiere.

**Dopo ogni cambio** (prenotazione, spostamento, disdetta, anche se il server rifiuta) si invalidano `['appuntamenti']`, che comprende la card della Home (`['appuntamenti', 'prossimo', idUtente]`), e `['prenotazione']`: l'orario preso sparisce, quello lasciato torna libero. Un rifiuto rilegge lo stesso perché vuol dire che i dati sullo schermo erano vecchi.

**Orari a blocchi.** `useOrariLiberi` è una lettura a pagine: la prima chiede 14 giorni da "oggi" del server (senza `dal`, così un telefono con la data sbagliata non sbaglia il primo blocco), le successive partono 14 giorni dopo, nel calendario del salone, fino ai giorni prenotabili. Due blocchi che si toccano non danno orari doppi (`orariDellePagine`). Con `aggiorna: true` gli orari e i primi posti si rileggono ogni 60 secondi, e comunque al ritorno in primo piano (regola del livello dati).

## Date, ore e fuso

Tutto è nel fuso del salone (`impostazioni_salone.fuso_orario`), mai in quello del telefono: un cliente in viaggio vede le ore del salone. Le date del calendario si scrivono `AAAA-MM-GG` e si sommano a mezzogiorno UTC, così il cambio dell'ora non sposta il giorno. "Mattina" vale fino alle 13:00 locali escluse (valore dell'app, non del salone: è solo un raggruppamento visivo). Nella notte del cambio all'ora solare due istanti con la stessa ora locale restano orari distinti, ma il server non li genera (backend, "Ora legale").

I test girano anche con il fuso del processo cambiato (`Pacific/Auckland`), ma su Node e non sul motore dell'app: la prova sul telefono in un altro fuso si fa sulla build Android (specifica, R-21).

## Prenotare

`prenota` fa un insert con barbiere, servizio e solo l'inizio (`[inizio,)`): fine, prezzo, stato e cliente li scrive il trigger, che controlla anche ogni regola. Il prezzo non si manda.

**"Chiunque" con un orario scelto.** La griglia di "Chiunque" sa quali barbieri sono liberi a ogni ora, nell'ordine del salone. `prenotaConChiunque` prova il primo; se gli viene preso nel frattempo (`23P01` sul vincolo `niente_sovrapposizioni`) prova il successivo. Con ogni altro errore si ferma: il `23P01` sul vincolo del cliente (`niente_sovrapposizioni_cliente`, un suo altro appuntamento a quell'ora), il limite contro gli abusi o la rete darebbero lo stesso risultato con qualunque barbiere (R-01).

## Errori

`erroreDiPrenotazione(errore)` restituisce titolo, testo e **azione** della schermata; il codice del server resta fuori dallo schermo.

| Azione             | Quando                                                                                                                                | Cosa fa la schermata                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `orario_preso`     | `23P01` del barbiere, `fuori_orario`, `chiuso`, `troppo_presto`, `nel_passato`, `orario_non_valido`, `troppo_avanti`, `stesso_orario` | pannello, orari ricaricati, si resta al passo 2 con lo stesso barbiere |
| `tuo_appuntamento` | `23P01` del cliente, `gia_prenotato`                                                                                                  | "Vedi l'appuntamento"                                                  |
| `contatti`         | `oltre_limite`, `troppe_modifiche`                                                                                                    | "Chiama" e "Scrivi su WhatsApp"                                        |
| `ricarica`         | `non_trovato`, `non_annullabile`, `appuntamento_cambiato`, `parametri_non_validi`                                                     | si rileggono i dati                                                    |
| `scegli_di_nuovo`  | `servizio_non_disponibile`                                                                                                            | si torna a scegliere servizio o barbiere                               |
| `rete`, `generico` | rete assente o lenta, codice sconosciuto                                                                                              | messaggio con "Riprova"                                                |

Il vincolo di un `23P01` si riconosce dal nome nel messaggio (o nei dettagli). Un codice nuovo del server, finché non è in questa tabella, dà il messaggio generico: chi aggiunge un hint nel database lo aggiunge qui e nei test.

## Appuntamenti del cliente

`miei_appuntamenti()` dà anche servizi e barbieri disattivati (con il nome e `attivo: false`) e `modificabile_fino`, il limite deciso dal server: l'app non calcola il limite da sola (`modificabile(a)` confronta solo con quell'istante). Una riga con date illeggibili si scarta; se nessuna si legge è un guasto e la schermata mostra l'errore.

- **Prossimi**: `prenotato` e non ancora finiti (anche quello in corso), dal più vicino.
- **Passati**: tutti gli altri, dal più recente. Gli annullati con motivo `spostato` non compaiono: al loro posto c'è il nuovo, con `spostato: true`.
- **Servizio già prenotato** (`prenotatiPerServizio`): il primo appuntamento futuro per servizio, per il passo 1 ("Ne hai già uno: gio 10 · 17:30").

## Come si prova

`npm test` lancia i test con il client Supabase finto (`src/aiuti-test/client-supabase-finto.ts`, che risponde anche alle funzioni con la chiave `rpc:nome`): richieste mandate, fuso del salone diverso dal telefono, mezzanotte, cambio dell'ora, nessun orario, rete assente, i due `23P01`, ogni hint e uno sconosciuto, "Chiunque" con il barbiere preso, il limite del server, prossimi e passati, le pagine degli orari e l'invalidazione dopo la prenotazione.
