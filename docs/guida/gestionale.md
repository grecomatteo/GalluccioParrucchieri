# Gestionale

Il gestionale è la parte dell'app per chi lavora in salone: Luigi (proprietario e barbiere) e gli altri barbieri. Sta nella stessa app e nello stesso sito del cliente, ma lo vede solo chi ha un ruolo. Cosa deve fare in tutta la tappa: [specifica della tappa 3](../spec/tappa-3-agenda.md#il-gestionale-nellapp); come si costruisce, PR per PR: [piano](../piano/tappa-3-agenda.md). Questa pagina cresce con ogni PR dell'app della tappa.

## Chi lo vede

Il ruolo lo dice il database, con `mio_ruolo()` (migrazione 0030): se l'account è proprietario e quale scheda di barbiere ha collegata. Staff è chi ha almeno una delle due cose.

| Account                                           | `mio_ruolo()`                                            | Cosa vede                                          |
| ------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------- |
| Cliente (anche senza account: visitatore)         | proprietario no, nessuna scheda                          | il menu del cliente                                |
| Barbiere con la scheda attiva                     | proprietario no, la sua scheda                           | gestionale: Agenda, Clienti, Salone                |
| Proprietario                                      | proprietario sì                                          | gestionale: Agenda, Clienti, Avvisi, Salone        |
| Proprietario anche barbiere (Luigi)               | proprietario sì, la sua scheda                           | come il proprietario, con la sua colonna in agenda |
| Barbiere disattivato, o con il ruolo senza scheda | proprietario no, nessuna scheda (il database lo esclude) | il menu del cliente, come un cliente qualsiasi     |

Il ruolo nell'app decide solo cosa mostrare: i permessi restano nel database (ADR 0002), che rilegge il ruolo a ogni richiesta. Un cliente che forzasse le schermate del gestionale non riceverebbe comunque nessun dato dello staff.

### Quando si legge il ruolo

- `src/lib/ruolo/` (`useRuolo()`) legge `mio_ruolo()` con TanStack Query, con l'id dell'account nella chiave: un account non vede mai il ruolo di un altro, nemmeno per un attimo dopo un cambio di account.
- Si rilegge a ogni ritorno in primo piano (app riaperta dal telefono, scheda del browser tornata visibile), non a ogni schermata: un barbiere a cui Luigi toglie l'accesso torna al menu del cliente alla prossima riapertura. Le richieste che fa nel frattempo il database le rifiuta già.
- Se la rete cade con l'app aperta vale l'ultima lettura: lo staff resta nel gestionale. Il ruolo invece non si salva sul telefono: aperta da zero senza rete, l'app non lo conosce, il gestionale mostra "Non riesco a caricare, riprova" e le schermate del cliente si vedono (anche allo staff, con i soli dati pubblici già salvati). È voluto: senza rete l'agenda non ha comunque dati (niente copia degli appuntamenti sul telefono, specifica "Senza rete"), e un ruolo salvato potrebbe essere già stato tolto. Al ritorno in primo piano con la rete il ruolo si rilegge.

## Deviazioni per ruolo

Le fanno le guardie nei layout dei gruppi (`src/lib/ruolo/guardie.tsx`), quindi valgono da ogni strada: menu, indirizzo scritto sul sito, collegamento, notifica, tasto indietro.

| Chi                                                    | Apre                                                     | Va a       |
| ------------------------------------------------------ | -------------------------------------------------------- | ---------- |
| Staff                                                  | la Home o un'altra scheda del cliente, `/appuntamenti/…` | `/agenda`  |
| Cliente, visitatore, account appena uscito o eliminato | qualsiasi indirizzo del gestionale                       | `/` (Home) |
| Barbiere (non proprietario)                            | `/avvisi`                                                | `/agenda`  |

- **Mentre si legge il ruolo** il cliente vede subito la sua schermata (la Home non aspetta il ruolo, che di solito arriva mentre l'apertura animata copre ancora lo schermo); il gestionale mostra uno skeleton. Lo staff che apre l'app vede quindi la Home sotto l'apertura e poi l'agenda: l'apertura si posa sul logo della Home solo se è ancora lì, altrimenti svanisce.
- **Dopo l'accesso** l'app torna alla Home o alla scheda di prima ([ritorno dopo l'accesso](accesso.md#ritorno-dopo-laccesso)); per lo staff la guardia della scheda lo porta subito all'agenda.
- **Staff che è anche cliente.** Lo staff non vede il menu del cliente: un appuntamento personale lo segna dall'agenda come per chiunque (dalla PR 16).

## Rotte e menu

```
(gestionale)/_layout.tsx   guardia dello staff e schede con il menu del gestionale
  agenda/                  /agenda: oggi "Ci stiamo lavorando", la griglia arriva con le PR 11 – 13; ?giorno=AAAA-MM-GG dal mini calendario
  clienti.tsx              /clienti: "Arriva con la prossima versione" (tappa 4, scheda cliente)
  avvisi.tsx               /avvisi: "Arriva con la prossima versione" (tappa 5); solo proprietario
  salone/                  /salone: elenco (schermata 35); /salone/account: il mio account
```

- **Menu** (`src/lib/navigazione/menu-gestionale.tsx`): sotto i 900 punti la `BarraMenu` in basso, come per il cliente, con il velo dietro; da 900 punti la `BarraLaterale` del design system a sinistra, con il logo, le voci una sotto l'altra e il `MiniCalendario` del mese. Il proprietario ha Agenda, Clienti, Avvisi, Salone; il barbiere non ha Avvisi. Il pulsante "Nuovo appuntamento" della barra laterale arriva con la PR 16, la card "Fine giornata" con la tappa 4.
- **Mini calendario**: oggi è il giorno nel fuso del salone (`impostazioni_salone.fuso_orario`, con l'ora del server), anche da un computer in un altro fuso. Le frecce sfogliano i mesi; quando cambia il giorno dell'agenda il calendario torna sul suo mese. Toccando un giorno si apre `/agenda?giorno=AAAA-MM-GG`; il giorno dell'indirizzo si rilegge con `leggiData()` (`src/components/mini-calendario/mese.ts`), che scarta date inesistenti, anni fuori da 2000 – 2100 e qualsiasi altro testo. Finché il salone non è letto c'è lo skeleton; senza rete al primo avvio il calendario non c'è e il menu resta.
- **Colonna**: le schermate da leggere del gestionale usano `ColonnaGestionale`, come la colonna del cliente ma con il margine della barra di stato anche su schermo largo, perché lì il menu è a sinistra e non in alto.
- Tutte le pagine del gestionale sono fuori dai motori di ricerca (`metadatiPrivati`).

## Salone

L'elenco della schermata 35 (`src/lib/navigazione/voci-salone.ts`), in tre gruppi: le impostazioni della tappa 3 (servizi e prezzi, barbieri, orari chiusure e assenze, regole delle prenotazioni, contatti e mappa, chi può entrare), quelle delle tappe 4 e 5 (carta fedeltà, foto dei lavori, vetrina, numeri, calendari collegati) e il proprio account. Il barbiere vede solo gli orari (in sola lettura, dalla PR 19) e il suo account.

Una riga senza schermata è spenta: niente freccia e, sotto il titolo, "Arriva nella prossima versione". Ogni PR che porta una schermata di Salone mette la sua rotta nella voce.

### Il mio account

Nome e ruolo ("Proprietario e barbiere" per Luigi), notifiche dello staff (dalla PR 15, oggi spenta), scarica i miei dati, informativa, termini, esci, elimina l'account.

- **Eliminare l'account** chiama `elimina_account()` come per il cliente. Per un barbiere il database toglie ruolo e collegamento alla scheda; la scheda e gli appuntamenti del salone restano. Gli appuntamenti personali futuri dell'account (quelli presi da cliente) si annullano. Dopo, la Home dice "Account eliminato… tolto il tuo accesso al gestionale".
- **L'ultimo proprietario** non si elimina: il database risponde `ultimo_proprietario` e l'app scrive "Sei l'unico proprietario: prima dai il ruolo a un'altra persona." (da "Chi può entrare", PR 21). La Home non mostra l'avviso dell'eliminazione.
- Doppio tocco: un'azione alla volta, come nel profilo del cliente.

## Come si prova

- **Test**: `src/__tests__/ruolo/` (lettura del ruolo, stati, rilettura al ritorno in primo piano con il ruolo tolto), `src/__tests__/navigazione/gestionale.test.tsx` (router vero con i layout veri: cliente che apre il gestionale, staff sulla Home, barbiere su `/avvisi`, ruolo tolto mentre è aperto, skeleton e "Riprova", barra laterale e mini calendario da 900 punti), `src/__tests__/navigazione/salone-gestionale.test.tsx` (righe per ruolo, il mio account, ultimo proprietario, doppio tocco), `src/__tests__/componenti/mini-calendario.test.tsx`.
- **Schermate**: `npm run schermate` fotografa agenda, clienti, avvisi, Salone del proprietario e del barbiere, il mio account, il pannello dell'eliminazione, caricamento ed errore del ruolo, su tutti i dispositivi.
- **In locale**: registra un account dall'app, poi `npm run db:staff -- email proprietario "Luigi G."` (proprietario anche barbiere), `npm run db:staff -- email barbiere "Vincenzo V."` o `npm run db:staff -- email nessuno` per tornare cliente ([backend](backend.md)). Riapri l'app o torna sulla scheda del browser: il ruolo si rilegge.
