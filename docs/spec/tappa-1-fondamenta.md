# Tappa 1: fondamenta e aspetto

Specifica della prima tappa. Riprende [`requisiti-prodotto.md`](requisiti-prodotto.md) (sezioni "Apertura e accesso", "Home", "Profilo", "Aspetto, velocità, accessibilità") e non la ripete: qui c'è solo ciò che serve per costruire e provare la tappa. Regole visive in [`../../DESIGN.md`](../../DESIGN.md), parole in [`../../CONTEXT.md`](../../CONTEXT.md). Il piano con le PR è in [`../piano/tappa-1-fondamenta.md`](../piano/tappa-1-fondamenta.md).

Stato: proposta del 10/12/2026, scritta sui requisiti approvati da Matteo lo stesso giorno e corretta dopo la revisione critica del piano (report in `/mnt/project-files/handoff/tappa-1/REVISIONE-piano.md`).

## Obiettivo

Alla fine della tappa Matteo apre l'app su un telefono e sul sito e vede la vera app, non più i segnaposto: il logo che si anima all'apertura, l'accesso con le schermate approvate, la Home con i dati presi dal database e un profilo funzionante. Sotto, il design system esiste nel codice, così le tappe successive costruiscono schermate componendo pezzi già pronti.

Non si prenota ancora: le voci Prenota e Carta del menu ci sono e dicono che arrivano con la prossima versione.

## Chi è coinvolto

| Persona    | Cosa fa in questa tappa                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------- |
| Visitatore | Vede apertura, Home e contatti; toccando Prenota, Carta o Profilo arriva all'accesso              |
| Cliente    | Si registra o entra, vede la Home con il suo nome e il prossimo appuntamento, gestisce il profilo |
| Matteo     | Prova la tappa con la guida passo-passo e dà il via alla tappa 2                                  |

Barbiere e proprietario non hanno schermate in questa tappa: i dati del salone (contatti, barbieri, orari) si inseriscono dal database finché non arriva il gestionale (tappa 3).

## Dentro e fuori

Dentro:

1. **Design system nel codice**: tema in `src/theme/` ripreso da `design/tokens.json`, font, icone, componenti in `src/components/` con i loro skeleton, controlli automatici contro i valori scritti a mano.
2. **Logo e apertura animata**: componente del logo vettoriale, apertura con le forbici che tagliano il tratteggio (F1-17), versione completa e breve, "riduci movimento".
3. **Navigazione del cliente**: barra del menu con Home, Prenota, Carta, Profilo; accesso richiesto per Prenota, Carta e Profilo, con ritorno al punto di partenza.
4. **Accesso**: benvenuto con le tre icone, accesso con email, registrazione, codice, password dimenticata, al posto dei segnaposto di oggi.
5. **Home** con dati reali: intestazione, saluto, prossimo appuntamento, contatti rapidi, barbieri, orari e indirizzo del salone.
6. **Profilo**: dati personali modificabili, richiesta della data di nascita se manca, consenso a auguri e sconti, contatti del salone, informativa e termini, scarico dei dati, uscita, eliminazione dell'account.
7. **Backend**: contatti del salone nel database e spazio pubblico per le foto dei barbieri (migrazione 0013); funzione per scaricare i propri dati (migrazione 0014).

Fuori, e dove va:

| Cosa                                                                         | Tappa | Perché                                                                   |
| ---------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------ |
| Prenotare, spostare, disdire, elenco degli appuntamenti                      | 2     | È il cuore della tappa 2                                                 |
| Pulsanti "Aggiungi al calendario" e "Sposta" sulla card del prossimo appunt. | 2     | Senza spostamento e calendario del telefono non hanno senso              |
| Schermata che spiega le notifiche e richiesta del permesso                   | 2     | Arriva con le notifiche push, che servono ai promemoria                  |
| Scelta delle notifiche nel profilo                                           | 2     | Idem; in questa tappa il profilo ha solo il consenso a auguri e sconti   |
| "I nostri lavori" e vetrina in Home                                          | 5     | Le tabelle non esistono ancora: la Home non mostra sezioni vuote         |
| Mappa disegnata in fondo alla Home                                           | 6     | Arriva con l'indirizzo vero (F1-10); ora c'è la card indirizzo (T1-01)   |
| Carta fedeltà                                                                | 4     | La schermata Carta in questa tappa dice solo che arriva                  |
| Accesso con Google e Apple funzionante                                       | —     | Pronto nel codice; si accende quando esistono gli account (BE-04, ST-07) |
| Testi definitivi di informativa e termini                                    | 6     | ST-09; ora le pagine esistono con un testo provvisorio dichiarato tale   |
| "Aperto ora" e chiusure straordinarie in Home                                | 2     | Le chiusure oggi le legge solo lo staff; servono alla prenotazione       |

## Design system nel codice

### Tema

- Un solo punto di ingresso: `import { tema } from '@/theme'`. Contiene colori, font, stili di testo, spazi, raggi, misure, movimento, ombre, larghezze, misure del logo e della carta.
- Il tema **legge `design/tokens.json`**, non ne copia i valori: un solo posto da cambiare. Un test controlla che ogni voce dei token usata dall'app esista e abbia il tipo giusto, e che ogni colore del tema rispetti i contrasti dichiarati in `DESIGN.md`.
- React Native non capisce alcuni valori dei token: il tema converte `em` in punti, `cubic-bezier(…)` in `Easing.bezier`, l'ombra CSS nelle proprietà di ombra; nessun componente fa conversioni.
- Poiché `design/tokens.json` entra nell'app, la regola della CI leggera cambia: un cambio a quel file (e a `design/logo/`, da cui si genera il logo) fa partire la CI completa (`scripts/ci-changes.js`, con test).
- Il lint vieta colori (`#…`, `rgb(…)`), font, misure di testo, interlinee e numeri scritti a mano per spazi, raggi e durate fuori da `src/theme/`. Le eccezioni sono commentate riga per riga.
- Tema unico scuro: l'app ignora il tema chiaro del sistema (`userInterfaceStyle: "dark"`). `app.json` diventa `app.config.ts`, che prende i colori di splash, barra di stato e barra di sistema Android da `design/tokens.json`: anche la configurazione nativa ha una sola fonte.

### Font

- Saira Semi Condensed 900 per i titoli, Barlow 500, 600, 700, 800 per il testo, dai pacchetti `@expo-google-fonts/*` (licenza OFL).
- Su iPhone e Android i font sono **dentro l'app** (plugin `expo-font`), così non c'è un attimo con il font di sistema. Sul sito si caricano con `useFonts`, e l'apertura copre il caricamento. Expo Go non ha i font inclusi né alcuni moduli nativi della tappa (`react-native-keyboard-controller`): dalla tappa 1 l'app si prova con una build di sviluppo.
- I nomi dei font cambiano tra le piattaforme: li risolve il tema, nessun componente li conosce.
- Il testo segue la dimensione di sistema **senza tetto** (WCAG 1.4.4 chiede fino al 200%); solo i titoli grandi hanno un tetto (`maxFontSizeMultiplier` dal tema). In React Native l'interlinea è un numero in punti che cresce insieme al testo, con lo stesso tetto: il tema la dà fissa e non la moltiplica per la scala, che la farebbe crescere due volte (decisione T1-07). Pulsanti, campi e righe hanno un'altezza minima, mai fissa.
- I titoli con interlinea sotto 1 rischiano di tagliare gli accenti delle maiuscole su Android: test con "È" e "À". Il maiuscolo si ottiene con `textTransform`, mai scrivendo il testo in maiuscolo (lo screen reader lo leggerebbe lettera per lettera).

### Icone

- Phosphor con `phosphor-react-native` (che richiede `react-native-svg`). Un componente `Icona` accetta solo i nomi usati dall'app, il peso e la misura dai token, e un nome per lo screen reader (obbligatorio se l'icona è senza scritta).
- `Icona` importa ogni icona dal suo percorso (`phosphor-react-native/src/icons/…`): Metro non toglie il codice non usato, e l'import dal pacchetto intero porterebbe nell'app e nel sito tutte le icone in tutti i pesi. Il lint vieta l'import dal pacchetto fuori da `Icona`.
- Marchi (Apple, Google, WhatsApp, Instagram) come SVG ufficiali in `assets/marchi/`, con la fonte e le regole d'uso annotate. Mai disegnati a mano.

### Componenti di questa tappa

Quelli che servono alle schermate della tappa 1; gli altri della tabella di `DESIGN.md` nascono con la tappa che li usa.

| Componente           | Usato in                            | Stati da coprire nei test                                         |
| -------------------- | ----------------------------------- | ----------------------------------------------------------------- |
| Testo, Titolo        | ovunque (titolo con punto in oro)   | stili, testo grande, maiuscolo dei titoli                         |
| Etichetta            | Home, profilo, registrazione        |                                                                   |
| Pulsante             | principale, secondario, di pericolo | normale, premuto, disabilitato, in caricamento                    |
| Pulsante di accesso  | benvenuto                           | Apple, Google, email; nome per lo screen reader                   |
| Campo                | accesso, registrazione, profilo     | normale, fuoco, errore con testo, disabilitato, password nascosta |
| Campo del codice     | codice a 6 cifre                    | incolla, completamento automatico dal sistema, errore             |
| Casella              | registrazione                       | spuntata, non spuntata, errore (privacy non accettata)            |
| Interruttore         | profilo (consenso)                  | acceso in oro, spento, in salvataggio                             |
| Riga di elenco       | profilo, orari                      | con valore, con freccia, di pericolo                              |
| Card evidenziata     | prossimo appuntamento in Home       | con dati, skeleton                                                |
| Tessera a sola icona | contatti rapidi                     | nome per lo screen reader, area 44 × 44                           |
| Avatar               | barbieri in Home, profilo           | foto, iniziali se manca la foto, skeleton                         |
| Pannello dal basso   | conferme (elimina account, esci)    | apertura, chiusura con gesto e con il velo, "riduci movimento"    |
| Barra del menu       | layout del cliente                  | voce attiva con icona piena, nome di ogni voce                    |
| Avviso in linea      | errori e messaggi                   | errore, informazione; letto dallo screen reader quando compare    |
| Skeleton             | ogni dato che arriva dalla rete     | pulsazione lenta, ferma con "riduci movimento"                    |
| Logo                 | apertura, accesso, Home             | oro, nero, bianco; misure dai token                               |

Ogni componente: solo valori del tema, area toccabile minima 44 × 44, nome per lo screen reader, test con React Native Testing Library. La Pillola della tabella di `DESIGN.md` non serve a nessuna schermata di questa tappa e nasce con la tappa 2. Un catalogo dei componenti (`src/app/(sviluppo)/catalogo.tsx`) mostra ogni componente in ogni stato: serve per gli screenshot da far vedere a Matteo e per la revisione. Con Expo Router ogni file di `src/app/` diventa una pagina, anche nell'export del sito: il gruppo `(sviluppo)` è protetto con `__DEV__` e un test lo controlla.

## Apertura animata

Regia, tempi e curve sono quelli di `DESIGN.md` (sezione "Movimento") e dei token `movimento.apertura`; il prototipo approvato è `design/prototipi/movimento/`.

Tecnica (riprende ST-01, decisione T1-03): **logo vettoriale con `react-native-svg`, animato con Reanimated 4**, già installato. Niente motore 3D, niente Rive o Lottie: il logo resta un vettore nitido a ogni misura, i tempi sono quelli del prototipo e la stessa tecnica funziona su iPhone, Android e sito. Il riflesso è un gradiente dentro il riempimento del logo (non un elemento sopra), quindi per costruzione non può uscire dalle forme. Prima di costruire l'apertura, una prova misura la fluidità (decisione T1-03): in build di rilascio, almeno 55 fotogrammi al secondo di media e nessuno oltre 32 ms; primo filtro sull'emulatore Android di EAS e sul sito con CPU rallentata 4 volte, conferma su un telefono vero con la build di prova. Sotto soglia si passa a Skia (`@shopify/react-native-skia`) solo sui telefoni (sul sito Skia pesa alcuni MB), e la decisione si scrive in un ADR. Due limiti noti da provare subito: React Native SVG non ha `transform-box`, quindi i perni delle forbici li calcola lo script che genera il logo; animare un gradiente con `useAnimatedProps` non è garantito su Android e sul sito, dove il ripiego è un `.web.tsx` con Web Animations, come nel prototipo.

Comportamento:

- La schermata di avvio di sistema (splash) è solo il colore `sfondo-profondo`: il primo fotogramma dell'animazione è identico, quindi il passaggio non si vede. Da Android 12 il sistema mostra sempre un'icona al centro della splash: si usa un'immagine trasparente, verificata in build.
- Sul sito l'HTML statico mostra già il fondo `sfondo-profondo`, mai la Home per un attimo; la scelta tra versione completa e breve si fa dopo il montaggio, quando si può leggere `localStorage`.
- **Versione completa** (circa 2,9 s) alla prima apertura dopo l'installazione o un aggiornamento; **breve** (circa 1,1 s) nelle altre. L'app ricorda l'ultima versione vista nel salvataggio locale.
- **Caricamento con le forbici**: segue l'avanzamento vero dell'avvio, in tre passi (font, sessione salvata, primi dati della Home). Se un passo non finisce entro la durata dell'animazione, alla fine il logo sale comunque e sotto compaiono gli skeleton della Home: mai una seconda attesa sul logo.
- Finale: il logo sale e si rimpicciolisce fino al posto e alla misura del logo nell'intestazione della Home, che compare sotto.
- Se l'utente apre un collegamento (per esempio dall'email), dopo l'apertura arriva alla schermata giusta, non alla Home.
- Con "riduci movimento": logo fermo e dissolvenza verso la Home.
- Sul sito l'apertura completa compare solo alla prima visita; dopo, la breve.
- Lo screen reader annuncia "Galluccio Parrucchieri, caricamento" e poi la Home.

## Navigazione

```
(cliente)                 barra del menu: Home · Prenota · Carta · Profilo
  index                   Home, aperta a tutti
  prenota                 "Arriva con la prossima versione", richiede accesso
  carta                   "Arriva con la prossima versione", richiede accesso
  profilo/…               profilo e dati personali; richiede accesso
accesso/…                 benvenuto, email, registrazione, codice, password
informativa, termini      pagine pubbliche, aperte anche senza account
(sviluppo)/catalogo       catalogo dei componenti, solo nelle build di sviluppo
```

- `src/app/index.tsx` (pagina provvisoria di oggi) sparisce: risponderebbe allo stesso indirizzo `/` della Home in `(cliente)/index.tsx`.
- Informativa e termini sono **pagine pubbliche** alla radice: la registrazione le apre prima che l'account esista, e sul sito diventano l'indirizzo web che gli store chiedono per l'informativa.

- Il cambio di scheda non ha animazioni (DESIGN.md, `expo-animation`). Le altre schermate usano le transizioni di sistema.
- **Ritorno dopo l'accesso**: chi tocca Prenota, Carta o Profilo senza essere entrato arriva al benvenuto (le voci del menu restano visibili); dopo l'accesso o la registrazione torna alla scheda toccata (criterio 1 dei requisiti). Si salva una **chiave da un elenco chiuso** (`prenota`, `carta`, `profilo`), mai un percorso, così non può diventare un reindirizzamento verso un altro sito; una chiave sconosciuta porta alla Home. La chiave sta in memoria sul telefono e in `sessionStorage` sul sito, perché Google e Apple ricaricano la pagina. Un solo `vaiDopoAccesso()` sostituisce i ritorni a `/profilo` scritti oggi nelle schermate di accesso.
- "Dai prima un'occhiata" sul benvenuto porta alla Home senza account.
- Su schermo medio e largo le schermate del cliente restano a una colonna centrata, con la barra del menu in basso; la barra laterale è solo del gestionale (tappa 3). Era la proposta T1-05, poi sostituita da SW-01: da 900 punti il menu del cliente è una barra in alto (`DESIGN.md`, "Sito web e schermi larghi").

### Dati

- Le schermate leggono i dati con TanStack Query (skill `expo-data-fetching`), con un solo client in `src/lib/dati/`: cache condivisa tra Home e profilo, errori e "Riprova" per sezione, dati freschi per 5 minuti, nuova lettura al ritorno in primo piano (`AppState`) e trascinando in giù. L'apertura può far partire i primi dati della Home, che la Home trova già in cache.

## Accesso

Schermate 1 – 5 di `design/riferimenti/cliente-accesso.jpg`. La logica esiste già (`src/lib/accesso/`, [`../guida/accesso.md`](../guida/accesso.md)) e non cambia: cambiano solo le schermate.

- **Benvenuto**: logo largo 200, titolo, tre pulsanti di accesso della stessa misura, "Dai prima un'occhiata". Sotto, "Continuando accetti i termini e confermi di aver letto l'informativa" con i collegamenti (l'informativa si legge, non si accetta: art. 13 GDPR): con Google e Apple non c'è la casella della registrazione. Data e versione dell'accettazione si salvano quando arrivano i testi veri (ST-09, tappa 6).
- **Google e Apple** compaiono solo se il server li ha accesi: l'app legge le impostazioni pubbliche di Auth (`/auth/v1/settings`) all'avvio, con un tempo massimo e senza fermare l'avvio; senza risposta si mostra solo l'email. Apple si accende solo insieme alla revoca del suo token all'eliminazione dell'account (BE-04). Oggi sono spenti (BE-04), quindi si vede solo il pulsante email, centrato. Quando si accendono, compaiono senza aggiornare l'app. Su iPhone, se c'è Google c'è anche Apple (linea guida 4.8): se il server ha acceso solo Google, l'app non lo mostra e lo segnala nei log di sviluppo.
- **Registrazione**: nome, cognome, email, password, data di nascita (senza "facoltativo", ma non obbligatoria: oggi `src/lib/accesso/validazione.ts` la pretende e va corretto, con test), casella obbligatoria per informativa e termini (con i collegamenti), casella facoltativa e non spuntata per auguri e sconti (F1-12). Gli errori compaiono sotto il campo, in testo; il pulsante resta attivo e al tocco porta al primo errore.
- **Codice**: sei caselle, incolla e completamento automatico dal sistema (`textContentType="oneTimeCode"`, `autoComplete="one-time-code"`), "Invia di nuovo" attivo dopo 60 secondi con il conto alla rovescia.
- **Password dimenticata**: come oggi, con le nuove schermate.
- La tastiera non copre mai il pulsante principale; "Invio" sulla tastiera passa al campo dopo.
- Testi dei messaggi d'errore: quelli di `src/lib/accesso/errori.ts`, riletti con la checklist anti "aspetto IA" (DESIGN.md, "Testi").

## Home

Schermate 6 e 7 di `design/riferimenti/cliente-home.jpg`, con i dati del database.

| Sezione           | Dati                                                           | Se manca                                    | Skeleton |
| ----------------- | -------------------------------------------------------------- | ------------------------------------------- | -------- |
| Intestazione      | logo alto 64; campanella (tappa 5: oggi nascosta)              | —                                           | no       |
| Saluto            | nome del profilo; visitatore: saluto senza nome                | —                                           | sì       |
| Prossimo appunt.  | primo appuntamento `prenotato` non ancora finito del cliente   | sezione assente                             | sì       |
| Contatti rapidi   | WhatsApp, telefono, mappa, Instagram da `impostazioni_salone`  | la tessera di un contatto vuoto non compare | sì       |
| Barbieri          | barbieri attivi, in ordine, con foto e specialità              | sezione assente se nessuno                  | sì       |
| Orari e indirizzo | orario del salone (`orari_settimanali` senza barbiere), indir. | "Orari non disponibili"                     | sì       |
| Logo in fondo     | logo largo 150, sopra i contatti                               | —                                           | no       |

- La card del prossimo appuntamento mostra servizio, barbiere, giorno e ora; in questa tappa non ha pulsanti (arrivano nella tappa 2). Resta finché l'appuntamento non è finito. Se nel frattempo il barbiere o il servizio sono stati disattivati, la RLS li nasconde al cliente: la card mostra giorno e ora con un testo di ripiego al posto del nome, mai un vuoto.
- Il giorno di oggi è evidenziato negli orari; gli orari si mostrano nel fuso del salone (`impostazioni_salone.fuso_orario`), non in quello del telefono.
- Contatti rapidi: WhatsApp apre `https://wa.me/<numero>`, telefono `tel:`, mappa `https://maps.apple.com/?q=…` su iPhone e il collegamento di Google Maps altrove, Instagram `https://instagram.com/<nome>`. Sono collegamenti `https`: aprono l'app se c'è, il sito se no. Niente `canOpenURL`, che richiederebbe di dichiarare gli schemi delle altre app.
- La Home non dice "aperto ora" né "chiuso": le chiusure straordinarie oggi le legge solo lo staff (il motivo può essere personale). Mostra solo gli orari della settimana.
- Card indirizzo al posto della mappa disegnata (T1-01): indirizzo e pulsante "Indicazioni".
- Errore di rete: la sezione che non si carica mostra "Non riesco a caricare, riprova" con un pulsante; le altre restano. Trascinando in giù si ricarica tutto.
- Dati letti una volta all'apertura e a ogni ritorno in primo piano dopo più di 5 minuti; nessun aggiornamento in tempo reale in questa tappa.
- Le foto dei barbieri arrivano dallo Storage pubblico in misura ridotta (`/storage/v1/render/image/`, che toglie anche i metadati EXIF) e restano in cache (`expo-image`).

## Profilo

Schermate 18 e 21 di `design/riferimenti/cliente-carta-profilo.jpg`, senza la parte sulle notifiche (tappa 2).

- **Intestazione**: avatar con iniziali, nome, email.
- **Dati personali**: nome, cognome, data di nascita, telefono. Si salvano con un pulsante, con gli stessi controlli della registrazione; l'email non si cambia da qui in questa tappa.
- **Data di nascita mancante**: se manca (accesso con Google o Apple, o lasciata vuota), una card in cima al profilo la chiede una volta, spiegando che serve per gli auguri; "Non ora" la nasconde per sempre su quel dispositivo e la data resta modificabile dai dati personali.
- **Auguri e sconti**: interruttore del consenso (F1-12), con una riga che dice cosa si riceve. Acceso dal cliente, aggiorna `consenso_promozioni` e la data. Spento, il salone non manda auguri né sconti; gli avvisi sugli appuntamenti arrivano comunque (lo dice la riga sotto).
- **Il salone**: indirizzo, telefono, WhatsApp, Instagram, orari, dallo stesso dato della Home (`src/lib/salone/`, stessa cache).
- **Informativa privacy** e **Termini**: le pagine pubbliche `/informativa` e `/termini`, con un testo provvisorio dichiarato come tale, finché ST-09 non dà i testi veri (tappa 6). Le stesse pagine si aprono dalla registrazione e dal benvenuto.
- **Scarica i miei dati**: produce un file JSON con tutti i dati personali dell'account (vedi "Migrazione 0014"), generato dal database. Su telefono il file si scrive nella cache, si apre il pannello di condivisione del sistema e il file si cancella subito dopo su iPhone, al prossimo scarico o alla prossima apertura dell'app su Android (che legge il file dopo; revisione di Home e profilo, A1); sul sito si scarica il file e l'URL temporaneo si libera. Il contenuto non finisce mai nei log.
- **Esci** ed **Elimina account**: come oggi, con la conferma in un pannello dal basso ("Sì, elimina il mio account" / "No, lo tengo") e il testo che dice cosa si perde.

## Backend

### Migrazione 0013: contatti del salone e foto dei barbieri

- `impostazioni_salone` riceve i contatti: indirizzo (una riga), città, telefono, WhatsApp, Instagram (nome utente), latitudine e longitudine facoltative. Tutti facoltativi: un contatto vuoto non compare nell'app. Controlli nel database: telefono e WhatsApp in formato internazionale (`+39…`, solo cifre dopo il più, da 8 a 15), nome Instagram con i soli caratteri ammessi (lettere, cifre, punto, trattino basso, fino a 30), coordinate nei limiti e **insieme o nessuna delle due**, testi con lunghezza massima.
- Leggibili da tutti (sono pubblici per natura), modificabili solo dal proprietario, come il resto della tabella. Attenzione: l'`update` su `impostazioni_salone` è concesso **per colonna** (migrazione 0003): le colonne nuove vanno aggiunte al grant, altrimenti nemmeno il proprietario le può cambiare.
- Bucket di Storage **pubblico in lettura** per le foto del salone (`salone-pubblico`), cartella `barbieri/`; scrittura e cancellazione solo del proprietario, solo immagini (JPEG, PNG, WebP), al massimo 5 MB. Nessuna policy di lettura per i visitatori su `storage.objects`: il bucket pubblico basta e non permette di elencare i file. Ogni foto nuova ha un nome nuovo (per esempio con un identificativo casuale): la cache di Cloudflare sui percorsi pubblici non si svuota da sola. `barbieri.foto_percorso` resta il percorso nel bucket, con un controllo di formato (`barbieri/<nome>.jpg|png|webp`, niente `..`).
- Chi controlla cosa: cartella ed estensione le controllano le **policy** su `storage.objects` (si provano in pgTAP); tipo di file e misura massima li controlla il **servizio Storage** al caricamento, non Postgres, quindi si provano con chiamate HTTP vere allo Storage locale (prova di robustezza). Primo passo della PR: verificare che creare il bucket in una migrazione funzioni anche nel job CI del database, che oggi avvia solo Postgres, e con `infra/scripts/migrazioni.sh`.
- Trasformazione delle immagini accesa anche in locale (`supabase/config.jsonc`); in produzione è già attiva.
- Test pgTAP per ruolo (visitatore, cliente, barbiere, proprietario) e casi limite (numeri senza prefisso, troppo lunghi, emoji, una sola coordinata, coordinate fuori scala, Instagram con caratteri vietati, percorso fuori cartella o con estensione sbagliata). Aggiornata la fotografia dei permessi (`0006_permessi.test.sql`) e il seed con contatti e una foto di prova.
- Prova di robustezza: aggiornamenti concorrenti dei contatti da più sessioni del proprietario, con valori validi e non validi (solo i rifiuti previsti, la riga resta sempre valida); caricamento e cancellazione in parallelo della stessa foto; file non immagine o troppo grande rifiutati dallo Storage.

### Migrazione 0014: scarico dei dati personali

- Funzione `esporta_miei_dati()`, chiamabile da **ogni account collegato** (anche barbieri e proprietario hanno diritto ai propri dati) e solo per i dati suoi. Restituisce un JSON con tutti i dati personali che il salone tiene su quella persona (GDPR, articoli 15 e 20; decisione T1-06):
  - `versione` del formato e data di generazione;
  - account: email, data di creazione, modi di accesso collegati (email, Google, Apple), da `auth.users` e dalle identità;
  - profilo: nome, cognome, data di nascita, telefono, consenso a auguri e sconti con la sua data;
  - appuntamenti propri: servizio, barbiere, inizio e fine, stato, prezzo, data di annullamento, nome e telefono scritti dal salone. Le note sugli appuntamenti non esistono più (decisione di Matteo del 10/12/2026, migrazione 0015).
- Esclusi: `creato_da` e ogni dato di altre persone.
- `security definer` con `search_path` vuoto, lettura filtrata per `auth.uid()`: serve perché deve leggere `auth.users` e i nomi di barbieri e servizi disattivati, che la RLS nasconde al cliente. Un utente senza account o un token senza utente riceve un errore. Esecuzione concessa solo ad `authenticated`, tolta a `anon` e `public` (fotografia dei permessi aggiornata).
- Test pgTAP: ogni ruolo vede solo i propri dati; un profilo appena creato restituisce un JSON valido con elenchi vuoti; appuntamenti di altri e del cliente senza app mai inclusi; barbiere o servizio disattivati compaiono col nome.
- Prova di robustezza: con 1.000 appuntamenti la funzione risponde sotto i 200 ms; scarico in parallelo all'eliminazione dell'account (nessun errore inatteso, mai dati di un altro).

Le regole sui permessi dei barbieri (F1-07) non cambiano in questa tappa: arrivano con l'agenda (tappa 3), quando servono.

## Regole di dominio

- Nessun valore del salone nel codice: contatti, orari, barbieri e foto arrivano dal database. Il seed ha solo dati di prova.
- Orari mostrati nel fuso del salone, in formato 24 ore (`9:00 – 13:00`), giorni a tre lettere.
- Il nome mostrato nel saluto è il `nome` del profilo; se manca, il saluto non ha nome.
- Il consenso a auguri e sconti lo dà solo il cliente; nessuna schermata lo presenta come obbligatorio.

## Prestazioni

- Su un Android di fascia media dichiarato nella guida di prova, in build di rilascio: Home pronta entro 3 secondi dalla prima immagine dell'app con l'apertura breve, entro 4 con quella completa (che da sola dura 2,9 secondi).
- Animazioni dell'apertura e pressione dei pulsanti: almeno 55 fotogrammi al secondo di media, nessuno oltre 32 ms (build di rilascio, non in sviluppo).
- Sito: pacchetto JavaScript iniziale misurato e scritto nella guida, per accorgersi quando cresce (prima misura nella PR dei componenti di base, con le icone).

## Criteri di accettazione

La tappa 1 è pronta quando, su iPhone, Android e sito (iPhone: simulatore iOS con una build di EAS, che non richiede l'account Apple, finché non c'è TestFlight):

1. All'apertura il logo si anima come nel prototipo, senza riquadri attorno e con il riflesso dentro le forme; la seconda apertura usa la versione breve; con "riduci movimento" il logo è fermo.
2. Il passaggio dalla schermata di avvio di sistema all'animazione non si vede.
3. Un visitatore entra con "Dai prima un'occhiata", vede Home con barbieri, orari e contatti del database; toccando Prenota arriva all'accesso e, dopo, torna su Prenota.
4. Un cliente nuovo si registra con email e codice, senza data di nascita e senza consenso, ed entra; il profilo gli chiede la data una volta.
5. I pulsanti di Google e Apple compaiono solo quando il server li ha accesi, senza aggiornare l'app.
6. Un cliente con un appuntamento futuro lo vede nella card oro in Home.
7. Cambiando telefono, orari o un barbiere nel database, la Home lo mostra a una nuova apertura dell'app, al ritorno in primo piano dopo più di 5 minuti o trascinando in giù, senza aggiornare l'app.
8. Il cliente modifica i suoi dati, accende e spegne il consenso (la data cambia nel database), scarica i suoi dati, esce ed elimina l'account.
9. Durante ogni caricamento si vedono skeleton con la forma del contenuto; senza rete compare un messaggio con "Riprova", mai uno schermo vuoto.
10. Ogni schermata usa solo token e componenti; il lint fallisce su un colore scritto a mano in una schermata.
11. Con VoiceOver e TalkBack ogni controllo ha un nome; con il testo di sistema al 130% nulla si taglia e al 200% il testo resta leggibile e ogni azione raggiungibile; contrasti come in `DESIGN.md`.
12. `npm run verify`, `db:test`, `db:controlli` e `db:stress` passano; la revisione critica di fine tappa (regola 10) è fatta e i problemi trovati sono corretti.

## Decisioni di questa tappa

Scritte in [`../decisioni-aperte.md`](../decisioni-aperte.md), sezione "Tappa 1":

- **T1-01** mappa in Home: card indirizzo ora, mappa disegnata con l'indirizzo vero (tappa 6).
- **T1-02** come Matteo prova la tappa: build Android installabile e sito di prova, iPhone con TestFlight quando c'è l'account Apple.
- **T1-03** tecnica dell'apertura animata: `react-native-svg` e Reanimated, con prova di fluidità (riprende ST-01).
- **T1-04** icona dell'app: logo completo su nero (deciso da Matteo).
- **T1-05** menu del cliente su schermo medio e largo: sostituita da SW-01 (barra in alto da 900 punti).
- **T1-06** contenuto dello scarico dei dati: tutti i dati personali dell'account, note comprese.
