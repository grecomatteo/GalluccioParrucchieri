# Design system

Fonte unica delle regole visive dell'app e del sito di Galluccio Parrucchieri. I valori esatti sono in [`design/tokens.json`](design/tokens.json); le schermate di riferimento approvate da Matteo sono in [`design/riferimenti/`](design/riferimenti/); il logo è in [`design/logo/`](design/logo/).

Stato: direzione visiva, font, colori, icone, menu e componenti approvati da Matteo sulla terza versione delle anteprime (10/12/2026). Il tema nel codice (`src/theme/`) nasce nella tappa 1 e riprende questi valori uno a uno. Il sito su computer e tablet ([Sito web e schermi larghi](#sito-web-e-schermi-larghi)) è deciso dal 10/12/2026 (SW-01 – SW-03); cookie e piè di pagina (SW-04) sono ancora una proposta.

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
- Attorno al logo resta libero almeno un quarto della sua altezza. Non si deforma e non gli si mette un'ombra. L'unico cambio di colore ammesso è quello tra oro, nero e bianco. Nell'app il bianco del logo è il bianco caldo di `testo` (`#F4F1EA`), come il resto delle scritte.

Il logo ha la misura che avrebbe su un telefono vero, non quella che riempie lo spazio. Misure in punti su uno schermo largo 390 (token `logo`):

| Dove                               | Misura                                                                                                                                                                                   | Posizione                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Apertura                           | largo 230                                                                                                                                                                                | Al centro dello schermo                                                                                                                                                                                                                                                                                                                                      |
| Benvenuto e accesso                | largo 200                                                                                                                                                                                | In alto, al centro                                                                                                                                                                                                                                                                                                                                           |
| Intestazione della Home            | alto 64                                                                                                                                                                                  | Al centro, con la campanella a destra                                                                                                                                                                                                                                                                                                                        |
| Fondo della Home, sopra i contatti | largo 150                                                                                                                                                                                | Al centro                                                                                                                                                                                                                                                                                                                                                    |
| Carta fedeltà                      | largo 170                                                                                                                                                                                | In alto a sinistra, nero sull'oro                                                                                                                                                                                                                                                                                                                            |
| Barra laterale su schermo largo    | largo 150                                                                                                                                                                                | In alto                                                                                                                                                                                                                                                                                                                                                      |
| Barra in alto del sito (cliente)   | alto 56                                                                                                                                                                                  | A sinistra, porta alla Home                                                                                                                                                                                                                                                                                                                                  |
| Barra laterale                     | Fondo `sfondo`, filo `bordo` a destra, larga 280: logo, "Nuovo appuntamento", voci con icona e nome (attiva con fondo `superficie` e icona piena), mini calendario, card "Fine giornata" | Solo gestionale, da 900 punti (`BarraLaterale`). La parte che scorre comincia sotto la barra di stato. Il pulsante arriva con il nuovo appuntamento                                                                                                                                                                                                          |
| Mini calendario                    | Card `superficie`, raggio 24: mese con le frecce, sigle L – D, giorni alti 32; scelto chiaro con testo nero, oggi in oro                                                                 | Nella barra laterale; apre l'agenda sul giorno toccato. Eccezione all'area toccabile di 44: i giorni sono larghi un settimo della barra (circa 34) e alti 32, perché sette da 44 non stanno nei 280 della barra; restano sopra i 24 di WCAG 2.5.8 (AA), compaiono solo da 900 punti (iPad girato, computer) e il giorno si sceglie anche dall'agenda (PR 12) |
| Gestionale su telefono             | nessun logo                                                                                                                                                                              | L'intestazione dice "Gestionale" e il ruolo                                                                                                                                                                                                                                                                                                                  |

Sul telefono le altre schermate del cliente non ripetono il logo: lo si vede all'apertura, in Home e sulla carta. Su schermo largo il logo sta nella barra in alto di ogni schermata, al posto di quello in testa alla Home (vedi [Sito web e schermi larghi](#sito-web-e-schermi-larghi)).

**Icona dell'app e favicon** (decisione T1-04): il logo completo, oro, su `sfondo-profondo`, con attorno lo spazio libero di un quarto della sua altezza. Nell'icona adattiva di Android il logo sta tutto nel cerchio centrale (66 dp su 108), così nessuna forma scelta dal telefono lo taglia; l'icona monocroma (Android 13+) ha la stessa sagoma in bianco e il sistema la colora. Le immagini in `assets/images/` si rigenerano con `npm run icone`, mai a mano.

## Icone

- Interfaccia: **Phosphor** (licenza MIT), nell'app con `phosphor-react-native`. Peso `regular` di base, `bold` dentro i pulsanti piccoli, `fill` per la voce attiva del menu e per le icone grandi senza scritta.
- Marchi (Apple, Google, WhatsApp, Instagram): il segno originale del marchio, mai un'icona che gli somiglia. Apple è nera su bianco o bianca su nero, con l'artwork ufficiale; la "G" di Google resta nei suoi quattro colori su fondo bianco; WhatsApp e Instagram sono il glifo ufficiale bianco: le loro regole vietano di cambiarne il colore, quindi niente `testo`. File, fonti e regole in [`assets/marchi/`](assets/marchi/README.md).
- Un'icona senza scritta è ammessa solo se il segno è universale (telefono, mappa, WhatsApp, Instagram, chiudi, indietro). Unica eccezione: la barra del menu in basso, sempre con le sole icone (Matteo, 24/12/2026; HB-01). Ha sempre un nome per lo screen reader e un'area toccabile di almeno 44 × 44.
- Misure: 22 nelle righe, 28 nel menu, 30 nelle tessere a sola icona.

## Colori

Tema unico scuro. Valori e uso in `design/tokens.json`, gruppo `colore`.

| Token              | Valore    | Contrasto sul fondo | Uso                                              |
| ------------------ | --------- | ------------------- | ------------------------------------------------ |
| `sfondo`           | `#0E0E0E` |                     | Fondo delle schermate                            |
| `superficie`       | `#1A1A1A` |                     | Card, righe, campi                               |
| `superficie-alta`  | `#242424` |                     | Avatar, tessere, blocchi del calendario          |
| `bordo`            | `#2B2B2B` | 1,4:1 (decorativo)  | Filo di card e separatori                        |
| `bordo-forte`      | `#6B6964` | 3,5:1               | Contorno di campi, radio, caselle                |
| `testo`            | `#F4F1EA` | 17,1:1              | Testo principale; fondo del selezionato          |
| `testo-secondario` | `#A8A6A0` | 7,9:1               | Descrizioni, etichette, menu non attivo          |
| `testo-tenue`      | `#85837D` | 5,1:1               | Segnaposto, ore del calendario                   |
| `oro`              | `#EBB526` | 10,3:1              | Azione principale e stato "adesso"               |
| `pericolo`         | `#FF7A6B` | 7,6:1               | Disdire, eliminare, non venuto                   |
| `fondo-marchi`     | `#FFFFFF` | 19,3:1              | Solo dietro i marchi di Apple e Google           |
| `bordo-marchi`     | `#747775` | 4,3:1               | Filo dei pulsanti con i marchi di Apple e Google |

Il vetro della barra del menu ha tre colori trasparenti: `vetro` (`#242424` al 55%), la tinta che tiene leggibili le icone (almeno 3:1) anche con l'oro o un titolo chiaro che passa sotto; `vetro-liquido` (`sfondo` al 45%), la tinta del Liquid Glass di iOS 26, che di suo è già grigio; `bordo-vetro` (`testo` al 16%), il filo di luce sul bordo. Le icone non attive hanno lo stesso colore `testo` di quella attiva, che si riconosce perché piena: in `testo-secondario` sopra l'oro sparivano.

Regole:

- **L'oro ha un solo ruolo**: l'azione principale della schermata e ciò che è attivo adesso (appuntamento in corso, timbro preso, interruttore acceso). Non si usa per decorare, per i titoli o per più pulsanti nella stessa vista.
- Sopra l'oro il testo è `su-oro` (`#0E0E0E`, 10,3:1). Niente testo bianco sull'oro.
- Niente sfumature su pulsanti e card. L'unica sfumatura ammessa è il velo che sfuma il contenuto sotto ciò che galleggia in basso (la barra del menu, un pulsante fisso): vedi "Zone di sistema".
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

| Stile              | Font   | Misura | Peso | Uso                                                             |
| ------------------ | ------ | ------ | ---- | --------------------------------------------------------------- |
| `titolo-xl`        | titoli | 82     | 900  | Titoli d'apertura (accesso, Home di chi non è entrato)          |
| `titolo-l`         | titoli | 60     | 900  | Titolo su due righe                                             |
| `titolo-m`         | titoli | 46     | 900  | Titolo di schermata                                             |
| `titolo-s`         | titoli | 28     | 900  | Titolo di sezione                                               |
| `numero`           | titoli | 26     | 900  | Prezzi, giorno del mese                                         |
| `riga`             | testo  | 18     | 800  | Nome in una riga o in una card                                  |
| `pulsante`         | testo  | 17     | 800  | Testo dei pulsanti                                              |
| `pulsante-grande`  | testo  | 22     | 800  | Testo del pulsante grande                                       |
| `corpo`            | testo  | 16     | 500  | Frasi                                                           |
| `secondario`       | testo  | 14     | 500  | Descrizione sotto un nome, in `testo-secondario`                |
| `blocco`           | testo  | 13     | 700  | Nome del cliente in un blocco dell'agenda                       |
| `blocco-dettaglio` | testo  | 13     | 500  | Ora e servizio in un blocco dell'agenda; scritte delle pause    |
| `etichetta`        | testo  | 12     | 700  | Scritta piccola sopra un titolo: maiuscolo, lettere distanziate |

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
- Raggi: 8 i blocchi del calendario, 14 campi, orari e pulsanti piccoli, 18 righe e pulsanti, 24 le card grandi, 28 pannelli; la barra del menu è una pillola piena. Un elemento dentro un altro ha il raggio più piccolo del contenitore.
- Area toccabile minima 44 × 44. Pulsante principale alto 54 (68 `pulsante-grande`, a tutta larghezza, quando è l'unica cosa da fare: "Prenota" sulla pagina pubblica; su schermo largo al massimo 480), secondario 48, campo 52, avatar 60 (96 `avatar-grande` per la foto nel modulo di un barbiere, dove si controlla il ritaglio; 40 `avatar-piccolo` nelle righe dei suggerimenti, dove la riga intera è l'area toccabile).
- L'azione principale sta in basso, dove arriva il pollice.
- Ombre solo per ciò che galleggia sopra la pagina (barra del menu, barra di riepilogo, pulsante "+"). Le card non hanno ombra: si staccano per colore.

## Componenti

Ogni componente esiste una volta sola e legge i token. Stati da prevedere per tutti i controlli: normale, premuto, selezionato, disabilitato, in caricamento, errore. Premuto e disabilitato attenuano il controllo con le opacità dei token (`opacita`): disabilitato 0,4; premuto 0,6 per righe e voci del menu; 0,85 per i pulsanti con fondo pieno, che schiariti di più perderebbero contrasto.

| Componente             | Aspetto                                                                                                                                                                                                                                                                                                                  | Note                                                                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Titolo di schermata    | `titolo-m` o `titolo-l`, con punto finale in oro (scuro sul fondo oro)                                                                                                                                                                                                                                                   | Uno per schermata                                                                                                                                                                                                                                                     |
| Etichetta              | `etichetta` in `testo-secondario`                                                                                                                                                                                                                                                                                        | Sopra il titolo o sopra un gruppo                                                                                                                                                                                                                                     |
| Pulsante principale    | Fondo oro, testo `su-oro`, raggio 18, alto 54                                                                                                                                                                                                                                                                            | Uno per schermata                                                                                                                                                                                                                                                     |
| Pulsante secondario    | Fondo `superficie`, filo `bordo`, testo chiaro                                                                                                                                                                                                                                                                           |                                                                                                                                                                                                                                                                       |
| Pulsante di pericolo   | Trasparente, testo e filo rossi                                                                                                                                                                                                                                                                                          | Sempre con conferma in un pannello                                                                                                                                                                                                                                    |
| Pulsante su oro        | Fondo `su-oro`, testo chiaro, alto 54; premuto `superficie-alta`                                                                                                                                                                                                                                                         | Il principale delle schermate con il fondo oro (conferma della prenotazione)                                                                                                                                                                                          |
| Pillola                | Alta 44, raggio `controllo`: `principale` oro pieno, `contorno` con filo `bordo-forte`, sulla card oro `su-oro` scura piena o a contorno scuro; in caricamento la misura resta; `selezionata` (scelta esclusiva, per esempio il barbiere nell'agenda) chiara con testo `su-chiaro` come la voce scelta dei segmenti      | Filtri, azioni brevi ("Sposta", "Riprenota")                                                                                                                                                                                                                          |
| Card evidenziata       | Fondo oro, raggio 24, numero grande in trasparenza in alto a destra, tagliato dal bordo                                                                                                                                                                                                                                  | Prossimo appuntamento. Una sola per schermata                                                                                                                                                                                                                         |
| Riga selezionabile     | Fondo `superficie`; selezionata: fondo chiaro, testo nero, spunta in oro                                                                                                                                                                                                                                                 | Servizi                                                                                                                                                                                                                                                               |
| Riga di elenco         | Nome `riga`, sotto `secondario`, a destra numero o azione, separatore `bordo`                                                                                                                                                                                                                                            | Clienti, storico, impostazioni                                                                                                                                                                                                                                        |
| Gruppo di righe        | Card `superficie` con filo `bordo`, raggio 24, righe di elenco dentro                                                                                                                                                                                                                                                    | Salone: un gruppo per argomento                                                                                                                                                                                                                                       |
| Elenco riordinabile    | Righe `superficie` con filo `bordo`, raggio 18, distanti 8; a destra la maniglia (telefono) o "Sposta su" e "Sposta giù" (sito). La riga presa si solleva: fondo `superficie-alta`, filo `bordo-forte`, ombra di ciò che galleggia                                                                                       | Servizi e barbieri in ordine. Sul telefono si tiene premuta la maniglia (150 ms) e si trascina, le altre righe fanno posto; con lo screen reader la maniglia è regolabile (su e giù di un posto). Con il testo al 200% e oltre i comandi vanno sotto il contenuto     |
| Giorno                 | Tessera 56 – 62 di altezza: sigla del giorno e numero in `numero`; selezionato chiaro                                                                                                                                                                                                                                    | Solo giorni prenotabili                                                                                                                                                                                                                                               |
| Orario                 | Tessera alta 48, raggio 14; selezionato in oro; nel gestionale, filo tratteggiato `bordo-forte` se l'orario lascia un buco (`lascia_buco`)                                                                                                                                                                               | Si mostrano **solo gli orari liberi**, divisi in mattina e pomeriggio; lo staff vede anche quelli col buco, spiegati sotto                                                                                                                                            |
| Primo posto libero     | Card con filo oro, icona lampo, pulsante "Prendilo"                                                                                                                                                                                                                                                                      | Un tocco sceglie il posto; "Conferma" nella barra prenota                                                                                                                                                                                                             |
| Schermata confermata   | Fondo oro a tutta pagina: spunta in un cerchio `su-oro`, "Fine" scritto in alto a destra, `titolo-l` scuro, card `su-oro` con righe etichetta e valore, pulsante su oro e azione scritta scura in fondo                                                                                                                  | Una sola, alla fine della prenotazione; barra di stato scura. Senza spunta se non c'è nulla di confermato                                                                                                                                                             |
| Riga posto libero      | Avatar piccolo, quando e con chi, pillola "Prendilo" (oro solo la prima)                                                                                                                                                                                                                                                 | "I primi posti liberi" con "Chiunque"                                                                                                                                                                                                                                 |
| Segmenti               | Barra `superficie` con filo `bordo`, raggio `riga`; voce scelta su fondo chiaro con testo nero, le altre `testo-secondario`; alte almeno 44; da 600 punti larghe al massimo `larghezza.segmenti` (420), allineate a sinistra                                                                                             | Viste della stessa schermata ("Prossimi", "Passati"); mai per navigare tra schermate                                                                                                                                                                                  |
| Card di valori         | Fondo `superficie` (o `su-oro` sulle schermate oro), raggio 24, righe etichetta a sinistra e valore a destra separate da un filo                                                                                                                                                                                         | Dettaglio dell'appuntamento, conferma                                                                                                                                                                                                                                 |
| Riga appuntamento      | Riga `superficie` con filo, tessera con mese e numero del giorno, "Gio 17:30 · Servizio", "con Luigi · stato", freccia                                                                                                                                                                                                   | "Più avanti" e passati negli appuntamenti; tutta la riga porta al dettaglio                                                                                                                                                                                           |
| Venuto, non venuto     | Riga con filo `bordo` sotto: ora in `testo-secondario`, nome in `riga`, servizio e barbiere; a destra due cerchi da 44, spunta su fondo oro (venuto) e croce `pericolo` su `pericolo-sfondo` (non venuto), quello non scelto solo contorno. Lo stato è anche scritto ("Non venuto", "Carta piena"), mai solo colore      |
| Avviso da confermare   | Filo oro, icona orologio oro, testo in `riga`, pillola "Apri"                                                                                                                                                                                                                                                            |
| Gruppo di scelte       | Contenitore senza aspetto: dà un nome al gruppo per lo screen reader                                                                                                                                                                                                                                                     | Servizi, barbieri, giorni, orari                                                                                                                                                                                                                                      |
| Avatar                 | Cerchio con foto o iniziali (o un'icona, per "Chiunque"); selezionato con anello oro                                                                                                                                                                                                                                     | Barbieri, clienti                                                                                                                                                                                                                                                     |
| Campo                  | Alto 52, raggio 14, etichetta sopra, contorno `bordo-forte`                                                                                                                                                                                                                                                              | Errore: testo rosso sotto, mai solo il bordo                                                                                                                                                                                                                          |
| Regolatore             | Un contorno da campo (alto 52, raggio 14, `bordo-forte`) con "−" e "+" da 44 ai lati e il valore al centro in `riga` a cifre fisse; il valore si scrive anche a mano                                                                                                                                                     | Ora (passi di 15 o 5 minuti, fino a 24:00) e durata (passi di 5, da 5 a 480). Fuori passo o fuori dai limiti si sistema e lo dice sotto; tenendo premuto scorre. Due affiancati con `useLarghezzaRegolatore()` come base: con il testo grande vanno uno sotto l'altro |
| Campo prezzo           | Campo con l'icona dell'euro; si scrive con la virgola o il punto e si riscrive "22,50"                                                                                                                                                                                                                                   | Sempre centesimi interi; l'errore compare uscendo dal campo                                                                                                                                                                                                           |
| Intervallo di date     | "Dal" e "Al": due campi con l'icona del calendario e "Gio 10 dicembre"; sotto "2 giorni". Toccandoli si apre il pannello con il calendario del mese, giorni alti 44                                                                                                                                                      | Chiusure (schermata 41) e periodi degli orari. I giorni che non si possono scegliere sono spenti; "Al" segue "Dal" se l'intervallo non vale più                                                                                                                       |
| Casella                | Quadrato 24 con filo `bordo-forte`; spuntata: fondo oro e spunta `su-oro`                                                                                                                                                                                                                                                | Consensi e scelte sì/no; tutta la riga si tocca                                                                                                                                                                                                                       |
| Interruttore           | Acceso in oro; spento, binario `bordo-forte`                                                                                                                                                                                                                                                                             |                                                                                                                                                                                                                                                                       |
| Barra del menu         | Pillola di vetro che galleggia in basso, alta 62, 4 voci con la sola icona (28); la voce attiva ha l'icona piena; il nome lo legge lo screen reader                                                                                                                                                                      | Cliente: Home, Prenota, Carta, Profilo; da 900 punti diventa la barra in alto; sul telefono non c'è durante i passi della prenotazione. Gestionale: Agenda, Clienti, Avvisi, Salone; da 900 diventa barra laterale                                                    |
| Barra di riepilogo     | Galleggiante in basso: riepilogo a sinistra, pulsante principale a destra; con il testo grande il pulsante va sotto                                                                                                                                                                                                      | Passi della prenotazione                                                                                                                                                                                                                                              |
| Barra in alto          | Fondo `sfondo`, filo `bordo` sotto, alta 84; logo a sinistra, a destra le 4 voci (icona e nome) e la campanella o "Accedi"; voce attiva con fondo `superficie` e icona piena                                                                                                                                             | Solo cliente, da 900 punti. Resta ferma in cima quando si scorre                                                                                                                                                                                                      |
| Riepilogo laterale     | Card `superficie`, raggio 28, a destra del contenuto: orario in `titolo-m`, righe servizio, barbiere, durata, prezzo, pulsante principale                                                                                                                                                                                | Sostituisce la barra di riepilogo da 900 punti; resta fermo mentre si scorre                                                                                                                                                                                          |
| Pannello dal basso     | Raggio 28 in alto, maniglia, velo dietro                                                                                                                                                                                                                                                                                 | Conferme e dettaglio rapido                                                                                                                                                                                                                                           |
| Avanzamento a passi    | Tre trattini sotto l'intestazione, in oro fino al passo aperto                                                                                                                                                                                                                                                           | "Passo 2 di 3"                                                                                                                                                                                                                                                        |
| Carta fedeltà          | Fronte oro 350 × 236, raggio 24: logo nero, nome e numero, timbri (presi: cerchio nero con forbici oro; da prendere: tratteggiati; l'ultimo mostra lo sconto, anche a carta piena), numero dei timbri grande in trasparenza. Retro nero con filo oro. Regole in [Carta fedeltà, il disegno](#carta-fedeltà-il-disegno)   | Segue il dito e si gira: vedi [Movimento](#movimento). Nella sua schermata è l'unica card oro                                                                                                                                                                         |
| Pulsante di accesso    | Quadrato 76 con il solo marchio: Apple, Google, busta per l'email                                                                                                                                                                                                                                                        | Tutti e tre della stessa misura, come chiedono Apple e Google                                                                                                                                                                                                         |
| Tessera a sola icona   | Quadrato 66 – 76, fondo `superficie`, icona piena da 30                                                                                                                                                                                                                                                                  | Contatti rapidi in Home: WhatsApp, telefono, mappa, Instagram                                                                                                                                                                                                         |
| Campo con suggerimenti | Campo di ricerca; sotto, le righe che corrispondono, con le lettere scritte in oro; in fondo la riga tratteggiata "usa questo nome"                                                                                                                                                                                      | Nuovo appuntamento dal gestionale: cliente dell'app o solo nome e cognome                                                                                                                                                                                             |
| Riga di scelta         | Riquadro 40 `superficie` raggio 14 con l'icona oro, nome della scelta in `secondario`, valore in `riga` ("Scegli" grigio se manca), freccia; spenta al 40% con il motivo                                                                                                                                                 | Righe del modulo che aprono un pannello: servizio, barbiere, giorno e ora del nuovo appuntamento                                                                                                                                                                      |
| Pulsante "+"           | Cerchio oro 54 con il più nero, ombra `sospeso`, in basso a destra sopra il menu; spento al 40% senza rete                                                                                                                                                                                                               | Nuovo appuntamento dall'agenda                                                                                                                                                                                                                                        |
| Tessera numero         | Numero in `titolo-m`, nome e confronto sotto; una sola in oro                                                                                                                                                                                                                                                            | Numeri del salone. Mai importi in euro                                                                                                                                                                                                                                |
| Barra di confronto     | Nome, barra orizzontale, valore a cifre fisse; la più alta in oro                                                                                                                                                                                                                                                        | Numeri per barbiere e per servizio                                                                                                                                                                                                                                    |
| Blocco del calendario  | Raggio 8; futuro `superficie-alta`, in corso in oro, passato attenuato (`superficie`, testo secondario), non venuto in `pericolo-sfondo` con "Non venuto" al posto del servizio; fisso con l'icona delle frecce; fuori orario con filo tratteggiato `bordo-forte` e icona di avviso. Testo `blocco` e `blocco-dettaglio` | Alto quanto la sua durata (`agenda.quarto` ogni 15 minuti, che cresce con il testo). Due righe (nome; "9:30 · Taglio") se ci stanno, cioè da 42 pt con il testo normale (45 minuti in su); sotto, una riga sola: ora, nome, servizio                                  |
| Zona tratteggiata      | Righe oblique `bordo` ogni `agenda.tratteggio` (8) su `sfondo-profondo`, raggio 8; scritta in `blocco-dettaglio` `testo-tenue` se ci sta                                                                                                                                                                                 | Pause, assenze, giorni chiusi nell'agenda: si distingue dal tempo libero senza sembrare un appuntamento                                                                                                                                                               |
| Linea dell'ora         | Linea oro alta `agenda.linea-ora` (2) con un punto di `agenda.punto-ora` (8); nella colonna delle ore l'orario in oro                                                                                                                                                                                                    | Solo oggi, all'ora attuale; nella settimana la linea passa solo sulla colonna di oggi                                                                                                                                                                                 |
| Segnaposto foto        | Riquadro scuro con icona immagine                                                                                                                                                                                                                                                                                        | Solo finché manca la foto vera                                                                                                                                                                                                                                        |
| Skeleton               | Sagome in `superficie` con la forma del contenuto (`su-oro-secondario` sul fondo oro)                                                                                                                                                                                                                                    | Al posto di ogni caricamento                                                                                                                                                                                                                                          |

## Schermate che si adattano

Una sola app e le stesse schermate per telefono, tablet e sito: cambia quante cose entrano e dove sta il menu, non i componenti né i flussi.

| Larghezza        | Dispositivo tipico                   | Menu del cliente        | Menu del gestionale     | Calendario del gestionale                       |
| ---------------- | ------------------------------------ | ----------------------- | ----------------------- | ----------------------------------------------- |
| Compatta, < 600  | Telefono in verticale                | Barra del menu in basso | Barra del menu in basso | Un barbiere alla volta, oppure elenco           |
| Media, 600 – 899 | Telefono girato, tablet in verticale | Barra del menu in basso | Barra del menu in basso | Colonne dei barbieri, intestazione ridotta      |
| Larga, ≥ 900     | iPad in orizzontale, computer, sito  | Barra in alto           | Barra laterale          | Barra laterale con mini calendario, più colonne |

La fascia dipende dalla larghezza della finestra, non dal dispositivo: un iPad in verticale (834) è "media", lo stesso iPad girato (1194) è "larga", un computer con la finestra stretta torna "compatta". Le regole di dettaglio per lo schermo largo sono nella sezione che segue.

### Zone di sistema

Sul telefono la barra di stato (ora, batteria) e la barra dei gesti o dei tasti di Android stanno sopra l'app, che disegna a tutto schermo. Due regole, controllate in CI dalla grandezza "android" di `npm run schermate`:

- **In alto**: la zona che scorre comincia sotto la barra di stato. Il contenuto sparisce al suo bordo e non passa mai sotto l'ora. Dove la schermata ha l'intestazione del navigatore, è lei a occupare quella zona.
- **In basso, sotto ciò che galleggia**: dietro la barra del menu c'è un velo: fondo `sfondo` pieno dal bordo dello schermo fino al bordo basso della barra, poi una sfumatura alta quanto la barra, trasparente al suo bordo alto. Così nel vetro il contenuto si intravede e tra la barra e il bordo dello schermo non affiora mai mezzo contenuto (come il logo del piè di pagina, che sembrava un secondo logo). A fine pagina l'ultima riga si ferma 24 (`spazio.xl`) sopra la barra. Sotto la sola barra dei gesti, senza niente che galleggi, il contenuto può passare: è il comportamento normale delle app a tutto schermo.

- **Ai lati, col telefono girato**: la tacca, la Dynamic Island, la fotocamera e i tre tasti di Android finiscono di lato. Tutta l'app sta tra le due zone (`MarginiLaterali` alla radice, che dentro dà margini laterali zero, così nessun componente li aggiunge una seconda volta; il pannello dal basso, che si apre sopra l'app, aggiunge i margini al suo spazio interno); il fondo arriva fino al bordo.
- **Il vetro della barra del menu** (`src/components/vetro/`): su iPhone con iOS 26 o più recente è il Liquid Glass del sistema; sul sito una sfocatura con la tinta `vetro`; su iPhone precedenti e su Android per ora fondo `superficie` pieno (la sfocatura arriva con HB-02). Il vetro si usa solo qui: card, pannelli e pulsanti restano pieni.
- **Ogni pulsante che galleggia** (il pulsante dei passi della prenotazione, "Disdici", "Nuova prenotazione") ha dietro un velo più coperto, perché non è di vetro: pieno fino a metà del pulsante e sfumato fino a 24 sopra (`SchermataTestata`).

Nel codice: `src/components/zona-sicura` (`useMargineInAlto`, `VeloInFondo`, `MarginiLaterali`).

### Ogni dispositivo, sempre

L'app deve essere pronta e comoda su qualsiasi schermo, oggi e per ogni schermata futura (Matteo, 11/12/2026). Non si prova un campione: c'è un elenco unico di dispositivi, `scripts/dispositivi.js`, e `npm run schermate` fotografa ogni schermata in ogni stato su ognuno, in CI a ogni PR. Oggi sono 24:

| Gruppo              | Dispositivi                                                                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telefoni            | Galaxy Z Fold chiuso (280, il più stretto), iPhone SE 1ª gen. (320), Android economico con i tre tasti (360, densità 1,5), iPhone SE (375), iPhone con la tacca (390), Pixel 6 (412), Pro Max con la Dynamic Island (440) |
| Impostazioni        | testo di sistema al 200% (il massimo di Android) e al 310% (le dimensioni di accessibilità di iPhone al massimo), tastiera aperta sul primo campo                                                                         |
| Girati              | iPhone con la tacca di lato, Android economico con i tasti a destra                                                                                                                                                       |
| Pieghevoli e tablet | Galaxy Z Fold aperto (882, appena sotto lo schermo largo), iPad mini e iPad Air in verticale, iPad Air e tablet Android girati                                                                                            |
| Sito                | finestra stretta col mouse (500), portatile (1440), monitor da 27" (2560), zoom del browser al 200% e al 400%, telefono con lo zoom al 200% (195)                                                                         |

Su ogni schermata e ogni dispositivo è un errore, e la PR non si unisce: un elemento che esce dallo schermo, una parola di un titolo spezzata, due testi o due controlli che si sovrappongono, un testo sotto la barra di stato, la tacca o i tasti di sistema, contenuto che affiora sotto ciò che galleggia, un campo coperto o nascosto dalla tastiera, un contrasto insufficiente o un controllo senza nome per il lettore di schermo (regole WCAG 2.2 A e AA, con axe), una richiesta a un sito di terzi (privacy), un collegamento non cifrato o aperto senza `noopener`, un segreto nei file del sito. Aree toccabili sotto i 44 punti e testi tagliati con i puntini sono avvisi da guardare. Un test fallisce se una rotta di `src/app/` non è nell'elenco delle schermate: una schermata nuova entra nella prova per forza. Dettagli in [controlli automatici](docs/guida/controlli-automatici.md#schermate-e-leggibilità).

Regole che ne vengono, per ogni componente nuovo:

- **Testo grande**: il testo segue la dimensione di sistema. Una riga con un'azione a destra diventa colonna oltre il 130% (`scalaTestoInColonna`) o sotto i 240 punti di larghezza (`larghezzaInColonna`: il sito su un telefono con lo zoom al 200%); un gruppo di campi affiancati (nome e cognome) anche. Nel codice è un solo hook, `useInColonna()`, da usare per ogni riga nuova di questo tipo. Il testo dei controlli (pulsanti, pillole, segmenti) cresce fino al 200% e poi si ferma (`scalaMassimaControlli`): oltre, una parola come "prenotazione" non sta nella larghezza del telefono. I pulsanti non sono mai più larghi del loro spazio e il titolo va a capo. Una voce di larghezza fissa (il barbiere sotto l'avatar) si allarga con il testo fino alla sua scala (`useScalaTesto`).
- **Pannello dal basso**: mai più alto dello schermo sotto la barra di stato; se il contenuto non ci sta scorre dentro il pannello.
- **Sito**: una zona che scorre senza controlli dentro (pagine di solo testo, elenchi di sola lettura che scorrono di lato) si raggiunge con Tab e si scorre con le frecce.

Nel codice: sotto i 900 punti il menu del cliente è la barra in basso, larga al massimo 560 (`larghezza.menu-in-basso`); da 900 è la barra in alto (componente `BarraAlta`). Le schermate del cliente usano una colonna larga quanto lo schermo sul telefono, al massimo 720 nella fascia media (`larghezza.colonna-media`) e 1200 su schermo largo, oppure 640 per le pagine da leggere (decisione SW-01, che ha sostituito T1-05).

## Sito web e schermi larghi

Il sito è la stessa app esportata da Expo per il browser (ADR 0001): stesse rotte, stessi componenti, stessi flussi. Questa sezione dice come si usa lo spazio in più e cosa cambia con mouse e tastiera. Riferimenti: `design/riferimenti/sito-*.jpg` e la pagina "Sito web" della tela del design. Decisioni: SW-01 – SW-04 in [`docs/decisioni-aperte.md`](docs/decisioni-aperte.md).

### Cosa resta uguale

- Colori, font, componenti, testi e ordine dei passi. Un cliente che usa prima l'app e poi il sito ritrova le stesse cose negli stessi posti, solo più larghe.
- L'oro ha lo stesso unico ruolo; il selezionato resta chiaro con testo nero.
- Un titolo grande per schermata, con il punto finale in oro.

### Griglia

- Contenuto largo al massimo **1200** (token `larghezza.contenuto`), centrato, con margini laterali di **32**. Oltre i 1264 di finestra cresce solo il fondo ai lati.
- Dentro, una griglia di 12 colonne con spazio 32 tra le colonne. Le sezioni sono separate da 72 (cliente) o 96 (pagina pubblica). Token `spazio.tra-sezioni-larga` e `spazio.tra-sezioni-pubblica`, usati da `ColonnaCliente` con `sezioni`; sotto i 900 punti resta `tra-gruppi` (24).
- Dove si legge o si compila (profilo, impostazioni, informativa, accesso con email, notifiche) la colonna resta stretta: al massimo **640** (`larghezza.lettura`), centrata. Una riga di elenco larga 1200 si legge male.
- Fascia media: niente barra in alto, il menu resta in basso largo 560 e centrato; il contenuto sta in una colonna di al massimo 720 con le griglie a 2 o 3 colonne.

### Schermata per schermata (cliente, schermo largo)

| Schermata              | Disposizione                                                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                   | In alto due colonne: a sinistra data, saluto e card del prossimo appuntamento (7 colonne), a destra i contatti rapidi e "Oggi aperto" con "Indicazioni" (5). Sotto, barbieri, lavori e vetrina a 4 colonne                                        |
| Home senza account     | È la pagina pubblica: al posto del saluto il titolo "Prenota il tuo taglio." (senza occhiello sopra: decisione di Matteo, 12/12/2026) con "Prenota" e i contatti, a destra la foto del salone; in fondo "Dove siamo" con indirizzo grande e orari |
| Prenota                | Gli stessi tre passi. A sinistra (8 colonne) le scelte del passo; a destra (4) il riepilogo laterale, fermo mentre si scorre, con il pulsante principale                                                                                          |
| Accesso                | Metà sinistra: foto del salone. Metà destra: logo, titolo e i tre pulsanti di accesso, come sul telefono. Nel codice, finché non ci sono le foto vere (F1-10), il benvenuto è la sola colonna centrata di 480                                     |
| Carta                  | A sinistra la carta, larga fino a 420, che si inclina seguendo il mouse; a destra lo storico dei tagli con "Riprenota"                                                                                                                            |
| Profilo e impostazioni | Colonna di lettura (640) centrata                                                                                                                                                                                                                 |
| Lavori, vetrina        | Griglia a 4 colonne (3 nella fascia media)                                                                                                                                                                                                        |
| Pannello dal basso     | Su schermo largo diventa una finestra centrata larga 480, raggio 28, con lo stesso velo dietro; si chiude con Esc e con un clic sul velo                                                                                                          |

Il gestionale resta come nelle schermate per iPad (barra laterale e calendario a colonne). In più, su schermo largo, le schermate fatte di un elenco e di un dettaglio (clienti, avvisi, servizi) li mostrano affiancati: elenco a sinistra largo 380, dettaglio a destra; la riga aperta è selezionata chiara.

### Mouse e tastiera

Sul telefono esiste lo stato "premuto"; dove c'è un mouse si aggiunge lo stato **sotto il mouse**, solo per i dispositivi che lo hanno (`@media (hover: hover)`), così sul telefono non resta acceso dopo un tocco.

| Elemento                                           | Sotto il mouse                                              |
| -------------------------------------------------- | ----------------------------------------------------------- |
| Pulsante principale                                | Fondo `oro-acceso`                                          |
| Pulsante secondario, tessera, riga, orario, giorno | Fondo da `superficie` a `superficie-alta`                   |
| Voce della barra in alto o laterale                | Fondo `superficie`, testo `testo`                           |
| Collegamento                                       | Testo `testo`, sottolineato                                 |
| Foto di lavori e prodotti                          | Il riquadro passa a `superficie-alta`; nessun ingrandimento |

- **Fuoco da tastiera**: anello di 2 in `testo`, staccato di 3 dall'elemento, solo quando si arriva con la tastiera (`:focus-visible`). Mai togliere l'anello senza sostituirlo. L'anello non è oro: l'oro resta per l'azione.
- Ogni schermata si usa tutta con Tab, Invio, spazio ed Esc; l'ordine segue la lettura. Un collegamento "Vai al contenuto" è il primo elemento della pagina.
- Durata dei cambi 150 ms con la curva del design system; niente sollevamenti, ombre che crescono o ingrandimenti.
- Il puntatore a manina compare su tutto ciò che si clicca, anche tessere e righe.
- Il testo selezionato ha fondo `oro` e testo `su-oro`. Barre di scorrimento sottili: cursore `bordo-forte` su fondo `sfondo`. `color-scheme: dark` e `theme-color` `sfondo`, così campi, menu a tendina e barra del browser restano scuri.
- Le immagini hanno larghezza e altezza dichiarate (niente salti mentre si caricano); quelle sotto il primo schermo si caricano quando servono.
- I testi seguono lo zoom del browser fino al 200% senza tagli (WCAG 1.4.4), come la dimensione del testo sul telefono.

### Pagina pubblica

La Home senza account è anche la pagina che trova Google e che si vede quando qualcuno condivide il link del salone (decisione SW-02). Non è un secondo sito: è la stessa rotta `/`, generata come pagina statica (`web.output: "static"` in `app.config.ts`).

- Titolo e descrizione della pagina, anteprima per i social (immagine 1200 × 630 con il logo su `sfondo`) e dati strutturati del salone (tipo `HairSalon`: nome, indirizzo, telefono, orari, prezzi indicativi) presi dal database, come ogni dato del salone. Le pagine personali (prenota, carta, profilo, gestionale) non vanno nei motori di ricerca.
- Indirizzo, orari, barbieri e servizi sono testo vero, non immagini: li leggono Google e gli screen reader.
- In fondo i badge ufficiali di App Store e Google Play, presi dai kit di Apple e Google senza modifiche, appena l'app è sugli store.
- Sul browser del telefono si può aggiungere il banner nativo che propone l'app (Smart App Banner di Safari): niente finestre che coprono la pagina.

### Privacy, cookie e store (regola 13)

- **Nessun banner dei cookie**: il sito salva solo ciò che serve a funzionare (sessione dell'account, scheda a cui tornare dopo l'accesso, apertura già vista). Sono strumenti tecnici: per il Garante (linee guida sui cookie del 10/06/2021) non chiedono consenso, ma vanno descritti nell'informativa, in una sezione "Cookie e memoria del browser". Se un giorno si aggiunge una statistica o un servizio di terzi che traccia, prima serve il banner con "Rifiuta" e "Accetta" della stessa evidenza.
- **Niente servizi esterni caricati dalla pagina**: i font si servono dal nostro sito (non da Google Fonts), la mappa resta la card con "Indicazioni" che apre l'app delle mappe (T1-01), Instagram è un collegamento, non un riquadro incorporato. Così nessun indirizzo IP dei visitatori parte verso terzi senza un clic.
- Google e Apple per l'accesso si aprono solo quando il cliente tocca il loro pulsante.
- Nel piè di pagina di ogni pagina pubblica: Informativa privacy, Termini, Cookie, ragione sociale e partita IVA del salone (obbligo per i siti di un'attività, art. 35 DPR 633/1972).
- L'informativa del sito è la stessa pagina pubblica `/informativa` che gli store chiedono; vale per app e sito.

### Token nuovi

Sono in `design/tokens.json` e nel tema (`tema.colori.oroAcceso`, `tema.larghezza.contenuto`, `lettura`, `tema.logo.barraAlta`, `tema.misura.barraAlta`, `finestra`, `tema.cartaFedelta.larga`), con i loro test. In più `larghezza.colonna-media` (720) per la colonna della fascia media, `larghezza.menu-in-basso` (560) per la barra in basso, `larghezza.barra-laterale` (280) per la barra laterale del gestionale e `misura.giorno-mini-calendario` (32) per i giorni del mini calendario. Per l'agenda del gestionale (tappa 3) il gruppo `agenda`: `quarto` (18, altezza di un quarto d'ora, scalata con il testo di sistema), `colonna-ore` (52), `tratteggio` (8), `icona` (14, icone dentro un blocco), `punto-ora` (8), `linea-ora` (2) e `distacco` (2, spazio tra due blocchi di fila), più gli stili di testo `blocco` e `blocco-dettaglio`.

| Token                 | Valore                         | Uso                                                 |
| --------------------- | ------------------------------ | --------------------------------------------------- |
| `colore.oro-acceso`   | F2C649 (testo `su-oro` 11,9:1) | Pulsante principale sotto il mouse                  |
| `larghezza.contenuto` | 1200                           | Larghezza massima del contenuto su schermo largo    |
| `larghezza.lettura`   | 640                            | Colonna di profilo, impostazioni, testi lunghi      |
| `logo.barra-alta`     | alto 56                        | Logo nella barra in alto                            |
| `misura.barra-alta`   | 84                             | Altezza della barra in alto                         |
| `carta-fedelta.larga` | 420 × 283                      | Carta su schermo largo, stesse proporzioni          |
| `misura.finestra`     | 480                            | Pannello dal basso quando diventa finestra centrata |

## Testi

- Si dà del tu. Frasi brevi, parole di tutti i giorni, niente gergo tecnico.
- Niente punti esclamativi nei testi di sistema e niente emoji.
- I titoli fanno una domanda o dicono un fatto: "Cosa facciamo?", "Ci vediamo giovedì."
- Un pulsante dice cosa succede: "Conferma", "Sì, disdici", "No, lo tengo". Mai "OK".
- Orari a 24 ore (`17:30`). Giorni abbreviati a tre lettere (`Gio 10`). Prezzi senza decimali dove sono tondi (`22€`), con decimali nei riepiloghi (`22,00 €`).
- Si usano le parole di [`CONTEXT.md`](CONTEXT.md): Cliente, Proprietario, Barbiere, Appuntamento fisso, Carta fedeltà.

## Carta fedeltà, il disegno

- **Quanti timbri lo decide il salone** (da 4 a 12, dal database): una riga fino a 5, due da 6 in su, la prima mai più corta. Con una riga sola i timbri stanno al centro dello spazio di due, così la carta non cambia equilibrio.
- **È un disegno: scala tutto insieme** con la larghezza (155 – 420 punti), non con il testo di sistema. Per questo ciò che dice si ritrova sempre fuori dalla carta, in testo normale che cresce. Nome, numero ed etichette non scendono sotto i 12 punti; "-20%" dentro un timbro segue la carta.
- **Nome lungo:** due righe, poi i puntini. Se la parola più lunga non sta accanto al logo si stringe la spaziatura tra le lettere, per non spezzarla (dai 240 punti in su; sulla carta da 155 una parola come "Massimiliano" va a capo).
- **Retro, timbri mancanti:** il numero in oro, "Timbri allo sconto" e la frase dello sconto (sotto i 220 punti di larghezza la frase si legge solo sotto la carta).
- **Retro, sconto pronto:** "Sconto pronto", la percentuale e a destra il QR, mai sotto 132 punti di lato, margine bianco compreso. Sotto i 300 punti la frase lascia il posto al QR; dove nemmeno il QR sta sulla carta (il sito con lo zoom al 200%, carta da 155) va sotto.
- **Parole:** "timbro" e "sconto", mai "punto", "premio" o "regalo".
- Lo screen reader legge una frase sola: "Carta fedeltà, 8 timbri su 10. Mancano 2 timbri allo sconto."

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

- **Riflesso.** È il colore del logo che si schiarisce lungo una fascia inclinata di 20° e larga circa un terzo del logo, da `oro` a `#FFF4CC` e ritorno. Fuori dalle forme del logo non deve poter comparire nulla: nel codice la fascia ritaglia una copia chiara del logo stesso, mai un elemento chiaro qualsiasi.
- **Caricamento.** A circa 52 pt sotto il logo, una linea tratteggiata larga 140 e alta 2 (grigio `#4A4A4A`, tratti da 6 con 5 di vuoto). L'icona delle forbici (Phosphor `scissors`, 22 pt, `oro`) la percorre da sinistra a destra oscillando di pochi gradi, e dietro di lei il tratteggio diventa una linea piena `oro`. Nell'app segue l'avanzamento vero dell'avvio (font, sessione, primi dati): se un passo tarda, le forbici si fermano lì e continuano a oscillare. C'è in tutte le versioni tranne quella con "riduci movimento".
- Versione completa (circa 3 secondi) alla prima apertura dopo l'installazione o un aggiornamento. Versione media in tutte le altre aperture da zero: la stessa regia a velocità doppia (forbici, nome, puntini e taglio del tratteggio in 880 ms), un riflesso più rapido (720 – 1080) e la salita, in tutto 1,6 secondi (`durata-media`). Le forbici ci sono sempre: è una scelta di Matteo (12/12/2026).
- Il logo lascia il posto alla Home solo quando la Home ha il suo contenuto (font, sessione e primi dati, o il primo tentativo fallito): se i dati tardano, il logo resta e le forbici aspettano sul tratteggio. Così l'animazione copre il caricamento invece di aggiungersi, e non si arriva a una Home vuota. I dati si aspettano al massimo 1 secondo dopo la fine dell'animazione (`attesaDatiMs`): poi la Home entra con i suoi skeleton, per non tenere fermo il cliente sul logo con la rete lenta.
- Con "riduci movimento": logo fermo e dissolvenza verso la Home.
- **Come è costruita.** Ogni pezzo del logo è un disegno fermo; si muovono solo i contenitori (spostamento, rotazione, scala, opacità), mai i tracciati: è ciò che la rende fluida anche sui telefoni economici ([ADR 0004](docs/adr/0004-animazioni-dell-apertura.md), [guida](docs/guida/apertura.md)). Il logo si posa sul logo dell'intestazione della Home (sullo schermo largo su quello della barra in alto, in ogni scheda del cliente); se la pagina aperta non ne ha uno, sale un poco e svanisce.

### Carta fedeltà

- **Segue il dito.** Mentre la si trascina si sposta con il dito (fino a circa 120 pt in orizzontale e 90 in verticale, con freno morbido) e si inclina verso il punto toccato (fino a 15° e 13°). Il riflesso scorre con l'inclinazione, l'ombra si sposta dalla parte opposta.
- **Torna al suo posto.** Al rilascio una molla la riporta dritta con un rimbalzo appena accennato (rigidità 170, smorzamento 13).
- **Si gira con un tocco.** Sul retro, nero con filo oro: quanti timbri mancano allo sconto oppure, a carta piena, lo sconto e il QR. Il tempo che resta sta sotto la carta.
- **Timbro.** Un nuovo timbro entra ruotato e "batte" sulla carta, che ha un piccolo contraccolpo.
- Con "riduci movimento": nessuna inclinazione né molla, la carta si gira con una dissolvenza.
- **Sul sito (SW-03).** Col mouse la carta segue il puntatore: mentre ci passa sopra si inclina verso di lui con gli stessi limiti del dito (15° e 13°), il riflesso e l'ombra si spostano allo stesso modo, e quando il mouse esce torna dritta con la stessa molla. Un clic, Invio o lo spazio la girano. Sul browser del telefono segue il dito come nell'app. Il QR del premio c'è anche sul sito, con le stesse regole.

## Accessibilità

- I contrasti della tabella dei colori sono misurati: testo normale almeno 4,5:1, testo grande ed elementi grafici almeno 3:1.
- Ogni controllo ha un nome leggibile dallo screen reader; le icone decorative sono nascoste.
- Ogni controllo dice anche il suo stato (spuntato, acceso, selezionato, in attesa, disattivato) su iPhone, Android e sito; l'errore di un campo resta collegato al campo.
- Sul sito i titoli di schermata sono intestazioni di primo livello e quelli di sezione di secondo; i menu sono navigazioni fatte di collegamenti, con la pagina aperta segnata.
- Il testo segue la dimensione scelta nel sistema: i layout reggono fino al 130% senza tagliare testo, al 200% restano leggibili e usabili (WCAG 1.4.4) e fino al 310% delle dimensioni di accessibilità di iPhone nulla esce dallo schermo o si sovrappone. Hanno un tetto i titoli grandi e il testo dei controlli (200%, vedi [Ogni dispositivo, sempre](#ogni-dispositivo-sempre)); i titoli e si rimpiccioliscono se la loro parola più lunga non sta nella riga (schermo stretto, testo ingrandito, nome lungo): un titolo non esce mai dallo schermo e non va a capo a metà parola. Pulsanti, campi e righe hanno un'altezza minima, mai fissa.
- Sul sito il fuoco da tastiera è sempre visibile (vedi [Mouse e tastiera](#mouse-e-tastiera)) e ogni schermata si usa tutta con la sola tastiera.

## Schermate di riferimento

Terza versione delle anteprime, approvata da Matteo il 10/12/2026. Nomi, prezzi, orari e foto sono segnaposto. I numeri sotto ogni schermata sono quelli usati nelle conversazioni con Matteo.

| File in `design/riferimenti/`             | Cosa mostra                                                                                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cliente-accesso.jpg`                     | Apertura, benvenuto con le tre icone di accesso, registrazione, codice, permesso notifiche                                                                                       |
| `cliente-home.jpg`                        | Home, pagina intera con mappa in fondo, "I nostri lavori", vetrina                                                                                                               |
| `cliente-prenotazione.jpg`                | I tre passi della prenotazione, con solo orari liberi                                                                                                                            |
| `cliente-appuntamenti-notifiche.jpg`      | Elenco e dettaglio degli appuntamenti, disdetta, notifiche in arrivo, scelta delle notifiche                                                                                     |
| `cliente-carta-profilo.jpg`               | Carta fedeltà oro, carta piena con QR, lettura del QR in salone, profilo                                                                                                         |
| `proprietario-calendario-ipad.jpg`        | Calendario su schermo largo: giorno per barbiere, settimana                                                                                                                      |
| `proprietario-calendario-telefono.jpg`    | Lo stesso calendario su telefono, in verticale e girato                                                                                                                          |
| `proprietario-appuntamenti-avvisi.jpg`    | Nuovo appuntamento (cliente suggerito o solo nome), appuntamento fisso, clienti, avvisi, servizi                                                                                 |
| `proprietario-chiusure-fine-giornata.jpg` | Chiusura di uno o più giorni con avviso ai clienti, conferma di fine giornata anche a ritroso                                                                                    |
| `proprietario-salone-foto-numeri.jpg`     | Impostazioni del salone, foto e video dei lavori, prodotto in vetrina, numeri del salone                                                                                         |
| `mappa-dei-font.jpg`                      | Quale font e quale peso sta dove (dalla seconda versione: vale per i font, non per logo e icone)                                                                                 |
| `sito-*.jpg`                              | Sito su computer e tablet (10/12/2026, decisioni SW-01 – SW-04): prima e dopo, Home, pagina pubblica, prenotazione, accesso, carta, profilo, tablet, gestionale, stati col mouse |

## Ancora da fare

- Componenti reali: tappa 1. Ci sono il tema (`src/theme/`) e i primi componenti (testo, titolo, icona, logo, pulsante, skeleton, avviso, riga di elenco, card evidenziata, tessera, avatar, barra del menu, barra in alto, pannello dal basso, casella, interruttore, campo, campo del codice, pulsante di accesso, testata, azione scritta, in `src/components/`, visibili nel catalogo in sviluppo). Con la tappa 2 si aggiungono riga selezionabile, scelta del barbiere, primo posto libero, giorno, orario, pillola, avanzamento a passi e barra di riepilogo (misure `tessera-giorno` 62 e `tessera-orario` 48). Con la tappa 3 i campi dei moduli del gestionale: regolatore (campo dell'ora e della durata), campo prezzo, intervallo di date ed elenco riordinabile; gli altri arrivano nelle prossime PR.
- Le foto vere di barbieri, tagli e prodotti sostituiscono i segnaposto (decisione F1-10).
- Sito su schermo largo: barra in alto e token nuovi sono nel codice (SW-01); riepilogo laterale e disposizioni delle schermate arrivano con le PR delle schermate (SW-01 – SW-04). L'anello del fuoco da tastiera su `:focus-visible` c'è (`src/app/+html.tsx`, token `misura.anello-fuoco` e `misura.distacco-anello-fuoco`). Ancora da fare per il sito: cambio in 150 ms col mouse, collegamento "Vai al contenuto", marchio e voci della barra come collegamenti veri (`href`, apribili in un'altra scheda e seguiti da Google; per lo screen reader sono già collegamenti con `aria-current` sulla pagina aperta).
- Prima immagine del sito su computer: la pagina statica è generata senza finestra, quindi `useLarghezza()` risponde `compatta` fino al montaggio e la pagina passa dal disegno del telefono a quello largo appena parte il JavaScript (un salto visibile, che conta per Google). La correzione è scegliere la fascia con una media query CSS già nell'HTML statico; si fa con la pagina pubblica (SW-02).
