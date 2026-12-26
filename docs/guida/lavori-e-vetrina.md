# Lavori e vetrina (lato clienti)

"I nostri lavori", le foto dei tagli dall'elenco alla foto intera fino a "Prenota con Andrea", e "In salone", i prodotti da guardare. Sono pagine aperte a tutti. Specifica in [`../spec/tappa-5-avvisi-e-contenuti.md`](../spec/tappa-5-avvisi-e-contenuti.md), tabelle e funzioni in [backend](backend.md), pubblicazione dal [gestionale](gestionale.md). I caroselli in Home arrivano con la prossima PR della tappa 5.

## Dove sta il codice

| Percorso                          | Cosa fa                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/app/lavori/`                 | le rotte sopra il menu: `/lavori` e `/lavori/<id>`, con la Barra in alto da 900 punti            |
| `src/components/lavori/`          | elenco, griglia sfalsata, foto intera                                                            |
| `src/components/pillola/fila.tsx` | la fila di filtri                                                                                |
| `src/lib/salone/lavori.ts`        | letture (`elenco_lavori` a pagine, un lavoro solo), posto delle foto (`disponiInColonne`), testi |

## Elenco (`/lavori`)

- **Filtri** per tipo di taglio e per barbiere. Il database manda, con la prima pagina, solo quelli che portano a qualcosa tenendo conto dell'altro filtro già scelto. Mentre arrivano le foto di un altro filtro restano al loro posto; una riga con una voce sola non si mostra.
- **Griglia sfalsata**: 2 colonne, 3 da 600 punti, 4 da 900. Ogni foto va nella colonna più corta, con le misure scritte nel database: il posto si sa prima che la foto arrivi, quindi niente salta e una pagina in più non sposta quelle già disegnate. Oltre 2:3 e 3:2 la foto si taglia al centro.
- **24 foto alla volta**: le altre si chiedono uno schermo prima di arrivarci. Un errore a metà lascia quelle che ci sono e aspetta "Riprova".
- **Si disegnano solo le foto in vista** e uno schermo prima e dopo. La vista avanza a quarti di schermo, così le tessere nuove sono poche per volta. Misurato sul sito con il processore rallentato 4 volte, 216 foto diverse tra loro e scorrimento continuo per 12 secondi: 60 fotogrammi al secondo di media, 95 su 100 entro 20 ms, uno solo oltre i 50 (53-60 ms, quando arriva una pagina), 26 tessere al massimo. Su un telefono vero non è ancora misurato.
- In fondo un'unica azione: "Prenota un taglio", o "Prenota con Andrea" con il filtro acceso.

## Foto intera (`/lavori/<id>`)

Si apre subito con i dati dell'elenco e si rilegge comunque: una foto tolta, nascosta o con un id inventato dice "Questa foto non c'è più" e sparisce anche dagli elenchi già letti. Il nome del tipo si legge dalla tabella `categorie` con una richiesta a parte, nello stesso momento: unirla nella stessa lettura passerebbe da `ambito`, colonna che i clienti non possono leggere, e il database rifiuterebbe tutto. Un barbiere che non lavora più in salone non si nomina. Il file HTML del sito è uno solo per tutti gli id ([produzione](produzione.md)): il primo disegno è lo skeleton (`usePaginaMontata`), così React non trova differenze.

`/lavori` ha titolo e descrizione per i motori di ricerca (`metadatiPagina`). La singola foto invece ne è fuori (`noindex`): se chi compare ci ripensa e la foto si toglie, non resta un risultato con il suo indirizzo.

## "Prenota con Andrea"

Apre `/prenota?barbiere=<uuid>`: il passo 1 dice "Con Andrea" e offre "Va bene chiunque", il passo 2 parte con lui già scelto. Un barbiere che non fa quel servizio vale "Chiunque" e la schermata lo dice ([prenotazione](prenotazione.md)). Chi non è entrato passa dall'accesso e ritrova il barbiere: `ritorno.ts` ricorda solo l'uuid, mai un indirizzo ([accesso](accesso.md)).

Prenota si apre in schede nuove sopra la foto, con sotto la Home: la freccia del passo 1 e il tasto indietro di Android chiudono quelle schede e riportano alla foto (`useTornaDaPrenota`, `src/lib/navigazione/prenota.ts`). Se in mezzo c'è stato l'accesso la foto sotto non c'è più, e la freccia porta alla Home. Passando a un'altra scheda del menu la scelta del barbiere si scorda (`useScordaCambiandoScheda`).

## Vetrina (`/vetrina`)

- `src/app/vetrina/`, `src/components/vetrina/`, letture e testi in `src/lib/salone/vetrina.ts` (`elenco_vetrina`: i prodotti sono al massimo 100 e arrivano insieme, quindi il reparto si sceglie senza altre richieste).
- **Si guarda e basta**: nessun pulsante che sembri un acquisto (niente regole dei negozi online né degli acquisti in app degli store). La pagina lo dice sotto il titolo.
- **Prezzo per unità** accanto al prezzo ("140 €/l", "240 €/kg"; Codice del consumo, art. 14). Un prodotto a millilitri o a grammi senza la quantità non si mostra, perché non si potrebbe scrivere. Mai prezzi barrati né "in offerta".
- Se ne disegnano 12 alla volta, gli altri si aggiungono scorrendo. 2 colonne, 3 da 600 punti, 4 da 900; una con il testo grande.

## Dati personali

Nell'elenco pubblico non c'è chi compare né se ha dato il permesso: quei campi li legge solo il gestionale. Le foto arrivano ridotte e senza dati nascosti (posizione, telefono).

## Come si prova

- `src/__tests__/lavori/`: letture con righe rovinate, griglia con misure impossibili, filtro cambiato durante una lettura, errore a metà elenco, 200 foto, foto tolta, id inventato.
- `src/__tests__/navigazione/prenota.test.tsx`: andata e ritorno da una foto, con il router vero.
- Con il database vero, `STRESS_SOLO=contenuti npm run db:stress`: ripete da visitatore e da cliente, contro l'API, le letture dirette di `src/lib/salone`, scritte in `scripts/letture-pubbliche.json` (un test controlla che siano quelle del codice). Il backend finto delle schermate accetta qualunque colonna e non si accorge di un permesso mancante.
- `src/__tests__/lavori/vetrina.test.tsx`: righe rovinate, prezzo per unità, reparti, 100 prodotti.
- `npm run schermate -- --nomi lavori,lavoro,prenota-con,vetrina`.
