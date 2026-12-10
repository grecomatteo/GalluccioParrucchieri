# Home

La prima schermata dell'app e del sito: chi è il salone, come contattarlo, chi ci lavora, quando è aperto e, per il cliente collegato, il suo prossimo appuntamento. Specifica in [`../spec/tappa-1-fondamenta.md`](../spec/tappa-1-fondamenta.md#home), regole visive in [`../../DESIGN.md`](../../DESIGN.md).

Questa pagina oggi descrive i **dati** che la Home legge (PR 11 della tappa 1). La schermata arriva con la PR 12.

## Dati

Tutto ciò che la Home mostra arriva dal database e si cambia dal gestionale (tappa 3) o, finché non c'è, direttamente nel database. Nel codice non c'è nessun contatto, orario, nome o foto del salone: il seed ha solo dati di prova.

Il codice sta in `src/lib/salone/` (dati del salone) e `src/lib/profilo/` (il profilo dell'account collegato, per il nome nel saluto). Le letture usano il client unico di TanStack Query (vedi [architettura](architettura.md#livello-dati)): restano fresche 5 minuti, si rileggono al ritorno in primo piano e la cache è condivisa con il profilo.

| Dato                  | Da dove                                                    | Chiave della cache                       | Chi lo legge                   |
| --------------------- | ---------------------------------------------------------- | ---------------------------------------- | ------------------------------ |
| Contatti e fuso       | `impostazioni_salone` (una riga sola)                      | `['salone', 'impostazioni']`             | tutti, anche i visitatori      |
| Orario del salone     | `orari_settimanali` con `barbiere_id` vuoto                | stessa voce dei contatti                 | tutti                          |
| Barbieri              | `barbieri` attivi, per `ordine` e poi per nome             | `['salone', 'barbieri']`                 | tutti                          |
| Prossimo appuntamento | `appuntamenti` del cliente, `prenotato`, non ancora finito | `['appuntamenti', 'prossimo', idUtente]` | solo l'account collegato (RLS) |
| Nome per il saluto    | `profili.nome` dell'account                                | `['profilo', idUtente]`                  | solo l'account collegato (RLS) |

Funzioni (`src/lib/salone/index.ts`): `useSalone()`, `useBarbieri()`, `useProssimoAppuntamento()`; in `src/lib/profilo/`: `useProfilo()`. Le letture vere sono funzioni che ricevono il client (`leggiSalone`, `leggiBarbieri`, `leggiProssimoAppuntamento`, `leggiProfilo`), così i test le provano con un client finto.

### Orari e fuso

- Gli orari si mostrano **nel fuso del salone** (`impostazioni_salone.fuso_orario`), non in quello del telefono: un cliente all'estero vede l'orario come lo legge chi è in negozio. Lo stesso vale per "oggi" (il giorno evidenziato) e per il giorno e l'ora del prossimo appuntamento.
- `partiNelFuso()` (`fuso.ts`) chiede a `Intl` solo le parti numeriche (anno, mese, giorno, ore, minuti); i nomi dei giorni e dei mesi li scrive l'app. Così Node (test) e Hermes (telefono) danno lo stesso risultato. Il giorno della settimana si calcola dalla data, 1 = lunedì come in `orari_settimanali`.
- Formato: 24 ore senza zero davanti (`9:00 – 13:00`), giorni a tre lettere (`Lun`) o per intero (`Lunedì`) dove c'è spazio.
- `settimanaOrari()` (`orari.ts`) restituisce sempre sette giorni dal lunedì; un giorno senza fasce è "chiuso". Righe con un giorno fuori da 1–7 o un orario illeggibile si scartano. Se in tutta la settimana non c'è una fascia, la Home scrive "Orari non disponibili".
- La Home non dice "aperto ora" né "chiuso": le chiusure straordinarie le legge solo lo staff (tappa 2).

### Contatti

- `daRigaContatti()` (`contatti.ts`) toglie gli spazi ai bordi e **ricontrolla i formati del database** (numeri `+` e da 8 a 15 cifre, nome Instagram, coordinate nei limiti e in coppia): un valore che non torna diventa "mancante", così non si apre mai un collegamento costruito da un dato strano.
- `collegamentiContatti()` costruisce solo collegamenti `https` e `tel:`: WhatsApp `https://wa.me/<numero>`, telefono `tel:+…`, Instagram `https://instagram.com/<nome>`, mappa con Mappe di Apple su iPhone e Google Maps altrove (sito compreso), con le coordinate se ci sono, se no con l'indirizzo. Aprono l'app se c'è, il sito se no; niente `canOpenURL`, che obbligherebbe a dichiarare gli schemi delle altre app agli store.
- Un contatto vuoto non compare: la sua tessera semplicemente non c'è.

### Foto dei barbieri

- `urlFoto(percorso, lato)` (`foto.ts`) chiede al servizio di trasformazione di Storage (`/storage/v1/render/image/public/salone-pubblico/…`) un quadrato della misura giusta (al massimo 800 pixel), compresso, senza i metadati EXIF dello scatto. La misura la sceglie la schermata, in pixel veri (punti × densità dello schermo).
- Il percorso si ricontrolla con la regola del database (`barbieri/<nome>.jpg|jpeg|png|webp`): un percorso diverso non diventa mai un indirizzo. Senza foto (o senza backend configurato) l'Avatar mostra le iniziali.

### Prossimo appuntamento

- La richiesta filtra per `cliente_id` dell'account (serve allo staff, a cui la RLS mostra anche gli appuntamenti altrui), stato `prenotato` e periodo non tutto prima di adesso (`not.sl`: la fine è esclusa, quindi alle 17:00 un appuntamento 16:30–17:00 è finito). Ne legge al massimo cinque in ordine di inizio e prende il primo leggibile.
- `leggiPeriodo()` (`appuntamento.ts`) legge il `tstzrange` come lo scrive Postgres (`["2026-12-11 16:30:00+00","2026-12-11 17:00:00+00")`), anche con frazioni di secondo o fusi con i minuti; un periodo illeggibile si salta. Se arrivano righe ma nessuna si legge, la lettura è un errore (la card mostra "Riprova"), non "nessun appuntamento".
- La card resta finché l'appuntamento non è finito: quando finisce, `useProssimoAppuntamento()` rilegge da sola, anche con l'app aperta.
- Se nel frattempo il barbiere o il servizio sono stati disattivati, la RLS li nasconde al cliente e il nome arriva vuoto: la card scrive "Il tuo appuntamento" al posto del servizio e toglie "con …", mai un vuoto. Una funzione che restituisca i nomi anche dei disattivati arriva nella tappa 2.

## Come si prova

- Test: `src/__tests__/salone/` (fuso con ora legale, mezzanotte e altri fusi; orari; contatti parziali e non validi; foto; periodo; letture con il client finto di `src/aiuti-test/`, compresi rete assente e righe illeggibili; rilettura alla fine dell'appuntamento, e nessuna rilettura immediata per un appuntamento oltre i 24,8 giorni; "oggi" alla mezzanotte del salone nei giorni del cambio d'ora).
- A mano, con il backend locale (`npm run db:reset` carica i dati di prova): cambiando in `impostazioni_salone` un contatto, o in `orari_settimanali` un orario senza barbiere, la Home lo mostra alla nuova apertura, al ritorno in primo piano dopo 5 minuti o trascinando in giù.
