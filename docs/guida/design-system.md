# Design system

Come è fatto il sistema visivo di Galluccio Parrucchieri, dove stanno i suoi pezzi e come si cambia qualcosa senza toccare le schermate una per una. Le regole d'uso (quando usare l'oro, come si scrive un titolo, come si comporta un pulsante) stanno in [`DESIGN.md`](../../DESIGN.md): questa pagina spiega il meccanismo.

## A cosa serve

L'app, il gestionale e il sito devono sembrare una cosa sola, e Matteo deve poter cambiare idea su un colore o su un font senza rifare le schermate. Per questo ogni valore visivo ha un nome e sta in un posto solo: le schermate usano i nomi, mai i valori.

Esempio concreto: il font del testo oggi è Barlow. Se domani diventa Inter si cambia una voce, si aggiungono i file del nuovo font, si riguardano le schermate di riferimento. Nessuna schermata nomina "Barlow".

## I tre livelli

| Livello         | Cos'è                                                                                                | Dove sta                                                 | Stato               |
| --------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------- |
| 1. Token        | I valori con un nome: `colore.oro`, `font.testo.famiglia`, `spazio.margine-schermata`, `raggio.card` | [`design/tokens.json`](../../design/tokens.json)         | Scritto             |
| 2. Tema         | Gli stessi valori in forma usabile dal codice, con un solo punto di ingresso                         | `src/theme/`                                             | Fatto (tappa 1)     |
| 3. Componenti   | I pezzi riusabili che leggono il tema: testo, pulsante, campo, riga, card, barra del menu, skeleton  | `src/components/`                                        | Nasce nella tappa 1 |
| (sopra a tutto) | Le schermate, che compongono i componenti e non definiscono colori, font o misure propri             | `src/app/` (rotte) e le cartelle delle singole schermate | Dalla tappa 1       |

La regola che tiene insieme il tutto: **le schermate importano componenti, i componenti importano il tema, il tema riprende i token.** Un colore scritto a mano dentro una schermata è un errore da correggere, non una scorciatoia.

## Cosa c'è in `tokens.json`

| Gruppo          | Contenuto                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| `colore`        | Sfondi, superfici, bordi, testi, oro, colori su fondo oro e su fondo chiaro, pericolo, velo             |
| `font`          | Le due famiglie: titoli (Saira Semi Condensed 900, maiuscolo) e testo (Barlow, pesi 500, 600, 700, 800) |
| `testo`         | Gli stili di testo con misura, peso e interlinea: dai titoli grandi all'etichetta                       |
| `spazio`        | La scala degli spazi e il margine laterale delle schermate                                              |
| `raggio`        | I raggi degli angoli, per tipo di elemento                                                              |
| `misura`        | Altezze di pulsanti e campi, area toccabile minima, barra del menu, misure delle icone                  |
| `icone`         | La famiglia di icone (Phosphor), i pesi e la regola per i marchi                                        |
| `logo`          | Quale file usare e la misura del logo in ogni punto dell'app                                            |
| `carta-fedelta` | Misure della carta fedeltà e dei timbri                                                                 |
| `larghezza`     | Le tre fasce di schermo (compatta, media, larga) su cui si adattano le schermate                        |
| `movimento`     | Durate e curva delle animazioni; tempi del logo all'apertura e molle della carta fedeltà                |
| `ombra`         | Le poche ombre ammesse                                                                                  |

Ogni voce ha il valore e, dove serve, una riga che dice a cosa serve. I nomi sono in italiano e dicono il ruolo (`testo-secondario`, `su-oro`), non l'aspetto: così un valore può cambiare senza rinominare nulla.

## Il tema nel codice

Il tema **legge** `design/tokens.json`, non ne copia i valori: cambiare un token cambia l'app, senza toccare `src/theme/`. Si usa sempre da un solo punto:

```tsx
import { tema, propsTesto, useLarghezza } from '@/theme';

<View style={{ backgroundColor: tema.colori.superficie, padding: tema.spazio.margineSchermata, borderRadius: tema.raggio.card }} />
<Text {...propsTesto('titoloM')}>Cosa facciamo?</Text>
```

| File                                  | Cosa fa                                                                                                                                                        |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/theme/token.ts`                  | L'unico file che importa `tokens.json`                                                                                                                         |
| `src/theme/index.ts`                  | `tema` (colori, testo, spazio, raggio, misura, movimento, ombra, logo, cartaFedelta, larghezza), `propsTesto()`, `useLarghezza()`, `fasciaDiLarghezza()`       |
| `src/theme/conversioni.ts`            | Funzioni pure che traducono i valori CSS dei token: nomi in camelCase, `em` in punti, `cubic-bezier(…)` in quattro numeri, ombra CSS in `boxShadow`, contrasto |
| `src/theme/testo.ts`                  | Gli stili di testo: font, misura, interlinea in punti, spaziatura, maiuscolo, tetto alla crescita dei titoli grandi                                            |
| `src/theme/font.ts`                   | I file dei font e il loro nome su ogni piattaforma                                                                                                             |
| `src/theme/caricamento-font(.web).ts` | `useFontPronti()`: su iPhone e Android i font sono già nell'app, sul sito si scaricano con `useFonts`                                                          |
| `app.config.ts` (radice)              | Configurazione di Expo con i colori presi dai token: tema scuro, splash, sfondo della finestra, barra di stato chiara, font inclusi con il plugin `expo-font`  |

Regole del tema:

- **Nomi**: le voci dei token diventano camelCase (`testo-secondario` → `tema.colori.testoSecondario`). La scala degli spazi ha anche i passi con un nome (`xxs` = 4 … `xxl` = 32).
- **Curve**: `tema.movimento.curva` è la quaterna di `cubic-bezier`; un'animazione la usa con `Easing.bezier(...tema.movimento.curva)` di Reanimated.
- **Ombre**: `tema.ombra.sospeso` va dato a `boxShadow`, che React Native capisce su iPhone, Android e sito.
- **Font**: nessun componente nomina un font. Su iPhone il font si chiama con il nome PostScript (`Barlow-Medium`), su Android e sul sito con il nome del file (`Barlow_500Medium`). Non si passa mai `fontWeight`: ogni peso è un file a sé, e un peso in più farebbe disegnare un grassetto finto.
- **Testo grande**: misura e interlinea sono in punti e React Native le fa crescere da solo, insieme, con la dimensione del testo scelta nel sistema. Il tema non le moltiplica per la scala (crescerebbero due volte, decisione T1-07). Solo `titoloXl`, `titoloL` e `titoloM` hanno un tetto (130%, `scala-massima` nei token): per questo un `<Text>` prende lo stile con `propsTesto(nome)`, che aggiunge `maxFontSizeMultiplier` dove serve.
- **Larghezza**: `useLarghezza()` dice in che fascia è la finestra (`compatta`, `media`, `larga`) e si aggiorna quando si gira il telefono.

## Come si cambia qualcosa

### Un colore, uno spazio, un raggio

1. Si cambia il valore in `design/tokens.json`: il tema lo legge da lì, non c'è altro da cambiare nel codice.
2. Se è un colore di testo o di sfondo si ricalcola il contrasto e si aggiorna la tabella dei colori in `DESIGN.md`. Sotto 4,5:1 per il testo normale il cambio non passa.
3. Si riguardano le schermate di riferimento toccate dal cambio e, se l'aspetto cambia in modo visibile, si mostra a Matteo un prima e dopo.

### Il font

Il font del testo è la voce `font.testo.famiglia`, quello dei titoli `font.titoli.famiglia`.

1. Si cambia la voce nei token.
2. Si installa il pacchetto del nuovo font (`npx expo install @expo-google-fonts/<nome>`) e si aggiornano, insieme, `fileFont` in `src/theme/font.ts` (nome del file e nome PostScript di ogni peso), `fileDeiFont` in `app.config.ts` e gli import di `src/theme/caricamento-font.web.ts`. Un test controlla che le tre liste coincidano e che i file esistano.
3. Si riguardano le schermate: un font più largo o più stretto sposta gli a capo. Le misure del testo sono tarate su Barlow, che è stretto; con un font più largo `riga`, `corpo` e `secondario` scendono di circa 1 pt.

Il cambio arriva agli utenti con un normale aggiornamento dell'app.

### Un componente nuovo

Un pezzo di interfaccia entra tra i componenti condivisi quando compare in almeno due schermate, ha un nome chiaro ("riga del servizio", "blocco del calendario") e si descrive con poche varianti. Fino ad allora resta nella schermata che lo usa. Quando entra:

1. si aggiunge alla tabella dei componenti in `DESIGN.md`, con varianti e stati (normale, premuto, disattivato, in caricamento);
2. usa solo valori del tema;
3. ha il suo skeleton se mostra dati che arrivano dalla rete.

## Schermate che si adattano

Non esistono una versione per telefono e una per iPad: ogni schermata è una sola e si dispone in base alla larghezza disponibile, secondo le tre fasce in `larghezza`. Il caso guida è il calendario del gestionale:

| Fascia   | Larghezza  | Calendario del gestionale                                                    |
| -------- | ---------- | ---------------------------------------------------------------------------- |
| Compatta | fino a 599 | Un barbiere alla volta, con il selettore in alto                             |
| Media    | 600 – 899  | Colonne affiancate per barbiere, senza pannello laterale                     |
| Larga    | da 900     | Pannello a sinistra (mese e barbieri) e colonne affiancate per ogni barbiere |

Girare il telefono o affiancare due app su iPad cambia fascia e la schermata si ridispone da sola. La tabella completa è in `DESIGN.md`, sezione "Schermate che si adattano".

## Logo e riferimenti

- [`design/logo/`](../../design/logo/): il logo in tutte le varianti fornite. Si usa sempre intero, mai ritagliato o ridisegnato, alle misure del gruppo `logo` dei token: sono le misure viste su un telefono vero.
- [`design/prototipi/movimento/`](../../design/prototipi/movimento/): il logo animato all'apertura e la carta fedeltà che segue il dito, da aprire nel browser. Chi costruisce queste due animazioni copia da qui tempi e molle, riportati anche nei token (`movimento.apertura`, `movimento.carta`).
- [`design/riferimenti/`](../../design/riferimenti/): le anteprime approvate il 10/12/2026 (terza versione). Sono il termine di confronto per chi costruisce una schermata. I dati che mostrano (nomi, prezzi, orari, foto) sono segnaposto: quelli veri arrivano dal database.

## Controlli

- I test in `src/__tests__/tema/` confrontano il tema con `tokens.json` (ogni colore presente e valido, stili di testo, spazi, movimento, ombre), **ricalcolano i contrasti** della tabella dei colori di `DESIGN.md` e controllano i minimi WCAG sulle coppie usate, provano le conversioni e i font su ogni piattaforma, e che `app.config.ts` prenda i colori dai token. Cambiare un colore senza aggiornare la tabella di `DESIGN.md` fa fallire i test.
- Il lint vieta colori, font, misure del testo, spazi, raggi e durate scritti a mano fuori da `src/theme/`, e l'import diretto delle icone ([controlli automatici](controlli-automatici.md#il-lint-del-design-system)).
- Un cambio a `design/tokens.json` o a `design/logo/` fa partire la CI completa, con questi test.
- In CI il detector di `unslop-anything` cerca i segni di interfaccia generica (job Aspetto).

## Cosa manca

- I componenti nel codice (tappa 1).
- La conferma di Matteo sul movimento del logo e della carta (decisione F1-17 in [`../decisioni-aperte.md`](../decisioni-aperte.md)); la tecnica con cui costruirli nell'app si sceglie nel piano (ST-01, ST-02).
