# Home

La prima schermata dell'app e del sito: chi è il salone, come contattarlo, chi ci lavora, quando è aperto e, per il cliente collegato, il suo prossimo appuntamento. Specifica in [`../spec/tappa-1-fondamenta.md`](../spec/tappa-1-fondamenta.md#home), regole visive in [`../../DESIGN.md`](../../DESIGN.md).

La pagina descrive la schermata (PR 12 della tappa 1) e i dati che legge (PR 11).

## Schermata

Rotta `/` (`src/app/(cliente)/index.tsx`), aperta a tutti; i pezzi stanno in `src/components/home/`. Riferimenti: schermate 6 e 7 di `design/riferimenti/cliente-home.jpg`, `sito-cliente-home.jpg` e `sito-pagina-pubblica.jpg`.

Dall'alto in basso:

| Sezione               | Cliente collegato                                                                                                                                                                                                                                                                                                                                                                                                | Visitatore                                                                                                                   | Mentre carica             | Se manca o non si carica                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| Intestazione          | logo alto 64 (solo sotto i 900 punti: sopra il logo è nella barra in alto)                                                                                                                                                                                                                                                                                                                                       | uguale                                                                                                                       | —                         | —                                                                    |
| Avviso                | solo dopo l'eliminazione dell'account dal profilo: "Account eliminato…", in memoria, sparisce ricaricando o al prossimo accesso                                                                                                                                                                                                                                                                                  | —                                                                                                                            | —                         | —                                                                    |
| In cima               | data di oggi nel fuso del salone e "Ciao, Marco" (senza nome: "Ciao")                                                                                                                                                                                                                                                                                                                                            | presentazione pubblica: "Prenota il tuo taglio.", una riga e il pulsante "Prenota" (T1-12); niente occhiello sopra il titolo | skeleton del saluto       | senza fuso niente data; senza profilo "Ciao"                         |
| Prossimo appuntamento | card oro: giorno e ora, servizio "con" barbiere e prezzo ("· 28€"), il prezzo anche grande in trasparenza, solo decorativo; "Aggiungi al calendario" e "Sposta" (tappa 2); oltre il limite per spostare dall'app (`ore_limite_modifica` delle regole del salone, la stessa regola di `modificabile_fino`) "Dettagli" al posto di "Sposta"; dopo uno spostamento riuscito si arriva all'elenco degli appuntamenti | —                                                                                                                            | skeleton della card       | assente se non c'è; errore con "Riprova"                             |
| Contatti rapidi       | tessere WhatsApp, telefono, mappa, Instagram                                                                                                                                                                                                                                                                                                                                                                     | uguale                                                                                                                       | quattro sagome            | la tessera di un contatto vuoto non c'è; errore con "Riprova"        |
| I barbieri            | telefono: fila di avatar che scorre di lato; da tablet in su 4 colonne di foto quadrate (i barbieri sono pochi: una fila incompleta si legge male)                                                                                                                                                                                                                                                               | uguale                                                                                                                       | sagome della stessa forma | sezione assente se non ce n'è nessuno; errore con "Riprova"          |
| Dove siamo            | indirizzo grande con "Indicazioni" e "Chiama", orario della settimana con oggi in chiaro                                                                                                                                                                                                                                                                                                                         | uguale                                                                                                                       | sagome                    | senza indirizzo solo gli orari; senza orari "Orari non disponibili." |
| Fondo                 | logo largo 150, nome, indirizzo e telefono del salone (con gli spazi, `telefonoLeggibile()`), Informativa privacy, Termini, Instagram                                                                                                                                                                                                                                                                            | uguale                                                                                                                       | —                         | ogni riga solo se il dato c'è                                        |

- **Schermo largo** (da 900 punti, DESIGN.md "Schermata per schermata"): in alto due colonne, a sinistra (7 parti su 12) la sezione "in cima" con la card, a destra (5) i contatti rapidi e la card "Oggi" con l'orario di oggi, l'indirizzo e "Indicazioni". "Dove siamo" si divide in due: indirizzo a sinistra, orari a destra. Tra le sezioni 72 punti per il cliente e 96 per la pagina pubblica, invece di 24 (DESIGN.md, "Griglia").
- **Niente occhiello sopra "Prenota il tuo taglio."**: la scritta piccola "Barbiere a <città>" è stata tolta su richiesta di Matteo (12/12/2026), in app e sul sito. La città resta in "Dove siamo", nel fondo e nei dati strutturati per Google. Su schermo largo la colonna del visitatore ha 20 punti (`spazio.l`) in più sopra, così il titolo non parte attaccato alla barra in alto e resta alla stessa altezza di prima.
- **"Prenota" del visitatore** porta al benvenuto e ricorda di tornare su Prenota dopo l'accesso, come la voce del menu.
- **Niente "aperto ora"**: "Oggi" mostra solo l'orario del giorno.
- **Trascinando in giù** si rileggono tutti i dati (rotella di sistema in oro). Ogni sezione ha il suo errore con "Riprova": le altre restano.
- **Tocchi sui contatti** aprono i collegamenti di `collegamentiContatti()` con `Linking.openURL`; se il sistema non sa aprirli (per esempio `tel:` su un computer) non succede nulla.
- **Lavori e vetrina** non ci sono: le tabelle arrivano nella tappa 5 e la Home non mostra sezioni vuote.
- **Sessione ancora da leggere**: sull'app c'è lo skeleton del saluto; sul sito si mostra subito la presentazione pubblica, perché l'HTML statico è quello che leggono Google e le anteprime dei link. Chi è collegato la vede per un attimo prima del saluto.

### Pagina pubblica sul sito (SW-02)

- **Metadati nell'HTML statico**: `generateMetadata()` della rotta (SDK 58) scrive titolo, descrizione, Open Graph e Twitter (`metadatiHome()` in `src/lib/salone/sito.ts`). Sono testi del marchio, non dati del salone, quindi non serve il database durante la build.
- **Anteprima per i social**: `public/anteprima-social.png` (1200 × 630, logo su `sfondo`), generata con `npm run icone` insieme alle icone. Open Graph vuole un indirizzo assoluto: l'immagine e l'indirizzo canonico compaiono solo se la build conosce l'indirizzo del sito (`EXPO_PUBLIC_SITO_URL`, solo `https`), che arriva con il dominio (VPS-04, T1-13).
- **Dati strutturati** `HairSalon` (schema.org): nome, indirizzo, telefono, coordinate, orari della settimana, Instagram, presi dal database. Si aggiungono alla pagina con `<Head>` appena arrivano i dati (Google legge anche ciò che scrive il JavaScript); il JSON passa da `jsonPerScript()`, che impedisce a un testo del database di chiudere lo script. I prezzi indicativi arrivano con i servizi (tappa 2).
- **Pagine personali fuori dai motori di ricerca**: Prenota, Carta e Profilo esportano `metadatiPrivati` (`noindex, nofollow`).
- Partita IVA e ragione sociale nel piè di pagina (SW-04) arrivano con i dati veri del salone (F1-10).

## Dati

Tutto ciò che la Home mostra arriva dal database e si cambia dal gestionale (tappa 3) o, finché non c'è, direttamente nel database. Nel codice non c'è nessun contatto, orario, nome o foto del salone: il seed ha solo dati di prova.

Il codice sta in `src/lib/salone/` (dati del salone) e `src/lib/profilo/` (il profilo dell'account collegato, per il nome nel saluto). Le letture usano il client unico di TanStack Query (vedi [architettura](architettura.md#livello-dati)): restano fresche 5 minuti, si rileggono al ritorno in primo piano e la cache è condivisa con il profilo.

| Dato                  | Da dove                                                    | Chiave della cache                       | Chi lo legge                   |
| --------------------- | ---------------------------------------------------------- | ---------------------------------------- | ------------------------------ |
| Contatti e fuso       | `impostazioni_salone` (una riga sola)                      | `['salone', 'impostazioni']`             | tutti, anche i visitatori      |
| Orario del salone     | `orari_salone()`: prossimi 7 giorni, periodi e chiusure    | stessa voce dei contatti                 | tutti                          |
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

- Test della schermata: `src/__tests__/home/` (visitatore, cliente con e senza appuntamento, senza nome, contatti parziali, senza orari e senza barbieri, rete assente con "Riprova", skeleton, schermo largo, metadati, dati strutturati).
- Test: `src/__tests__/salone/` (fuso con ora legale, mezzanotte e altri fusi; orari; contatti parziali e non validi; foto; periodo; letture con il client finto di `src/aiuti-test/`, compresi rete assente e righe illeggibili; rilettura alla fine dell'appuntamento, e nessuna rilettura immediata per un appuntamento oltre i 24,8 giorni; "oggi" alla mezzanotte del salone nei giorni del cambio d'ora).
- A mano, con il backend locale (`npm run db:reset` carica i dati di prova): cambiando in `impostazioni_salone` un contatto, o in `orari_settimanali` un orario senza barbiere (o aggiungendo un periodo di orario del salone in `periodi_orario`), la Home lo mostra alla nuova apertura, al ritorno in primo piano dopo 5 minuti o trascinando in giù.

## Limiti noti

- Sul sito i contatti rapidi sono pulsanti che aprono il collegamento, non elementi `<a href>`: il clic con il tasto destro ("copia indirizzo") non c'è. Da rivedere con la pagina pubblica definitiva.
- La presentazione pubblica promette già la prenotazione dei posti liberi, che arriva nella tappa 2: se il sito va online prima, il testo va adattato.
