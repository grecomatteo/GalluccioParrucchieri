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

| Gruppo          | Contenuto                                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `colore`        | Sfondi, superfici, bordi, testi, oro, colori su fondo oro e su fondo chiaro, pericolo, velo                                                           |
| `font`          | Le due famiglie: titoli (Saira Semi Condensed 900, maiuscolo) e testo (Barlow, pesi 500, 600, 700, 800)                                               |
| `testo`         | Gli stili di testo con misura, peso e interlinea: dai titoli grandi all'etichetta                                                                     |
| `spazio`        | La scala degli spazi e il margine laterale delle schermate                                                                                            |
| `raggio`        | I raggi degli angoli, per tipo di elemento                                                                                                            |
| `misura`        | Altezze di pulsanti e campi, area toccabile minima, barra del menu, misure delle icone                                                                |
| `icone`         | La famiglia di icone (Phosphor), i pesi e la regola per i marchi                                                                                      |
| `logo`          | Quale file usare e la misura del logo in ogni punto dell'app                                                                                          |
| `carta-fedelta` | Misure della carta fedeltà e dei timbri                                                                                                               |
| `larghezza`     | Le tre fasce di schermo (compatta, media, larga) su cui si adattano le schermate, e la larghezza massima della colonna del cliente (`colonnaCliente`) |
| `movimento`     | Durate e curva delle animazioni; tempi del logo all'apertura e molle della carta fedeltà                                                              |
| `ombra`         | Le poche ombre ammesse                                                                                                                                |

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

## I componenti nel codice

Ogni componente sta in `src/components/<nome>/index.tsx`, legge solo il tema e si importa con `@/components/<nome>`. Le schermate non scrivono mai uno stile di testo, un colore o un'icona a mano: usano questi pezzi.

| Componente                                   | Dove                | Cosa fa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Testo`                                      | `testo/`            | Un `<Text>` con uno stile dei token (`stile`, di base `corpo`), un colore dei token (`colore`; `secondario` ed `etichetta` partono da `testoSecondario`) e `cifreFisse` per orari e prezzi in colonna                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `Etichetta`                                  | `testo/`            | Il maiuscoletto spaziato sopra un titolo o un gruppo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Titolo`                                     | `testo/`            | `livello` `xl`, `l`, `m`, `s`; il punto (o `?`, `!`) finale si colora d'oro da solo; lo screen reader lo annuncia come intestazione (sul sito `h1` per `xl`, `l`, `m` e `h2` per `s`). Su Android aggiunge in alto lo spazio per gli accenti delle maiuscole (È), che l'interlinea stretta taglierebbe                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Icona`                                      | `icona/`            | Solo le icone Phosphor elencate in `icone`, per ruolo (`home`, `forbici`, `avanti`…), in tre misure (`riga`, `menu`, `tessera`) e tre pesi. O ha un'`etichetta` per lo screen reader o è dichiarata `decorativa`: TypeScript non accetta una via di mezzo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Pulsante`                                   | `pulsante/`         | Varianti `principale`, `secondario`, `pericolo`; stati premuto, `disattivato`, `inCaricamento` (la scritta resta, invisibile, così il pulsante non cambia misura). Altezza minima dai token, mai fissa: con il testo grande cresce                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `Skeleton`, `GruppoSkeleton`                 | `skeleton/`         | Sagome che pulsano piano (Reanimated); con "riduci movimento" restano ferme. Il gruppo è l'unico elemento letto dallo screen reader ("Caricamento"), le sagome sono nascoste                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `AvvisoInLinea`                              | `avviso/`           | Messaggio di errore o informazione dentro la schermata. Lo screen reader lo legge appena compare (errore subito, informazione quando ha finito di parlare)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `RigaDiElenco`                               | `riga/`             | Nome, riga sotto e a destra un valore a cifre fisse; con `onPress` diventa un pulsante con la freccia. Lo screen reader la legge come un pezzo solo ("Marco Rossi, 12 tagli, 17:30"). L'ultima di un elenco ha `separatore={false}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `CardEvidenziata`, `CardEvidenziataSkeleton` | `card-evidenziata/` | La card oro, una per schermata: etichetta, titolo, riga e azioni (`children`). Il `numeroDiSfondo` è decorativo e lo screen reader lo salta                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `TesseraIcona`                               | `tessera/`          | Quadrato con un'icona piena, per i contatti rapidi. Senza scritta: `etichetta` è obbligatoria e dice l'azione ("Chiama il salone"). Riceve `icona` oppure `marchio` (`whatsapp`, `instagram`), mai entrambi: il tipo lo impedisce                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Avatar`, `AvatarSkeleton`                   | `avatar/`           | Foto con `expo-image` o, se manca o non si carica, le iniziali (`iniziali()`: prima lettera del primo e dell'ultimo nome). `selezionato` aggiunge l'anello oro senza cambiare misura. `decorativo` quando il nome è già scritto accanto                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `BarraMenu`                                  | `barra-menu/`       | La pillola del menu: riceve le voci (`chiave`, `nome`, `icona`) e quella attiva, e dice quale è stata toccata. Non conosce le rotte: la collega alla navigazione chi la usa. Su iPhone e Android è una barra di schede per lo screen reader ("Home, selezionata, scheda 1 di 4"; su Android la posizione arriva come suggerimento, perché TalkBack non la dice); sul sito è un `<nav>` di collegamenti con `aria-current="page"` sulla voce aperta. Il nome della voce cresce fino al 150%                                                                                                                                                                                                                                                                                                                                       |
| `PannelloDalBasso`                           | `pannello/`         | Il pannello per conferme e dettagli rapidi, in un `Modal`: sale dal basso con il velo dietro (Reanimated) e si chiude toccando il velo, trascinandolo giù oltre un terzo della sua altezza o con un colpo deciso, con il tasto indietro di Android e con il gesto "indietro" di VoiceOver. Con "riduci movimento" non scorre e non si trascina: compare e scompare in dissolvenza. Lo screen reader resta dentro il pannello finché è aperto                                                                                                                                                                                                                                                                                                                                                                                     |
| `Casella`                                    | `casella/`          | Casella da spuntare con la sua scritta, per consensi e scelte sì/no; tutta la riga si tocca (almeno 44 di altezza). Spuntata: quadrato oro con la spunta scura                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `Interruttore`                               | `interruttore/`     | Interruttore con scritta e descrizione, acceso in oro. Tutta la riga si tocca e lo screen reader la legge come un interruttore solo ("Promemoria, Il giorno prima, attivo"). Sul sito il controllo è la levetta (un `<input>` con lo stesso nome, si commuta con la barra spaziatrice) e la riga non prende il focus, così Tab si ferma una volta sola                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Campo`                                      | `campo/`            | Campo di testo con l'etichetta sopra e l'icona a sinistra. L'errore (`errore`) è un testo rosso con icona sotto il campo, letto dallo screen reader appena compare, e il bordo diventa rosso: mai il solo bordo. Errore o aiuto descrivono il campo anche dopo: su iPhone e Android come suggerimento, sul sito con `aria-describedby`, e con l'errore il campo è `aria-invalid`. `aiuto` per una spiegazione breve, `password` per nascondere il testo con il pulsante mostra/nascondi. Bordo e fondo sono del campo stesso, così sul sito l'anello di focus del browser (in oro) gira intorno a tutto il campo. Accetta le props di `TextInput` (`autoComplete`, `keyboardType`…) e `ref` (`RiferimentoCampo`) per passare al campo dopo con "Invio": `returnKeyType="next"` e `onSubmitEditing={() => dopo.current?.focus()}` |
| `CampoCodice`                                | `campo-codice/`     | Il codice a 6 cifre: un solo campo di testo trasparente sopra sei caselle disegnate, così funzionano incolla, il suggerimento del codice della tastiera (`oneTimeCode` su iPhone, `one-time-code` su Android e sito) e la cancellazione. Tiene solo le cifre (`soloCifre()`: un codice incollato con spazi o parole va bene) e chiama `onCompleto` quando sono sei                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `PulsanteAccesso`                            | `pulsante-accesso/` | Quadrato di 76 con il solo marchio, tutti della stessa misura. `fondo="marchi"` (bianco puro, `fondo-marchi`) per Apple e Google, `fondo="oro"` per l'email. Con `fondo="marchi"` ha il filo `bordo-marchi` chiesto da Google. Il figlio è un `<Marchio>`; l'`etichetta` è obbligatoria ("Continua con Apple")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `Marchio`                                    | `marchio/`          | Il marchio ufficiale di Apple, Google, WhatsApp o Instagram, come immagine decorativa (il nome lo dice il pulsante). Le proporzioni seguono le regole di ogni marchio: Apple alto quanto il pulsante, la G di Google metà lato, WhatsApp e Instagram alla misura delle icone delle tessere. File, fonti e regole in [`assets/marchi/README.md`](../../assets/marchi/README.md); mai modificarli, ricolorarli o ritagliarli                                                                                                                                                                                                                                                                                                                                                                                                       |
| `SchermataModulo`                            | `modulo/`           | La schermata di un modulo: i campi scorrono e il campo attivo resta sopra la tastiera; il `piede` (il pulsante principale) sta in basso e sale con la tastiera fotogramma per fotogramma (`react-native-keyboard-controller`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Il catalogo

In sviluppo l'indirizzo `/catalogo` (sul sito `http://localhost:8081/catalogo`; sul telefono con il link `exp://<indirizzo>:8081/--/catalogo`, con Expo Go) mostra tutti i componenti in tutti gli stati: è il posto dove guardarli dopo un cambio ai token. La rotta sta nel gruppo `src/app/(sviluppo)/`, che fuori dallo sviluppo (`__DEV__` falso) rimanda alla Home: nelle build per gli store e sul sito pubblicato il catalogo non si apre.

### Aggiungere un'icona

1. Si cerca l'icona su [phosphoricons.com](https://phosphoricons.com) (o con la skill Better Icons): mai disegnarne una.
2. In `src/components/icona/index.tsx` si importa dal suo file (`phosphor-react-native/src/icons/<Nome>`) e si aggiunge una voce in `icone`, con un nome che dice il ruolo e non la forma (`indicazioni`, non `freccia`).
3. Il lint vieta l'import di Phosphor fuori da `src/components/icona/`: importare il pacchetto intero porterebbe nel sito tutte le icone in tutti i pesi.

### Fornitori alla radice

`src/app/_layout.tsx` avvolge l'app in `GestureHandlerRootView` (gesti, come il trascinamento del pannello) e `KeyboardProvider` (la tastiera seguita fotogramma per fotogramma da `SchermataModulo`). Senza questi due, pannello e moduli non rispondono.

### Test dei componenti

I test stanno in `src/__tests__/componenti/` e usano React Native Testing Library. Due impostazioni di Jest in `package.json` servono ai componenti: `resolver` di Reanimated (fa girare le animazioni nei test senza il motore nativo) e `phosphor-react-native` tra i pacchetti da trasformare (è pubblicato come sorgente TypeScript). `jest.setup.js`, alla radice, carica i finti moduli di Gesture Handler e di Keyboard Controller, chiama `setUpTests()` di Reanimated (con i timer finti di Jest le animazioni arrivano in fondo, come nel test di chiusura del pannello) e dà a Worklets un segnaposto per il motore dell'interfaccia, che Gesture Handler chiede appena caricato. Gli stili animati non aggiornano le props lette da Testing Library: un elemento che parte da opacità 0 (il velo del pannello) si cerca con `includeHiddenElements: true`. Le sagome dello skeleton sono nascoste allo screen reader, quindi nei test si cercano con `includeHiddenElements: true`.

### Accessibilità sul sito

Il sito passa da react-native-web, che scrive nell'HTML solo gli attributi `aria-*` e `role`: **`accessibilityState` sul sito si perde** (la casella non direbbe se è spuntata, il menu quale voce è aperta). Per questo:

- gli stati si danno sempre con `aria-checked`, `aria-selected`, `aria-busy`, `aria-disabled`, `aria-expanded`, che React Native capisce anche su iPhone e Android. Il lint vieta `accessibilityState` (`scripts/eslint-design.js`);
- gli attributi che React Native non dichiara nei tipi ma il sito usa (`aria-current`, `aria-describedby`, `aria-invalid`, `aria-level`) passano da `ariaSito()` in `src/components/accessibilita/`, che li dà solo nel browser;
- `accessibilityHint` sul sito non arriva: un testo che descrive un controllo si collega con `aria-describedby` e `nativeID`, come fa `Campo`;
- i test del sito (`src/__tests__/componenti/accessibilita-sito.test.tsx`) fanno girare i componenti con `Platform.OS = 'web'` e controllano quegli attributi. Le prove nel browser vero (ordine del Tab, attributi nel DOM) sono nel report `handoff/tappa-1/REVISIONE-design-system.md`.

### Peso sul sito

Misurato con `npx expo export --platform web` (dicembre 2026). Il codice dei componenti è piccolo (circa 20 KB); quello che pesa sono le librerie che portano con sé:

| Parte                 | Peso (minificato) | Nota                                                                                                            |
| --------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------- |
| Reanimated e worklets | circa 710 KB      | Usato dallo skeleton e poi da apertura, carta e pannelli (decisione T1-03). Metro non scarta le parti non usate |
| `react-native-svg`    | circa 55 KB       | Disegna le icone, e poi il logo                                                                                 |
| Icone Phosphor (19)   | circa 59 KB       | Solo quelle importate, non tutto il set                                                                         |

Oggi questo peso è tutto nel pezzo del catalogo, che si scarica solo aprendolo (862 KB, 180 KB compressi); il pezzo iniziale del sito non è cambiato (1,13 MB). Quando una schermata vera userà lo skeleton, Reanimated passerà nel codice comune: è un costo previsto, da tenere d'occhio con la stessa misura.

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

1. si aggiunge alla tabella dei componenti in `DESIGN.md`, con varianti e stati (normale, premuto, disattivato, in caricamento), e alla tabella "I componenti nel codice" qui sopra;
2. nasce in `src/components/<nome>/index.tsx` e usa solo valori del tema (il lint lo controlla);
3. ha i suoi test in `src/__tests__/componenti/`, anche per quello che sente lo screen reader;
4. compare nel catalogo (`src/components/catalogo/`) in tutti i suoi stati;
5. ha il suo skeleton se mostra dati che arrivano dalla rete.

## Schermate che si adattano

Non esistono una versione per telefono e una per iPad: ogni schermata è una sola e si dispone in base alla larghezza disponibile, secondo le tre fasce in `larghezza`. Il caso guida è il calendario del gestionale:

| Fascia   | Larghezza  | Menu del cliente | Calendario del gestionale                                                    |
| -------- | ---------- | ---------------- | ---------------------------------------------------------------------------- |
| Compatta | fino a 599 | In basso         | Un barbiere alla volta, con il selettore in alto                             |
| Media    | 600 – 899  | In basso         | Colonne affiancate per barbiere, senza pannello laterale                     |
| Larga    | da 900     | Barra in alto    | Pannello a sinistra (mese e barbieri) e colonne affiancate per ogni barbiere |

Girare il telefono o affiancare due app su iPad cambia fascia e la schermata si ridispone da sola. La tabella completa è in `DESIGN.md`, sezione "Schermate che si adattano".

### Sito su computer

Il sito è la stessa app: su schermo largo il cliente ha la barra in alto, il contenuto sta in una griglia di 12 colonne larga al massimo 1200 e le pagine da leggere o compilare in una colonna di 640. Col mouse si aggiunge lo stato "sotto il mouse" (solo dove c'è un mouse) e con la tastiera l'anello del fuoco. La Home senza account è anche la pagina pubblica del salone per Google. Regole, token nuovi, cookie e informativa in `DESIGN.md`, sezione "Sito web e schermi larghi"; le decisioni sono SW-01 – SW-04 in [`../decisioni-aperte.md`](../decisioni-aperte.md). Per rivedere le schermate nel browser si usa la skill `web-design-guidelines` ([skill](../skill.md)).

## Logo e riferimenti

- [`design/logo/`](../../design/logo/): il logo in tutte le varianti fornite. Si usa sempre intero, mai ritagliato o ridisegnato, alle misure del gruppo `logo` dei token: sono le misure viste su un telefono vero.
- [`design/prototipi/movimento/`](../../design/prototipi/movimento/): il logo animato all'apertura e la carta fedeltà che segue il dito, da aprire nel browser. Chi costruisce queste due animazioni copia da qui tempi e molle, riportati anche nei token (`movimento.apertura`, `movimento.carta`).
- [`design/riferimenti/`](../../design/riferimenti/): le anteprime approvate il 10/12/2026 (terza versione). Sono il termine di confronto per chi costruisce una schermata. I dati che mostrano (nomi, prezzi, orari, foto) sono segnaposto: quelli veri arrivano dal database.

## Controlli

- I test in `src/__tests__/componenti/` provano varianti, stati e accessibilità di ogni componente.
- I test in `src/__tests__/tema/` confrontano il tema con `tokens.json` (ogni colore presente e valido, stili di testo, spazi, movimento, ombre), **ricalcolano i contrasti** della tabella dei colori di `DESIGN.md` e controllano i minimi WCAG sulle coppie usate, provano le conversioni e i font su ogni piattaforma, e che `app.config.ts` prenda i colori dai token. Cambiare un colore senza aggiornare la tabella di `DESIGN.md` fa fallire i test.
- Il lint vieta colori, font, misure del testo, spazi, raggi e durate scritti a mano fuori da `src/theme/`, e l'import diretto delle icone ([controlli automatici](controlli-automatici.md#il-lint-del-design-system)).
- Un cambio a `design/tokens.json` o a `design/logo/` fa partire la CI completa, con questi test.
- In CI il detector di `unslop-anything` cerca i segni di interfaccia generica (job Aspetto).

## Cosa manca

- La conferma di Matteo sul movimento del logo e della carta (decisione F1-17 in [`../decisioni-aperte.md`](../decisioni-aperte.md)); la tecnica con cui costruirli nell'app si sceglie nel piano (ST-01, ST-02).
