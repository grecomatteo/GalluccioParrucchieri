# Tappa 1: fondamenta e aspetto

Specifica della prima tappa. Riprende [`requisiti-prodotto.md`](requisiti-prodotto.md) (sezioni "Apertura e accesso", "Home", "Profilo", "Aspetto, velocità, accessibilità") e non la ripete: qui c'è solo ciò che serve per costruire e provare la tappa. Regole visive in [`../../DESIGN.md`](../../DESIGN.md), parole in [`../../CONTEXT.md`](../../CONTEXT.md). Il piano con le PR è in [`../piano/tappa-1-fondamenta.md`](../piano/tappa-1-fondamenta.md).

Stato: proposta del 10/12/2026, scritta sui requisiti approvati da Matteo lo stesso giorno.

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

## Design system nel codice

### Tema

- Un solo punto di ingresso: `import { tema } from '@/theme'`. Contiene colori, font, stili di testo, spazi, raggi, misure, movimento, ombre, larghezze, misure del logo e della carta.
- Il tema **legge `design/tokens.json`**, non ne copia i valori: un solo posto da cambiare. Un test controlla che ogni voce dei token usata dall'app esista e abbia il tipo giusto, e che ogni colore del tema rispetti i contrasti dichiarati in `DESIGN.md`.
- Poiché `design/tokens.json` entra nell'app, la regola della CI leggera cambia: un cambio a quel file fa partire la CI completa (`scripts/ci-changes.js`, con test).
- Il lint vieta colori (`#…`, `rgb(…)`), font e misure di testo scritti a mano fuori da `src/theme/`. Le eccezioni sono commentate riga per riga.
- Tema unico scuro: l'app ignora il tema chiaro del sistema (`userInterfaceStyle: "dark"` in `app.json`). Colori di splash, barra di stato e barra di sistema Android dal tema.

### Font

- Saira Semi Condensed 900 per i titoli, Barlow 500, 600, 700, 800 per il testo, dai pacchetti `@expo-google-fonts/*` (licenza OFL).
- Su iPhone e Android i font sono **dentro l'app** (plugin `expo-font` in `app.json`), così non c'è un attimo con il font di sistema. Sul sito si caricano con `useFonts`, e l'apertura copre il caricamento.
- I nomi dei font cambiano tra le piattaforme: li risolve il tema, nessun componente li conosce.
- Il testo segue la dimensione di sistema fino al 130% senza tagli; i titoli grandi crescono meno (`maxFontSizeMultiplier` dal tema).

### Icone

- Phosphor con `phosphor-react-native` (che richiede `react-native-svg`). Un componente `Icona` accetta solo i nomi usati dall'app, il peso e la misura dai token, e un nome per lo screen reader (obbligatorio se l'icona è senza scritta).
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
| Pillola              | azioni brevi                        | normale, selezionata                                              |
| Riga di elenco       | profilo, orari                      | con valore, con freccia, di pericolo                              |
| Card evidenziata     | prossimo appuntamento in Home       | con dati, skeleton                                                |
| Tessera a sola icona | contatti rapidi                     | nome per lo screen reader, area 44 × 44                           |
| Avatar               | barbieri in Home, profilo           | foto, iniziali se manca la foto, skeleton                         |
| Pannello dal basso   | conferme (elimina account, esci)    | apertura, chiusura con gesto e con il velo, "riduci movimento"    |
| Barra del menu       | layout del cliente                  | voce attiva con icona piena, nome di ogni voce                    |
| Avviso in linea      | errori e messaggi                   | errore, informazione; letto dallo screen reader quando compare    |
| Skeleton             | ogni dato che arriva dalla rete     | pulsazione lenta, ferma con "riduci movimento"                    |
| Logo                 | apertura, accesso, Home             | oro, nero, bianco; misure dai token                               |

Ogni componente: solo valori del tema, area toccabile minima 44 × 44, nome per lo screen reader, test con React Native Testing Library. Un catalogo dei componenti (rotta di sviluppo `/catalogo`, presente solo nelle build di sviluppo) mostra ogni componente in ogni stato: serve per gli screenshot da far vedere a Matteo e per la revisione.

## Apertura animata

Regia, tempi e curve sono quelli di `DESIGN.md` (sezione "Movimento") e dei token `movimento.apertura`; il prototipo approvato è `design/prototipi/movimento/`.

Tecnica (riprende ST-01, decisione T1-03): **logo vettoriale con `react-native-svg`, animato con Reanimated 4**, già installato. Niente motore 3D, niente Rive o Lottie: il logo resta un vettore nitido a ogni misura, i tempi sono quelli del prototipo e la stessa tecnica funziona su iPhone, Android e sito. Il riflesso è un gradiente dentro il riempimento del logo (non un elemento sopra), quindi per costruzione non può uscire dalle forme. Prima di costruire l'apertura, una prova misura la fluidità su un Android economico; se non regge 60 fotogrammi al secondo si passa a Skia (`@shopify/react-native-skia`) solo sui telefoni, e la decisione si scrive in un ADR.

Comportamento:

- La schermata di avvio di sistema (splash) è solo il colore `sfondo-profondo`, senza immagine: il primo fotogramma dell'animazione è identico, quindi il passaggio non si vede.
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
  profilo/…               profilo, dati, informativa, termini; richiede accesso
accesso/…                 benvenuto, email, registrazione, codice, password
```

- Il cambio di scheda non ha animazioni (DESIGN.md, `expo-animation`). Le altre schermate usano le transizioni di sistema.
- **Ritorno dopo l'accesso**: chi tocca Prenota, Carta o Profilo senza essere entrato arriva al benvenuto; dopo l'accesso o la registrazione torna alla scheda toccata (criterio 1 dei requisiti). Il punto di ritorno resta in memoria, non nell'indirizzo, ed è accettato solo se è una rotta interna dell'app.
- "Dai prima un'occhiata" sul benvenuto porta alla Home senza account.
- Su schermo largo (≥ 900) le schermate del cliente restano a una colonna centrata; la barra laterale è solo del gestionale (tappa 3).

## Accesso

Schermate 1 – 5 di `design/riferimenti/cliente-accesso.jpg`. La logica esiste già (`src/lib/accesso/`, [`../guida/accesso.md`](../guida/accesso.md)) e non cambia: cambiano solo le schermate.

- **Benvenuto**: logo largo 200, titolo, tre pulsanti di accesso della stessa misura, "Dai prima un'occhiata".
- **Google e Apple** compaiono solo se il server li ha accesi: l'app legge le impostazioni pubbliche di Auth (`/auth/v1/settings`) all'avvio. Oggi sono spenti (BE-04), quindi si vede solo il pulsante email, centrato. Quando si accendono, compaiono senza aggiornare l'app. Su iPhone, se c'è Google c'è anche Apple (linea guida 4.8): se il server ha acceso solo Google, l'app non lo mostra e lo segnala nei log di sviluppo.
- **Registrazione**: nome, cognome, email, password, data di nascita (senza "facoltativo", ma non obbligatoria), casella obbligatoria per informativa e termini (con i collegamenti), casella facoltativa e non spuntata per auguri e sconti (F1-12). Gli errori compaiono sotto il campo, in testo; il pulsante resta attivo e al tocco porta al primo errore.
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
| Prossimo appunt.  | primo appuntamento `prenotato` futuro del cliente              | sezione assente                             | sì       |
| Contatti rapidi   | WhatsApp, telefono, mappa, Instagram da `impostazioni_salone`  | la tessera di un contatto vuoto non compare | sì       |
| Barbieri          | barbieri attivi, in ordine, con foto e specialità              | sezione assente se nessuno                  | sì       |
| Orari e indirizzo | orario del salone (`orari_settimanali` senza barbiere), indir. | "Orari non disponibili"                     | sì       |
| Logo in fondo     | logo largo 150, sopra i contatti                               | —                                           | no       |

- La card del prossimo appuntamento mostra servizio, barbiere, giorno e ora; in questa tappa non ha pulsanti (arrivano nella tappa 2).
- Il giorno di oggi è evidenziato negli orari; gli orari si mostrano nel fuso del salone (`impostazioni_salone.fuso_orario`), non in quello del telefono.
- Contatti rapidi: WhatsApp apre `https://wa.me/<numero>`, telefono `tel:`, mappa l'app delle mappe con l'indirizzo (Apple Maps su iPhone, Google Maps altrove), Instagram il profilo. Se l'app esterna non c'è, si apre il sito.
- Card indirizzo al posto della mappa disegnata (T1-01): indirizzo e pulsante "Indicazioni".
- Errore di rete: la sezione che non si carica mostra "Non riesco a caricare, riprova" con un pulsante; le altre restano. Trascinando in giù si ricarica tutto.
- Dati letti una volta all'apertura e a ogni ritorno in primo piano dopo più di 5 minuti; nessun aggiornamento in tempo reale in questa tappa.
- Le foto dei barbieri arrivano dallo Storage pubblico in misura ridotta e restano in cache (`expo-image`).

## Profilo

Schermate 18 e 21 di `design/riferimenti/cliente-carta-profilo.jpg`, senza la parte sulle notifiche (tappa 2).

- **Intestazione**: avatar con iniziali, nome, email.
- **Dati personali**: nome, cognome, data di nascita, telefono. Si salvano con un pulsante, con gli stessi controlli della registrazione; l'email non si cambia da qui in questa tappa.
- **Data di nascita mancante**: se manca (accesso con Google o Apple, o lasciata vuota), una card in cima al profilo la chiede una volta, spiegando che serve per gli auguri; "Non ora" la nasconde per sempre su quel dispositivo e la data resta modificabile dai dati personali.
- **Auguri e sconti**: interruttore del consenso (F1-12), con una riga che dice cosa si riceve. Acceso dal cliente, aggiorna `consenso_promozioni` e la data. Spento, il salone non manda auguri né sconti; gli avvisi sugli appuntamenti arrivano comunque (lo dice la riga sotto).
- **Il salone**: indirizzo, telefono, WhatsApp, Instagram, orari, dallo stesso dato della Home.
- **Informativa privacy** e **Termini**: pagine dell'app con un testo provvisorio dichiarato come tale, finché ST-09 non dà i testi veri (tappa 6). Le stesse pagine si aprono dalla registrazione.
- **Scarica i miei dati**: produce un file JSON con profilo, consenso e storico degli appuntamenti, generato dal database (funzione della migrazione 0014). Su telefono si apre il pannello di condivisione del sistema, sul sito si scarica il file.
- **Esci** ed **Elimina account**: come oggi, con la conferma in un pannello dal basso ("Sì, elimina il mio account" / "No, lo tengo") e il testo che dice cosa si perde.

## Backend

### Migrazione 0013: contatti del salone e foto dei barbieri

- `impostazioni_salone` riceve i contatti: indirizzo (una riga), città, telefono, WhatsApp, Instagram (nome utente), latitudine e longitudine facoltative. Tutti facoltativi: un contatto vuoto non compare nell'app. Controlli nel database: telefono e WhatsApp in formato internazionale (`+39…`, solo cifre dopo il più, da 8 a 15), nome Instagram con i soli caratteri ammessi, coordinate nei limiti, testi con lunghezza massima.
- Leggibili da tutti (sono pubblici per natura), modificabili solo dal proprietario, come il resto della tabella.
- Bucket di Storage **pubblico in lettura** per le foto del salone (`salone-pubblico`), cartella `barbieri/`; scrittura e cancellazione solo del proprietario, solo immagini (JPEG, PNG, WebP), al massimo 5 MB. `barbieri.foto` resta il percorso nel bucket.
- Test pgTAP per ruolo (visitatore, cliente, barbiere, proprietario) e casi limite (numeri senza prefisso, troppo lunghi, emoji, coordinate fuori scala, file non immagine o troppo grande, percorso fuori cartella). Aggiornata la fotografia dei permessi (`0006_permessi.test.sql`) e il seed con contatti di prova.

### Migrazione 0014: scarico dei dati personali

- Funzione `esporta_miei_dati()`, chiamabile solo da un cliente collegato, che restituisce in un JSON: profilo, consenso con la data, appuntamenti propri (servizio, barbiere, inizio, stato, prezzo). Nessun dato di altre persone, nemmeno il nome di chi ha annullato.
- `security definer` con `search_path` vuoto, lettura filtrata per `auth.uid()`; un utente senza account o un token senza utente riceve un errore.
- Test: ogni ruolo vede solo i propri dati; un profilo appena creato restituisce un JSON valido con elenchi vuoti; con 1.000 appuntamenti la funzione risponde sotto i 200 ms; prova di robustezza con eliminazione dell'account in parallelo allo scarico.

Le regole sui permessi dei barbieri (F1-07) non cambiano in questa tappa: arrivano con l'agenda (tappa 3), quando servono.

## Regole di dominio

- Nessun valore del salone nel codice: contatti, orari, barbieri e foto arrivano dal database. Il seed ha solo dati di prova.
- Orari mostrati nel fuso del salone, in formato 24 ore (`9:00 – 13:00`), giorni a tre lettere.
- Il nome mostrato nel saluto è il `nome` del profilo; se manca, il saluto non ha nome.
- Il consenso a auguri e sconti lo dà solo il cliente; nessuna schermata lo presenta come obbligatorio.

## Prestazioni

- Apertura a freddo fino alla Home pronta sotto i 3 secondi su un Android di fascia media in build di rilascio, animazione compresa.
- Animazioni dell'apertura e pressione dei pulsanti senza fotogrammi persi (prova su build di rilascio, non in sviluppo).
- Sito: pacchetto JavaScript iniziale misurato e scritto nella guida, per accorgersi quando cresce.

## Criteri di accettazione

La tappa 1 è pronta quando, su iPhone, Android e sito:

1. All'apertura il logo si anima come nel prototipo, senza riquadri attorno e con il riflesso dentro le forme; la seconda apertura usa la versione breve; con "riduci movimento" il logo è fermo.
2. Il passaggio dalla schermata di avvio di sistema all'animazione non si vede.
3. Un visitatore entra con "Dai prima un'occhiata", vede Home con barbieri, orari e contatti del database; toccando Prenota arriva all'accesso e, dopo, torna su Prenota.
4. Un cliente nuovo si registra con email e codice, senza data di nascita e senza consenso, ed entra; il profilo gli chiede la data una volta.
5. I pulsanti di Google e Apple compaiono solo quando il server li ha accesi, senza aggiornare l'app.
6. Un cliente con un appuntamento futuro lo vede nella card oro in Home.
7. Cambiando telefono, orari o un barbiere nel database, la Home lo mostra alla riapertura senza aggiornare l'app.
8. Il cliente modifica i suoi dati, accende e spegne il consenso (la data cambia nel database), scarica i suoi dati, esce ed elimina l'account.
9. Durante ogni caricamento si vedono skeleton con la forma del contenuto; senza rete compare un messaggio con "Riprova", mai uno schermo vuoto.
10. Ogni schermata usa solo token e componenti; il lint fallisce su un colore scritto a mano in una schermata.
11. Con VoiceOver e TalkBack ogni controllo ha un nome; con il testo di sistema al 130% nulla si taglia; contrasti come in `DESIGN.md`.
12. `npm run verify`, `db:test`, `db:controlli` e `db:stress` passano; la revisione critica di fine tappa (regola 10) è fatta e i problemi trovati sono corretti.

## Decisioni di questa tappa

Scritte in [`../decisioni-aperte.md`](../decisioni-aperte.md), sezione "Tappa 1":

- **T1-01** mappa in Home: card indirizzo ora, mappa disegnata con l'indirizzo vero (tappa 6).
- **T1-02** come Matteo prova la tappa: build Android installabile e sito di prova, iPhone con TestFlight quando c'è l'account Apple.
- **T1-03** tecnica dell'apertura animata: `react-native-svg` e Reanimated, con prova di fluidità (riprende ST-01).
