# Design system

Fonte unica delle regole visive dell'app e del sito di Galluccio Parrucchieri. I valori esatti sono in [`design/tokens.json`](design/tokens.json); le schermate di riferimento approvate da Matteo sono in [`design/riferimenti/`](design/riferimenti/); il logo è in [`design/logo/`](design/logo/).

Stato: direzione visiva, font, colori, icone, menu e componenti approvati da Matteo sulla terza versione delle anteprime (10/12/2026). Il tema nel codice (`src/theme/`) nasce nella tappa 1 e riprende questi valori uno a uno.

## Regole che valgono sempre

- Ogni schermata usa solo token e componenti del design system: niente colori, spazi, font, raggi o durate scritti a mano nel codice.
- Un componente nuovo nasce nel design system, non dentro una schermata.
- Durante i caricamenti si usano skeleton con la forma del contenuto in arrivo, mai schermate vuote o spinner generici dove uno skeleton è meglio.
- Accessibilità: contrasto WCAG 2.1 AA, aree toccabili di almeno 44 × 44 pt, testo che segue la dimensione scelta dal sistema, rispetto di "riduci movimento".
- Icone di una sola famiglia, mai disegnate a mano (vedi [Icone](#icone)).
- Testi in italiano, chiari e brevi, rivisti contro l'aspetto "scritto da IA".

## Identità

Un salone da barbiere, nero e oro. Il fondo è quasi nero, il testo è un bianco caldo, l'oro compare poco e sempre per lo stesso motivo. I titoli sono grandi, in maiuscolo, nel carattere del logo. L'organizzazione delle schermate segue le immagini di riferimento scelte da Matteo.

Tre cose rendono riconoscibile l'app e non vanno diluite:

1. **Titoli enormi e compatti**, con il punto o il punto interrogativo finale in oro ("COSA FACCIAMO?").
2. **Un solo oro pieno**, senza sfumature, su fondo scuro.
3. **Il selezionato è chiaro**: la riga o il giorno scelti diventano bianco caldo con testo nero, l'oro resta per l'azione.

## Logo

- Si usa sempre il **logo completo**: forbici, scritta "Galluccio Parrucchieri" e "L.G. Hair Style". Mai solo le forbici, mai ritagliato.
- Nell'app e sul sito si usa la versione **oro pieno** (`galluccio-oro-piatto.svg`) ricolorata nell'oro dell'interfaccia (`#EBB526`): alle misure di un telefono resta nitida, mentre la texture si impasta. La versione con texture (`galluccio-oro-texture.png`) è per superfici grandi, come la stampa o un'immagine di copertina.
- Sopra l'oro e sopra i fondi chiari si usa `galluccio-nero.svg`. In contesti a un colore (stampa, icone di sistema) `galluccio-bianco.svg` o `galluccio-nero.svg`.
- Attorno al logo resta libero almeno un quarto della sua altezza. Non si deforma e non gli si mette un'ombra. L'unico cambio di colore ammesso è quello tra oro, nero e bianco.

Il logo ha la misura che avrebbe su un telefono vero, non quella che riempie lo spazio. Misure in punti su uno schermo largo 390 (token `logo`):

| Dove                               | Misura      | Posizione                                   |
| ---------------------------------- | ----------- | ------------------------------------------- |
| Apertura                           | largo 230   | Al centro dello schermo                     |
| Benvenuto e accesso                | largo 200   | In alto, al centro                          |
| Intestazione della Home            | alto 64     | Al centro, con la campanella a destra       |
| Fondo della Home, sopra i contatti | largo 150   | Al centro                                   |
| Carta fedeltà                      | largo 170   | In alto a sinistra, nero sull'oro           |
| Barra laterale su schermo largo    | largo 150   | In alto                                     |
| Gestionale su telefono             | nessun logo | L'intestazione dice "Gestionale" e il ruolo |

Le altre schermate del cliente non ripetono il logo: lo si vede all'apertura, in Home e sulla carta.

## Icone

- Interfaccia: **Phosphor** (licenza MIT), nell'app con `phosphor-react-native`. Peso `regular` di base, `bold` dentro i pulsanti piccoli, `fill` per la voce attiva del menu e per le icone grandi senza scritta.
- Marchi (Apple, Google, WhatsApp, Instagram): il segno originale del marchio, mai un'icona che gli somiglia. Apple è nera su bianco o bianca su nero, con l'artwork ufficiale; la "G" di Google resta nei suoi quattro colori su fondo bianco; WhatsApp e Instagram sono il glifo ufficiale bianco: le loro regole vietano di cambiarne il colore, quindi niente `testo`. File, fonti e regole in [`assets/marchi/`](assets/marchi/README.md).
- Un'icona senza scritta è ammessa solo se il segno è universale (telefono, mappa, WhatsApp, Instagram, chiudi, indietro). Ha sempre un nome per lo screen reader e un'area toccabile di almeno 44 × 44.
- Misure: 22 nelle righe, 26 nel menu, 30 nelle tessere a sola icona.

## Colori

Tema unico scuro. Valori e uso in `design/tokens.json`, gruppo `colore`.

| Token              | Valore    | Contrasto sul fondo | Uso                                              |
| ------------------ | --------- | ------------------- | ------------------------------------------------ |
| `sfondo`           | `#0E0E0E` |                     | Fondo delle schermate                            |
| `superficie`       | `#1A1A1A` |                     | Card, righe, campi, barra del menu               |
| `superficie-alta`  | `#242424` |                     | Avatar, tessere, blocchi del calendario          |
| `bordo`            | `#2B2B2B` | 1,4:1 (decorativo)  | Filo di card e separatori                        |
| `bordo-forte`      | `#6B6964` | 3,5:1               | Contorno di campi, radio, caselle                |
| `testo`            | `#F4F1EA` | 17,1:1              | Testo principale; fondo del selezionato          |
| `testo-secondario` | `#A8A6A0` | 7,9:1               | Descrizioni, etichette                           |
| `testo-tenue`      | `#85837D` | 5,1:1               | Segnaposto, menu non attivo, ore del calendario  |
| `oro`              | `#EBB526` | 10,3:1              | Azione principale e stato "adesso"               |
| `pericolo`         | `#FF7A6B` | 7,6:1               | Disdire, eliminare, non venuto                   |
| `fondo-marchi`     | `#FFFFFF` | 19,3:1              | Solo dietro i marchi di Apple e Google           |
| `bordo-marchi`     | `#747775` | 4,3:1               | Filo dei pulsanti con i marchi di Apple e Google |

Regole:

- **L'oro ha un solo ruolo**: l'azione principale della schermata e ciò che è attivo adesso (appuntamento in corso, timbro preso, interruttore acceso). Non si usa per decorare, per i titoli o per più pulsanti nella stessa vista.
- Sopra l'oro il testo è `su-oro` (`#0E0E0E`, 10,3:1). Niente testo bianco sull'oro.
- Niente sfumature su pulsanti e card. L'unica sfumatura ammessa è il velo che sfuma il contenuto sotto un pulsante fisso in basso.
- Il `bordo` è decorativo: un controllo che si riconosce solo dal contorno usa `bordo-forte`.
- Il rosso `pericolo` compare solo su azioni distruttive e sul "non venuto". Mai per attirare l'attenzione.
- Uno stato non si comunica mai con il solo colore: c'è sempre anche un testo o un'icona.

## Tipografia

In tutta l'app ci sono **due font**. Le differenze dentro il testo piccolo sono pesi dello stesso font, non font diversi. Vedi [`design/riferimenti/mappa-dei-font.jpg`](design/riferimenti/mappa-dei-font.jpg).

| Ruolo           | Font                 | Dove                                                                   |
| --------------- | -------------------- | ---------------------------------------------------------------------- |
| Font dei titoli | Saira Semi Condensed | Titoli, prezzi, numeri grandi. Sempre peso 900 e maiuscolo             |
| Font del testo  | Barlow               | Nomi, descrizioni, orari, pulsanti, etichette. Pesi 500, 600, 700, 800 |

Entrambi hanno licenza SIL Open Font 1.1 e si possono includere nell'app.

Stili di testo (misure in punti, token `testo`):

| Stile        | Font   | Misura | Peso | Uso                                                             |
| ------------ | ------ | ------ | ---- | --------------------------------------------------------------- |
| `titolo-xl`  | titoli | 82     | 900  | Conferma della prenotazione                                     |
| `titolo-l`   | titoli | 60     | 900  | Titolo su due righe                                             |
| `titolo-m`   | titoli | 46     | 900  | Titolo di schermata                                             |
| `titolo-s`   | titoli | 28     | 900  | Titolo di sezione                                               |
| `numero`     | titoli | 26     | 900  | Prezzi, giorno del mese                                         |
| `riga`       | testo  | 18     | 800  | Nome in una riga o in una card                                  |
| `pulsante`   | testo  | 17     | 800  | Testo dei pulsanti                                              |
| `corpo`      | testo  | 16     | 500  | Frasi                                                           |
| `secondario` | testo  | 14     | 500  | Descrizione sotto un nome, in `testo-secondario`                |
| `etichetta`  | testo  | 12     | 700  | Scritta piccola sopra un titolo: maiuscolo, lettere distanziate |

Regole:

- Un solo titolo grande per schermata. Interlinea stretta (0,86 – 0,92): se una lettera accentata tocca la riga sopra, si allarga l'interlinea di quel titolo.
- Il testo piccolo non scende sotto i 12 pt.
- Orari, prezzi e contatori usano le cifre a larghezza fissa, così le colonne restano allineate.
- L'`etichetta` in maiuscolo si usa con parsimonia: una per gruppo, non su ogni riga.
- Un titolo non va mai a capo in modo imprevisto: se non entra, si accorcia il testo, non la misura.

### Cambiare font

Il font del testo è una voce sola (`font.testo.famiglia`), quello dei titoli un'altra (`font.titoli.famiglia`). Nessun componente nomina un font. Per passare, per esempio, da Barlow a Inter:

1. si cambia la voce in `design/tokens.json` e nel tema dell'app;
2. si aggiungono i file del nuovo font tra quelli caricati dall'app;
3. si riguardano le schermate di riferimento: un font più largo o più stretto sposta gli a capo. Barlow è stretto, quindi le misure qui sopra sono tarate su di lui; con un font più largo `riga`, `corpo` e `secondario` scendono di circa 1 pt.

Il cambio arriva agli utenti con un normale aggiornamento dell'app.

## Spazi, raggi, misure

- Scala degli spazi: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Margine laterale delle schermate: 20.
- Stretto dentro un gruppo (8 – 12), largo tra gruppi (24 – 32). Sopra un titolo di sezione c'è più spazio che sotto.
- Raggi: 8 i blocchi del calendario, 14 campi, orari e pulsanti piccoli, 18 righe e pulsanti, 24 le card grandi, 28 barra del menu e pannelli. Un elemento dentro un altro ha il raggio più piccolo del contenitore.
- Area toccabile minima 44 × 44. Pulsante principale alto 54, secondario 48, campo 52, avatar 60.
- L'azione principale sta in basso, dove arriva il pollice.
- Ombre solo per ciò che galleggia sopra la pagina (barra del menu, barra di riepilogo, pulsante "+"). Le card non hanno ombra: si staccano per colore.

## Componenti

Ogni componente esiste una volta sola e legge i token. Stati da prevedere per tutti i controlli: normale, premuto, selezionato, disabilitato, in caricamento, errore.

| Componente             | Aspetto                                                                                                                                                                                                | Note                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Titolo di schermata    | `titolo-m` o `titolo-l`, con punto finale in oro                                                                                                                                                       | Uno per schermata                                                                                                                             |
| Etichetta              | `etichetta` in `testo-secondario`                                                                                                                                                                      | Sopra il titolo o sopra un gruppo                                                                                                             |
| Pulsante principale    | Fondo oro, testo `su-oro`, raggio 18, alto 54                                                                                                                                                          | Uno per schermata                                                                                                                             |
| Pulsante secondario    | Fondo `superficie`, filo `bordo`, testo chiaro                                                                                                                                                         |                                                                                                                                               |
| Pulsante di pericolo   | Trasparente, testo e filo rossi                                                                                                                                                                        | Sempre con conferma in un pannello                                                                                                            |
| Pillola                | Alta 44, contorno; selezionata: fondo chiaro e testo nero                                                                                                                                              | Filtri, azioni brevi ("Sposta", "Riprenota")                                                                                                  |
| Card evidenziata       | Fondo oro, raggio 24, numero grande in trasparenza in alto a destra, tagliato dal bordo                                                                                                                | Prossimo appuntamento. Una sola per schermata                                                                                                 |
| Riga selezionabile     | Fondo `superficie`; selezionata: fondo chiaro, testo nero, spunta in oro                                                                                                                               | Servizi                                                                                                                                       |
| Riga di elenco         | Nome `riga`, sotto `secondario`, a destra numero o azione, separatore `bordo`                                                                                                                          | Clienti, storico, impostazioni                                                                                                                |
| Giorno                 | Tessera 56 – 62 di altezza: sigla del giorno e numero in `numero`; selezionato chiaro                                                                                                                  | Solo giorni prenotabili                                                                                                                       |
| Orario                 | Tessera alta 48, raggio 14; selezionato in oro                                                                                                                                                         | Si mostrano **solo gli orari liberi**, divisi in mattina e pomeriggio                                                                         |
| Primo posto libero     | Card con filo oro, icona lampo, pulsante "Prendilo"                                                                                                                                                    | Un tocco porta alla conferma                                                                                                                  |
| Avatar                 | Cerchio con foto o iniziali; selezionato con anello oro                                                                                                                                                | Barbieri, clienti                                                                                                                             |
| Campo                  | Alto 52, raggio 14, etichetta sopra, contorno `bordo-forte`                                                                                                                                            | Errore: testo rosso sotto, mai solo il bordo                                                                                                  |
| Casella                | Quadrato 24 con filo `bordo-forte`; spuntata: fondo oro e spunta `su-oro`                                                                                                                              | Consensi e scelte sì/no; tutta la riga si tocca                                                                                               |
| Interruttore           | Acceso in oro                                                                                                                                                                                          |                                                                                                                                               |
| Barra del menu         | Pillola galleggiante in basso, raggio 28, 4 voci con icona e nome; la voce attiva ha l'icona piena                                                                                                     | Cliente: Home, Prenota, Carta, Profilo, sempre in basso. Gestionale: Agenda, Clienti, Avvisi, Salone; su schermo largo diventa barra laterale |
| Barra di riepilogo     | Galleggiante in basso: riepilogo a sinistra, pulsante principale a destra                                                                                                                              | Passi della prenotazione                                                                                                                      |
| Pannello dal basso     | Raggio 28 in alto, maniglia, velo dietro                                                                                                                                                               | Conferme e dettaglio rapido                                                                                                                   |
| Avanzamento a passi    | Tre trattini sotto l'intestazione, quelli fatti in oro                                                                                                                                                 | "Passo 2 di 3"                                                                                                                                |
| Carta fedeltà          | Card oro 350 × 236, raggio 24: logo nero, nome e numero, 10 timbri (presi: cerchio nero con forbici oro; da prendere: tratteggiati; l'ultimo mostra il premio), numero dei tagli grande in trasparenza | Segue il dito e si gira: vedi [Movimento](#movimento). Nella sua schermata è l'unica card oro                                                 |
| Pulsante di accesso    | Quadrato 76 con il solo marchio: Apple, Google, busta per l'email                                                                                                                                      | Tutti e tre della stessa misura, come chiedono Apple e Google                                                                                 |
| Tessera a sola icona   | Quadrato 66 – 76, fondo `superficie`, icona piena da 30                                                                                                                                                | Contatti rapidi in Home: WhatsApp, telefono, mappa, Instagram                                                                                 |
| Campo con suggerimenti | Campo di ricerca; sotto, le righe che corrispondono, con le lettere scritte in oro; in fondo la riga tratteggiata "usa questo nome"                                                                    | Nuovo appuntamento dal gestionale: cliente dell'app o solo nome e cognome                                                                     |
| Tessera numero         | Numero in `titolo-m`, nome e confronto sotto; una sola in oro                                                                                                                                          | Numeri del salone. Mai importi in euro                                                                                                        |
| Barra di confronto     | Nome, barra orizzontale, valore a cifre fisse; la più alta in oro                                                                                                                                      | Numeri per barbiere e per servizio                                                                                                            |
| Blocco del calendario  | Raggio 8; passato attenuato, in corso in oro, futuro `superficie-alta`, fisso con icona                                                                                                                | Sotto i 38 pt di altezza una riga sola: ora, nome, servizio                                                                                   |
| Segnaposto foto        | Riquadro scuro con icona immagine                                                                                                                                                                      | Solo finché manca la foto vera                                                                                                                |
| Skeleton               | Sagome in `superficie` con la forma del contenuto                                                                                                                                                      | Al posto di ogni caricamento                                                                                                                  |

## Schermate che si adattano

Una sola app e le stesse schermate per telefono, tablet e sito: cambia quante cose entrano, non i componenti.

| Larghezza        | Dispositivo tipico                  | Navigazione             | Calendario del gestionale                       |
| ---------------- | ----------------------------------- | ----------------------- | ----------------------------------------------- |
| Compatta, < 600  | Telefono in verticale               | Barra del menu in basso | Un barbiere alla volta, oppure elenco           |
| Media, 600 – 899 | Telefono girato, tablet piccolo     | Nessuna barra fissa     | Colonne dei barbieri, intestazione ridotta      |
| Larga, ≥ 900     | iPad in orizzontale, computer, sito | Barra laterale          | Barra laterale con mini calendario, più colonne |

Le schermate del cliente restano a una colonna centrata anche su schermo largo, con larghezza massima di lettura, e la barra del menu in basso a ogni larghezza: la colonna "Navigazione" vale per il gestionale (proposta T1-05).

## Testi

- Si dà del tu. Frasi brevi, parole di tutti i giorni, niente gergo tecnico.
- Niente punti esclamativi nei testi di sistema e niente emoji.
- I titoli fanno una domanda o dicono un fatto: "Cosa facciamo?", "Ci vediamo giovedì."
- Un pulsante dice cosa succede: "Conferma", "Sì, disdici", "No, lo tengo". Mai "OK".
- Orari a 24 ore (`17:30`). Giorni abbreviati a tre lettere (`Gio 10`). Prezzi senza decimali dove sono tondi (`22€`), con decimali nei riepiloghi (`22,00 €`).
- Si usano le parole di [`CONTEXT.md`](CONTEXT.md): Cliente, Proprietario, Barbiere, Appuntamento fisso, Carta fedeltà.

## Movimento

Durate 150 ms (risposta a un tocco), 250 ms (passaggio tra stati), 400 ms (ingresso di una schermata o di un pannello), con curva `cubic-bezier(0.2, 0, 0, 1)`. Con "riduci movimento" attivo restano solo le dissolvenze.

Due animazioni hanno una regia propria. Il prototipo da cui copiare tempi e curve è in [`design/prototipi/movimento/`](design/prototipi/movimento/) (si apre `index.html` nel browser). Matteo l'ha provato il 10/12/2026: carta approvata, apertura approvata con il caricamento a forbici (decisione F1-17).

### Logo all'apertura

Copre il caricamento e finisce con il logo già al suo posto in Home. Fondo `sfondo-profondo`. Il logo è vettoriale e senza fondo: attorno non deve esserci nessun riquadro, neanche dello stesso colore.

| Momento (ms) | Cosa succede                                                                               |
| ------------ | ------------------------------------------------------------------------------------------ |
| 0 – 370      | La forbice centrale sale e compare                                                         |
| 220 – 800    | Le forbici laterali si aprono a ventaglio dal perno, con un piccolo rimbalzo               |
| 660 – 980    | La riga sotto le forbici si allarga dal centro                                             |
| 760 – 1480   | Il nome sale lettera per lettera, una ogni 21 ms                                           |
| 1360 – 1760  | Compaiono "L.G. Hair Style" e la decorazione in basso                                      |
| 280 – 2360   | Sotto il logo, le forbici tagliano il tratteggio (vedi "Caricamento")                      |
| 1720 – 2300  | Un riflesso chiaro scorre dentro l'oro del logo                                            |
| 2360 – 2880  | Il logo sale e si rimpicciolisce fino alla misura dell'intestazione; sotto compare la Home |

- **Riflesso.** È il colore del logo che si schiarisce lungo una fascia inclinata di 20° e larga circa un terzo del logo, da `oro` a `#FFF4CC` e ritorno. Non è un elemento chiaro messo sopra il logo e ritagliato: fuori dalle forme del logo non deve poter comparire nulla.
- **Caricamento.** A circa 52 pt sotto il logo, una linea tratteggiata larga 140 e alta 2 (grigio `#4A4A4A`, tratti da 6 con 5 di vuoto). L'icona delle forbici (Phosphor `scissors`, 22 pt, `oro`) la percorre da sinistra a destra oscillando di pochi gradi, e dietro di lei il tratteggio diventa una linea piena `oro`. Nell'app segue l'avanzamento vero dell'avvio (font, sessione, primi dati); se non è misurabile, le forbici ripartono da capo. Non compare nella versione breve.
- Versione completa (circa 3 secondi) alla prima apertura dopo l'installazione o un aggiornamento. Versione breve (dissolvenza, riflesso, salita: poco più di 1 secondo) nelle aperture successive.
- Se i dati non sono pronti quando l'animazione finisce, sotto il logo si vedono gli skeleton della Home, non una seconda attesa sul logo.
- Con "riduci movimento": logo fermo e dissolvenza verso la Home.

### Carta fedeltà

- **Segue il dito.** Mentre la si trascina si sposta con il dito (fino a circa 120 pt in orizzontale e 90 in verticale, con freno morbido) e si inclina verso il punto toccato (fino a 15° e 13°). Il riflesso scorre con l'inclinazione, l'ombra si sposta dalla parte opposta.
- **Torna al suo posto.** Al rilascio una molla la riporta dritta con un rimbalzo appena accennato (rigidità 170, smorzamento 13).
- **Si gira con un tocco.** Sul retro, nero con filo oro: quanti tagli mancano al premio oppure, a carta piena, il premio e il QR con il tempo che resta.
- **Timbro.** Un nuovo timbro entra ruotato e "batte" sulla carta, che ha un piccolo contraccolpo.
- Con "riduci movimento": nessuna inclinazione né molla, la carta si gira con una dissolvenza.

## Accessibilità

- I contrasti della tabella dei colori sono misurati: testo normale almeno 4,5:1, testo grande ed elementi grafici almeno 3:1.
- Ogni controllo ha un nome leggibile dallo screen reader; le icone decorative sono nascoste.
- Il testo segue la dimensione scelta nel sistema senza tetto: i layout reggono fino al 130% senza tagliare testo e al 200% restano leggibili e usabili (WCAG 1.4.4). Solo i titoli grandi hanno un tetto. Pulsanti, campi e righe hanno un'altezza minima, mai fissa.
- Il fuoco da tastiera è visibile sul sito.

## Schermate di riferimento

Terza versione delle anteprime, approvata da Matteo il 10/12/2026. Nomi, prezzi, orari e foto sono segnaposto. I numeri sotto ogni schermata sono quelli usati nelle conversazioni con Matteo.

| File in `design/riferimenti/`             | Cosa mostra                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `cliente-accesso.jpg`                     | Apertura, benvenuto con le tre icone di accesso, registrazione, codice, permesso notifiche       |
| `cliente-home.jpg`                        | Home, pagina intera con mappa in fondo, "I nostri lavori", vetrina                               |
| `cliente-prenotazione.jpg`                | I tre passi della prenotazione, con solo orari liberi                                            |
| `cliente-appuntamenti-notifiche.jpg`      | Elenco e dettaglio degli appuntamenti, disdetta, notifiche in arrivo, scelta delle notifiche     |
| `cliente-carta-profilo.jpg`               | Carta fedeltà oro, carta piena con QR, lettura del QR in salone, profilo                         |
| `proprietario-calendario-ipad.jpg`        | Calendario su schermo largo: giorno per barbiere, settimana                                      |
| `proprietario-calendario-telefono.jpg`    | Lo stesso calendario su telefono, in verticale e girato                                          |
| `proprietario-appuntamenti-avvisi.jpg`    | Nuovo appuntamento (cliente suggerito o solo nome), appuntamento fisso, clienti, avvisi, servizi |
| `proprietario-chiusure-fine-giornata.jpg` | Chiusura di uno o più giorni con avviso ai clienti, conferma di fine giornata anche a ritroso    |
| `proprietario-salone-foto-numeri.jpg`     | Impostazioni del salone, foto e video dei lavori, prodotto in vetrina, numeri del salone         |
| `mappa-dei-font.jpg`                      | Quale font e quale peso sta dove (dalla seconda versione: vale per i font, non per logo e icone) |

## Ancora da fare

- Conferma di Matteo sui tempi del logo all'apertura e sul movimento della carta (decisione F1-17).
- Componenti reali: tappa 1. Ci sono il tema (`src/theme/`) e i primi componenti (testo, titolo, icona, pulsante, skeleton, avviso, riga di elenco, card evidenziata, tessera, avatar, barra del menu, pannello dal basso, casella, interruttore, campo, campo del codice, pulsante di accesso, in `src/components/`, visibili nel catalogo in sviluppo); gli altri arrivano nelle prossime PR.
- Le foto vere di barbieri, tagli e prodotti sostituiscono i segnaposto (decisione F1-10).
