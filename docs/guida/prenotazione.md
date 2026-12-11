# Prenotazione e appuntamenti (lato app)

Come l'app legge gli orari liberi, prenota, sposta e disdice. Le regole vere stanno nel database ([backend](backend.md#appuntamenti) e [orari liberi](backend.md#orari-liberi-orari_liberi-primi_posti_liberi-migrazione-0020)): l'app mostra ciò che il server dice e non ha una seconda copia delle regole. Cosa deve fare la tappa è nella [specifica](../spec/tappa-2-prenotazione.md).

Stato: livello dati (PR 5 del [piano](../piano/tappa-2-prenotazione.md)) e passi 1 e 2 (PR 6) pronti; conferma, appuntamenti, spostamento e notifiche arrivano con le PR 7–11.

## Dove sta il codice

| File                                | Cosa fa                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/prenotazione/catalogo.ts`  | servizi attivi, coppie barbiere-servizio, regole del salone mostrate dall'app, prezzo "22,00 €"                                |
| `src/lib/prenotazione/orari.ts`     | `orari_liberi` e `primi_posti_liberi`, date del calendario del salone, raggruppamento per giorno e mattina/pomeriggio          |
| `src/lib/prenotazione/prenota.ts`   | la prenotazione (insert) e "Chiunque" con il passaggio al barbiere successivo                                                  |
| `src/lib/prenotazione/errori.ts`    | ogni rifiuto del server tradotto in titolo, testo e azione della schermata                                                     |
| `src/lib/prenotazione/index.ts`     | hook di TanStack Query: `useServizi`, `useBarbieriServizi`, `useRegole`, `useOrariLiberi`, `usePrimiPostiLiberi`, `usePrenota` |
| `src/lib/prenotazione/testi.ts`     | "Oggi · 18:15", "domani alle 9:30", "Gio 10 · 17:30" e le etichette per lo screen reader, nel fuso del salone                  |
| `src/lib/prenotazione/parametri.ts` | controllo dei parametri delle rotte: solo uuid o `chiunque`                                                                    |
| `src/components/prenotazione/`      | le schermate dei passi: `SchermataPasso`, `PassoServizio`, `PassoOrario`, `PannelloErrore`                                     |
| `src/app/(cliente)/prenota/`        | le rotte: `index.tsx` (passo 1, `/prenota`) e `orario.tsx` (passo 2, `/prenota/orario`)                                        |
| `src/lib/appuntamenti/lettura.ts`   | `miei_appuntamenti`, prossimi e passati, limite per spostare o disdire, servizio già prenotato                                 |
| `src/lib/appuntamenti/azioni.ts`    | disdetta (`annulla_appuntamento`) e spostamento (`sposta_appuntamento`)                                                        |
| `src/lib/appuntamenti/index.ts`     | `useMieiAppuntamenti`, `useAnnulla`, `useSposta` e l'invalidazione dopo ogni cambio                                            |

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

**Dopo ogni cambio** (prenotazione, spostamento, disdetta, anche se il server rifiuta) si invalidano `['appuntamenti']`, che comprende la card della Home (`['appuntamenti', 'prossimo', idUtente]`), e `['prenotazione']`: l'orario preso sparisce, quello lasciato torna libero. Un rifiuto rilegge lo stesso perché vuol dire che i dati sullo schermo erano vecchi. Le riletture partono senza essere aspettate: l'esito arriva subito alla schermata. Dopo uno **spostamento** riuscito le letture fatte "ignorando" il vecchio appuntamento si tolgono prima di rileggere: ora è annullato e il server le rifiuterebbe con `non_trovato`.

**Orari a blocchi.** `useOrariLiberi` è una lettura a pagine. La prima chiede 14 giorni senza `dal`, così il server usa il suo "oggi", giusto anche se il telefono ha l'ora sbagliata. Le successive contano i giorni del calendario del salone con l'**ora del server** (`src/lib/orologio.ts`: ogni risposta di Auth e del database porta l'intestazione `Date` e l'app tiene lo scarto; sul sito il browser non la mostra e vale l'ora del computer) e si sovrappongono di un giorno alla pagina prima, così uno scarto residuo non fa mai sparire un giorno; i doppioni li toglie `orariDellePagine`. Si va avanti fino ai giorni prenotabili; un blocco che il server rifiuta (`parametri_non_validi`, per esempio per una data prima del suo oggi) chiude la lettura invece di dare errore. Con `aggiorna: true` orari e primi posti si rileggono ogni 60 secondi finché le pagine lette sono al massimo 3 (oltre, ogni giro costerebbe una chiamata per pagina), e comunque al ritorno in primo piano e dopo ogni cambio.

**Nuovi tentativi.** Le letture di questa pagina riprovano due volte solo per rete e server occupato (`riprovaSeServe`): un rifiuto del database (`P0001`, `42501`, `23P01`) o un token scaduto (`PGRST301`, `PGRST303`) darebbe lo stesso esito e si mostra subito.

## Date, ore e fuso

Tutto è nel fuso del salone (`impostazioni_salone.fuso_orario`), mai in quello del telefono: un cliente in viaggio vede le ore del salone. Le date del calendario si scrivono `AAAA-MM-GG` e si sommano a mezzogiorno UTC, così il cambio dell'ora non sposta il giorno. "Mattina" vale fino alle 13:00 locali escluse (valore dell'app, non del salone: è solo un raggruppamento visivo). Nella notte del cambio all'ora solare due istanti con la stessa ora locale restano orari distinti, ma il server non li genera (backend, "Ora legale").

I test girano anche con il fuso del processo cambiato (`Pacific/Auckland`), ma su Node e non sul motore dell'app: la prova sul telefono in un altro fuso si fa sulla build Android (specifica, R-21).

## Prenotare

`prenota` fa un insert con barbiere, servizio e solo l'inizio (`[inizio,)`): fine, prezzo, stato e cliente li scrive il trigger, che controlla anche ogni regola. Il prezzo non si manda.

**"Chiunque" con un orario scelto.** La griglia di "Chiunque" sa quali barbieri sono liberi a ogni ora, nell'ordine del salone. `prenotaConChiunque` prova il primo; se gli viene preso nel frattempo (`23P01` sul vincolo `niente_sovrapposizioni`) prova il successivo, ma solo se il messaggio nomina proprio quel vincolo: un `23P01` senza nome non si indovina. Con ogni altro errore si ferma: il `23P01` sul vincolo del cliente (`niente_sovrapposizioni_cliente`, un suo altro appuntamento a quell'ora), il limite contro gli abusi o la rete darebbero lo stesso risultato con qualunque barbiere (R-01).

## Le schermate (passi 1 e 2)

La scheda Prenota è una pila (`src/app/(cliente)/prenota/_layout.tsx`). Le rotte leggono i parametri e li passano alle schermate di `src/components/prenotazione/`, che si provano con RNTL senza il router vero. Sul telefono, dentro la scheda Prenota il menu in basso non c'è: al suo posto il piede del passo ("Continua" o la barra di riepilogo), e si esce con la freccia della testata (come nelle schermate 10–12). Da 900 punti resta la barra in alto.

**Parametri.** Lo stato tra i passi viaggia nell'indirizzo, solo come identificativi: `/prenota?servizio=…` e `/prenota/orario?servizio=…&barbiere=…|chiunque`. `parametroId` accetta solo un uuid o `chiunque`; il resto vale "assente". Poi si controlla con i dati: un servizio che non esiste, è spento o non ha barbieri riporta al passo 1 (`router.replace('/prenota')`); un barbiere che non fa il servizio vale "Chiunque". Mai una pagina di errore per un indirizzo sbagliato o manomesso.

**Passo 1, "Cosa facciamo?"** (`PassoServizio`). I servizi attivi che almeno un barbiere fa, in un `GruppoScelte` di `RigaSelezionabile`; "Continua · 22€" si accende con la scelta e porta al passo 2 con "Chiunque". Un servizio con un appuntamento futuro del cliente (`prenotatiPerServizio`) mostra "Ne hai già uno: Gio 10 · 17:30" e apre un pannello che lo spiega (il collegamento all'appuntamento arriva con la PR 8). Se gli appuntamenti non si leggono, i servizi restano sceglibili: il server rifiuta comunque con `gia_prenotato`. Skeleton delle righe durante la lettura, "Riprova" se fallisce, frase per il caso senza servizi.

**Passo 2, "Con chi, quando?"** (`PassoOrario`). In alto i barbieri del servizio, con "Chiunque" per primo (cambiare barbiere aggiorna il parametro con `router.setParams` e toglie la scelta).

- Con un barbiere: la card "Primo posto libero" (`primi_posti_liberi`), la striscia dei giorni con almeno un orario (`FlatList` orizzontale: arrivati in fondo legge il blocco successivo di 14 giorni; se il primo blocco è vuoto passa da solo al successivo), sopra il mese e "6 posti liberi giovedì", poi gli orari del giorno in mattina e pomeriggio, tre per riga. Senza posti nei giorni prenotabili: "Nessun posto libero nei prossimi 60 giorni" e "Prova con Chiunque".
- Con "Chiunque": "I primi posti liberi" (uno per barbiere, in ordine di tempo) con "Prendilo", e "Scegli tu giorno e ora" che apre la striscia e gli orari di tutti i barbieri (con "Torna ai primi posti liberi"). Un orario della griglia porta con sé i barbieri liberi a quell'ora, nell'ordine del salone, per `prenotaConChiunque`.
- "Prendilo" e il tocco su un orario **scelgono** l'orario, non prenotano: la barra di riepilogo in basso lo mostra ("Gio 10 · 17:30", "Sfumatura · Luigi · 40 min") e "Conferma" fa l'inserimento.
- Gli orari si rileggono ogni 60 secondi finché il passo è in vista (`useIsFocused`) e al ritorno in primo piano. Una rilettura che fallisce (rete assente) lascia gli orari che ci sono e aggiunge "Orari non aggiornati: controlla la connessione"; l'errore a tutta sezione compare solo se un dato manca del tutto (vale anche per servizi, barbieri e regole).
- Se dopo una rilettura l'orario scelto non è più libero, la scelta si toglie e l'avviso prende il posto della barra in basso (dove il cliente sta guardando), letto anche dallo screen reader; non torna da sola se l'orario si libera di nuovo. Un posto preso da "I primi posti liberi" resta valido finché il primo posto di quel barbiere non è più tardi.
- Mentre "Conferma" è in corso la scelta resta ferma (barbiere e orari non rispondono); toccare il barbiere già scelto non cancella l'orario. La striscia dei giorni scorre da sola fino al giorno aperto, anche quando lo sceglie "Prendilo".
- **Conferma** non manda mai due richieste: il pulsante va in caricamento e un blocco in memoria ignora i tocchi finché il server non risponde; dopo un successo il blocco resta. Riuscita, la pila di Prenota torna al passo 1 e per ora si va alla Home, che mostra il nuovo prossimo appuntamento (la schermata di conferma, passo 3, arriva con la PR 7). Un rifiuto apre `PannelloErrore` con l'azione della tabella qui sotto.

**Risposta persa.** Se l'inserimento arriva al server ma la risposta si perde, l'app vede un errore di rete e, al "Riprova", il server rifiuterebbe con `gia_prenotato` o con la sovrapposizione del cliente. Per questo `usePrenota`, dopo un errore di rete, sconosciuto o "tuo appuntamento", rilegge gli appuntamenti del cliente (`prenotazioneRegistrata`): se ce n'è uno prenotato con lo stesso servizio e lo stesso inizio, è un successo. Se anche quella lettura fallisce resta l'errore.

**Non ancora fatto** (dalla revisione della PR 6): il riepilogo laterale da 900 punti di `DESIGN.md` (su schermo largo per ora c'è la barra in basso, nella colonna di lettura) e la prova sulla build Android con il telefono in un altro fuso (piano, voce 6): si fanno con la prova di fine tappa.

## Errori

`erroreDiPrenotazione(errore)` restituisce titolo, testo e **azione** della schermata; il codice del server resta fuori dallo schermo.

| Azione             | Quando                                                                                                                                                        | Cosa fa la schermata                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `orario_preso`     | `23P01` sul vincolo `niente_sovrapposizioni`, `fuori_orario`, `chiuso`, `troppo_presto`, `nel_passato`, `orario_non_valido`, `troppo_avanti`, `stesso_orario` | pannello, orari ricaricati, si resta al passo 2 con lo stesso barbiere |
| `tuo_appuntamento` | `23P01` del cliente, `gia_prenotato`                                                                                                                          | "Ho capito" (dalla PR 8 "Vedi l'appuntamento")                         |
| `contatti`         | `oltre_limite`, `troppe_modifiche`                                                                                                                            | "Ho capito" (i contatti nel pannello arrivano con la PR 8)             |
| `ricarica`         | `non_trovato`, `non_annullabile`, `appuntamento_cambiato`, `parametri_non_validi`                                                                             | si rileggono i dati                                                    |
| `scegli_di_nuovo`  | `servizio_non_disponibile`                                                                                                                                    | si torna a scegliere servizio o barbiere                               |
| `accesso`          | `42501`, token scaduto o non valido (`PGRST301`, `PGRST303`)                                                                                                  | "Accedi di nuovo": accesso e ritorno a Prenota                         |
| `rete`, `generico` | rete assente o lenta, codice sconosciuto                                                                                                                      | "Riprova" (rimanda la stessa conferma) e "Chiudi"                      |

Il vincolo di un `23P01` si riconosce dal nome nel messaggio (o nei dettagli). Un codice nuovo del server, finché non è in questa tabella, dà il messaggio generico: chi aggiunge un hint nel database lo aggiunge qui e nei test.

## Appuntamenti del cliente

`miei_appuntamenti()` dà anche servizi e barbieri disattivati (con il nome e `attivo: false`) e `modificabile_fino`, il limite deciso dal server (c'è per ogni `prenotato`, anche già oltre il limite): l'app non calcola il limite da sola (`modificabile(a)` confronta solo con quell'istante). Una riga con date illeggibili si scarta; se nessuna si legge è un guasto e la schermata mostra l'errore.

- **Prossimi**: `prenotato` e non ancora finiti (anche quello in corso), dal più vicino.
- **Passati**: tutti gli altri, dal più recente. Gli annullati con motivo `spostato` non compaiono: al loro posto c'è il nuovo, con `spostato: true`.
- **Servizio già prenotato** (`prenotatiPerServizio`): per ogni servizio il primo appuntamento prenotato non ancora finito, anche in corso, per il passo 1 ("Ne hai già uno: gio 10 · 17:30"). È la regola di `gia_prenotato` nel trigger, che conta anche l'appuntamento in corso.

## Come si prova

`npm test` lancia i test con il client Supabase finto (`src/aiuti-test/client-supabase-finto.ts`, che risponde anche alle funzioni con la chiave `rpc:nome`): richieste mandate, fuso del salone diverso dal telefono, mezzanotte, cambio dell'ora, nessun orario, rete assente, i due `23P01` e uno senza vincolo, ogni hint e uno sconosciuto, la sessione scaduta, "Chiunque" con il barbiere preso, il limite del server, prossimi e passati, le pagine degli orari (con l'ora del server diversa da quella del telefono e un blocco rifiutato), l'account nella chiave, l'invalidazione dopo la prenotazione e la pulizia dopo uno spostamento, i nuovi tentativi e l'ora letta dalle risposte (`src/__tests__/orologio.test.ts`).

Le schermate (`src/__tests__/prenotazione/schermate.test.tsx`) si provano con lo stesso client finto e le rotte vere: scelta del servizio e "Continua · 22€", servizio già prenotato, servizi che non si caricano, barbiere con primo posto, giorni e orari, "Prendilo", doppio tocco su "Conferma" (un solo inserimento), orario appena preso (pannello, orari riletti, scelta tolta), sovrapposizione con un altro appuntamento del cliente, "Chiunque" con i primi posti e il calendario, cambio di barbiere, barbiere senza posti, parametri manomessi, inesistenti, senza barbieri o mancanti, barbiere che non fa il servizio, risposta persa dopo una prenotazione riuscita, rete con "Riprova", token scaduto, barbieri che non si caricano, rilettura fallita con gli orari che restano, orario scelto che non è più libero (e che non torna da solo), testo al 200%. I testi di date e ore hanno test propri (`testi.test.ts`, anche con il cambio dell'ora e la mezzanotte). Per vedere le schermate senza backend si possono intercettare le chiamate a Supabase (per esempio con Playwright) e mettere una sessione finta nel `localStorage` del sito: è come sono stati fatti gli screenshot in `/mnt/project-files/tappa-2/prenotazione/`.
