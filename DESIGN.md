# Design system

Fonte unica delle regole visive dell'app e del sito di Galluccio Parrucchieri. I valori esatti sono in [`design/tokens.json`](design/tokens.json); le schermate di riferimento approvate da Matteo sono in [`design/riferimenti/`](design/riferimenti/); il logo è in [`design/logo/`](design/logo/).

Stato: direzione visiva, font e componenti approvati sulle anteprime del 9/12/2026. Il tema nel codice (`src/theme/`) nasce nella tappa 1 e riprende questi valori uno a uno.

## Regole che valgono sempre

- Ogni schermata usa solo token e componenti del design system: niente colori, spazi, font, raggi o durate scritti a mano nel codice.
- Un componente nuovo nasce nel design system, non dentro una schermata.
- Durante i caricamenti si usano skeleton con la forma del contenuto in arrivo, mai schermate vuote o spinner generici dove uno skeleton è meglio.
- Accessibilità: contrasto WCAG 2.1 AA, aree toccabili di almeno 44 × 44 pt, testo che segue la dimensione scelta dal sistema, rispetto di "riduci movimento".
- Icone da set reali (Better Icons), mai disegnate a mano.
- Testi in italiano, chiari e brevi, rivisti contro l'aspetto "scritto da IA".

## Identità

Un salone da barbiere, nero e oro. Il fondo è quasi nero, il testo è un bianco caldo, l'oro compare poco e sempre per lo stesso motivo. I titoli sono grandi, in maiuscolo, nel carattere del logo. L'organizzazione delle schermate segue le immagini di riferimento scelte da Matteo.

Tre cose rendono riconoscibile l'app e non vanno diluite:

1. **Titoli enormi e compatti**, con il punto o il punto interrogativo finale in oro ("COSA FACCIAMO?").
2. **Un solo oro pieno**, senza sfumature, su fondo scuro.
3. **Il selezionato è chiaro**: la riga o il giorno scelti diventano bianco caldo con testo nero, l'oro resta per l'azione.

## Logo

- Si usa sempre il **logo completo**: forbici, scritta "Galluccio Parrucchieri" e "L.G. Hair Style". Mai solo le forbici, mai ritagliato.
- Su fondo scuro si usa la versione **oro con texture** (`galluccio-oro-texture.png`), che è l'originale del salone. Sotto i 64 pt di altezza la texture si impasta: si passa a `galluccio-oro-piatto.svg`.
- Sopra l'oro si usa `galluccio-nero.svg`. In contesti a un colore (stampa, icone di sistema) `galluccio-bianco.svg` o `galluccio-nero.svg`.
- Altezze: 84 pt nell'intestazione della Home e del gestionale, 96 pt nella barra laterale su schermo largo, circa 310 pt di larghezza nella schermata di apertura.
- Attorno al logo resta libero almeno un quarto della sua altezza. Non si ricolora, non si deforma, non gli si mette un'ombra.
- L'oro del logo (`#C59732` nella versione piatta) è più scuro dell'oro dell'interfaccia: è voluto. Il logo resta com'è, l'interfaccia usa un oro più vivo per pulsanti ed evidenze.

## Colori

Tema unico scuro. Valori e uso in `design/tokens.json`, gruppo `colore`.

| Token              | Valore    | Contrasto sul fondo | Uso                                             |
| ------------------ | --------- | ------------------- | ----------------------------------------------- |
| `sfondo`           | `#0E0E0E` |                     | Fondo delle schermate                           |
| `superficie`       | `#1A1A1A` |                     | Card, righe, campi, barra del menu              |
| `superficie-alta`  | `#242424` |                     | Avatar, tessere, blocchi del calendario         |
| `bordo`            | `#2B2B2B` | 1,4:1 (decorativo)  | Filo di card e separatori                       |
| `bordo-forte`      | `#6B6964` | 3,5:1               | Contorno di campi, radio, caselle               |
| `testo`            | `#F4F1EA` | 17,1:1              | Testo principale; fondo del selezionato         |
| `testo-secondario` | `#A8A6A0` | 7,9:1               | Descrizioni, etichette                          |
| `testo-tenue`      | `#85837D` | 5,1:1               | Segnaposto, menu non attivo, ore del calendario |
| `oro`              | `#EBB526` | 10,3:1              | Azione principale e stato "adesso"              |
| `pericolo`         | `#FF7A6B` | 7,6:1               | Disdire, eliminare, non venuto                  |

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
- Area toccabile minima 44 × 44. Pulsante principale alto 54, secondario 48, campo 52.
- L'azione principale sta in basso, dove arriva il pollice.
- Ombre solo per ciò che galleggia sopra la pagina (barra del menu, barra di riepilogo, pulsante "+"). Le card non hanno ombra: si staccano per colore.

## Componenti

Ogni componente esiste una volta sola e legge i token. Stati da prevedere per tutti i controlli: normale, premuto, selezionato, disabilitato, in caricamento, errore.

| Componente            | Aspetto                                                                                 | Note                                                                  |
| --------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Titolo di schermata   | `titolo-m` o `titolo-l`, con punto finale in oro                                        | Uno per schermata                                                     |
| Etichetta             | `etichetta` in `testo-secondario`                                                       | Sopra il titolo o sopra un gruppo                                     |
| Pulsante principale   | Fondo oro, testo `su-oro`, raggio 18, alto 54                                           | Uno per schermata                                                     |
| Pulsante secondario   | Fondo `superficie`, filo `bordo`, testo chiaro                                          |                                                                       |
| Pulsante di pericolo  | Trasparente, testo e filo rossi                                                         | Sempre con conferma in un pannello                                    |
| Pillola               | Alta 44, contorno; selezionata: fondo chiaro e testo nero                               | Filtri, azioni brevi ("Sposta", "Riprenota")                          |
| Card evidenziata      | Fondo oro, raggio 24, numero grande in trasparenza in alto a destra, tagliato dal bordo | Prossimo appuntamento. Una sola per schermata                         |
| Riga selezionabile    | Fondo `superficie`; selezionata: fondo chiaro, testo nero, spunta in oro                | Servizi                                                               |
| Riga di elenco        | Nome `riga`, sotto `secondario`, a destra numero o azione, separatore `bordo`           | Clienti, storico, impostazioni                                        |
| Giorno                | Tessera 56 – 62 di altezza: sigla del giorno e numero in `numero`; selezionato chiaro   | Solo giorni prenotabili                                               |
| Orario                | Tessera alta 48, raggio 14; selezionato in oro                                          | Si mostrano **solo gli orari liberi**, divisi in mattina e pomeriggio |
| Primo posto libero    | Card con filo oro, icona lampo, pulsante "Prendilo"                                     | Un tocco porta alla conferma                                          |
| Avatar                | Cerchio con foto o iniziali; selezionato con anello oro                                 | Barbieri, clienti                                                     |
| Campo                 | Alto 52, raggio 14, etichetta sopra, contorno `bordo-forte`                             | Errore: testo rosso sotto, mai solo il bordo                          |
| Interruttore          | Acceso in oro                                                                           |                                                                       |
| Barra del menu        | Pillola galleggiante in basso, raggio 28, 4 – 5 voci con icona e nome                   | Su schermo largo diventa barra laterale                               |
| Barra di riepilogo    | Galleggiante in basso: riepilogo a sinistra, pulsante principale a destra               | Passi della prenotazione                                              |
| Pannello dal basso    | Raggio 28 in alto, maniglia, velo dietro                                                | Conferme e dettaglio rapido                                           |
| Avanzamento a passi   | Tre trattini sotto l'intestazione, quelli fatti in oro                                  | "Passo 2 di 3"                                                        |
| Carta fedeltà         | Card con logo completo, nome, 10 timbri: presi in oro, da prendere tratteggiati         | In app sarà animata in 3D (decisione ST-02)                           |
| Blocco del calendario | Raggio 8; passato attenuato, in corso in oro, futuro `superficie-alta`, fisso con icona | Sotto i 38 pt di altezza una riga sola: ora, nome, servizio           |
| Segnaposto foto       | Riquadro scuro con icona immagine                                                       | Solo finché manca la foto vera                                        |
| Skeleton              | Sagome in `superficie` con la forma del contenuto                                       | Al posto di ogni caricamento                                          |

## Schermate che si adattano

Una sola app e le stesse schermate per telefono, tablet e sito: cambia quante cose entrano, non i componenti.

| Larghezza        | Dispositivo tipico                  | Navigazione             | Calendario del gestionale                       |
| ---------------- | ----------------------------------- | ----------------------- | ----------------------------------------------- |
| Compatta, < 600  | Telefono in verticale               | Barra del menu in basso | Un barbiere alla volta, oppure elenco           |
| Media, 600 – 899 | Telefono girato, tablet piccolo     | Nessuna barra fissa     | Colonne dei barbieri, intestazione ridotta      |
| Larga, ≥ 900     | iPad in orizzontale, computer, sito | Barra laterale          | Barra laterale con mini calendario, più colonne |

Le schermate del cliente restano a una colonna centrata anche su schermo largo, con larghezza massima di lettura.

## Testi

- Si dà del tu. Frasi brevi, parole di tutti i giorni, niente gergo tecnico.
- Niente punti esclamativi nei testi di sistema e niente emoji.
- I titoli fanno una domanda o dicono un fatto: "Cosa facciamo?", "Ci vediamo giovedì."
- Un pulsante dice cosa succede: "Conferma", "Sì, disdici", "No, lo tengo". Mai "OK".
- Orari a 24 ore (`17:30`). Giorni abbreviati a tre lettere (`Gio 10`). Prezzi senza decimali dove sono tondi (`22€`), con decimali nei riepiloghi (`22,00 €`).
- Si usano le parole di [`CONTEXT.md`](CONTEXT.md): Cliente, Proprietario, Barbiere, Appuntamento fisso, Carta fedeltà.

## Movimento

Durate 150 ms (risposta a un tocco), 250 ms (passaggio tra stati), 400 ms (ingresso di una schermata o di un pannello), con curva `cubic-bezier(0.2, 0, 0, 1)`. Con "riduci movimento" attivo restano solo le dissolvenze. L'animazione del logo in apertura e la carta fedeltà in 3D sono ancora da progettare (decisioni ST-01 e ST-02).

## Accessibilità

- I contrasti della tabella dei colori sono misurati: testo normale almeno 4,5:1, testo grande ed elementi grafici almeno 3:1.
- Ogni controllo ha un nome leggibile dallo screen reader; le icone decorative sono nascoste.
- Il testo segue la dimensione scelta nel sistema: i layout reggono fino al 130% senza tagliare testo. I titoli grandi crescono meno del resto.
- Il fuoco da tastiera è visibile sul sito.

## Schermate di riferimento

Anteprime approvate come direzione. Nomi, prezzi, orari e foto sono segnaposto.

| File in `design/riferimenti/`          | Cosa mostra                                                 |
| -------------------------------------- | ----------------------------------------------------------- |
| `cliente-home.jpg`                     | Home, pagina intera con mappa in fondo, tagli, vetrina      |
| `cliente-prenotazione.jpg`             | I tre passi della prenotazione, con solo orari liberi       |
| `cliente-carta-profilo.jpg`            | Carta fedeltà, QR a carta piena, profilo, notifiche         |
| `proprietario-calendario-ipad.jpg`     | Calendario su schermo largo: giorno per barbiere, settimana |
| `proprietario-calendario-telefono.jpg` | Lo stesso calendario su telefono, in verticale e girato     |
| `mappa-dei-font.jpg`                   | Quale font e quale peso sta dove                            |

## Ancora da fare

- Tono definitivo dell'oro: `#EBB526` è quello delle anteprime, proposto e non contestato (decisione F1-02).
- Animazione del logo e carta fedeltà in 3D (ST-01, ST-02).
- Tema nel codice e componenti reali: tappa 1.
- Le foto vere di barbieri, tagli e prodotti sostituiscono i segnaposto.
