# Carta fedeltà

Come funziona la carta fedeltà nell'app del cliente e sul sito: il disegno, il movimento, dove mettere le mani. Le regole visive sono in [`DESIGN.md`](../../DESIGN.md#carta-fedeltà-il-disegno), le regole dei timbri nella [specifica della tappa 4](../spec/tappa-4-fedelta.md).

Per ora ci sono i due componenti, con dati di prova nel catalogo di sviluppo (`/catalogo`). La schermata del cliente arriva con la PR 11 del [piano](../piano/tappa-4-fedelta.md), il QR con la 12.

## I due componenti

| Componente     | File                                          | Quando si usa                                                                   |
| -------------- | --------------------------------------------- | ------------------------------------------------------------------------------- |
| `CartaFedelta` | `src/components/carta-fedelta/index.tsx`      | Carta ferma, un lato alla volta: anteprima delle impostazioni del salone        |
| `CartaViva`    | `src/components/carta-fedelta/carta-viva.tsx` | Carta che segue il dito, si gira e riceve i timbri nuovi: schermata del cliente |

`CartaViva` ha le proprietà di `CartaFedelta` più due:

- `onGira(lato)`: il cliente ha girato la carta. Il lato lo tiene chi la usa (`lato`), così la schermata sa quando chiedere il codice dello sconto e può riportare la carta sul fronte.
- `nuovi`: quanti timbri sono arrivati dall'ultima visita. Gli ultimi, al più tre, battono uno dopo l'altro; gli altri sono già lì.

Con uno sconto pronto chi la usa passa `timbri` uguale a `totale`: la carta è piena, anche se il cliente ha già timbri per la prossima.

## Dove sta il codice

| File (`src/components/carta-fedelta/`)  | Cosa fa                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| `disposizione.ts`                       | Misure per ogni larghezza, righe dei timbri, lato del QR. Funzioni pure                   |
| `movimento.ts`                          | Freno, inclinazione, lato visibile, luce, ombra, battito del timbro, molle. Funzioni pure |
| `testi.ts`                              | Le parole, al singolare e al plurale, anche per lo screen reader                          |
| `fronte.tsx`, `retro.tsx`, `timbro.tsx` | Le due facce e i timbri                                                                   |
| `riflesso.tsx`                          | La luce: una sfumatura già pronta che si sposta                                           |
| `strato.ts`                             | Dice al browser che una View si muove. Sul telefono non serve                             |
| `disegni.tsx`, `disegni.web.tsx`        | Logo e forbici: PNG sul telefono (`node scripts/carta-png.js`), SVG sul sito              |

## Come si muove

- **Tutto sul thread dell'interfaccia.** Il dito cambia quattro valori condivisi (spostamento e inclinazione), il giro un quinto. React ridisegna solo quando cambia il lato: un test conta i ridisegni durante il trascinamento e ne vuole zero.
- **Solo trasformazioni e opacità di `View`** ([ADR 0004](../adr/0004-animazioni-dell-apertura.md)): facce, luce e ombra sono disegni fermi che si spostano.
- **Sul sito facce e luce sono strati a sé** (`strato.ts`, `will-change`): il browser le sposta senza ridisegnarle. Senza, con il processore rallentato saltava qualche fotogramma.
- **Due facce con la stessa rotazione.** Il retro è girato di 180° e a metà giro l'opacità passa dall'una all'altra. `backfaceVisibility` da solo su Android non basta.
- **Scorrere resta possibile.** Il trascinamento parte dopo 8 punti in orizzontale; se il dito va prima in verticale vince lo scorrimento. Sul browser del telefono lo garantisce `touch-action: pan-y`. Appena il dito si posa la carta si inclina già verso di lui, e torna dritta se poi si scorre.
- **Che cosa è un tocco.** La carta si gira solo se il dito si alza a meno di 8 punti da dove si è posato: chi prova a scorrere su una pagina che non scorre non la gira per sbaglio. Il clic che il browser manda dopo un trascinamento (entro 80 ms) non conta. Invio, spazio e screen reader non hanno un punto e valgono sempre.
- **Facce in una View loro** (`collapsable={false}`): su iPhone i fratelli con prospettiva si ordinano in profondità e l'ombra coprirebbe metà carta.
- **Timbri nuovi.** Un solo orologio parte 400 ms dopo la comparsa. Ogni timbro calcola da lì il suo stato, e quando tocca la carta le dà un contraccolpo. Se `timbri` o `nuovi` cambiano a carta aperta il fronte si rimonta con un orologio da zero: chi la usa non deve fare niente.
- **Due trappole di Reanimated**, già costate un errore: uno stile si aggiorna solo per i valori letti dentro di lui, non per quelli letti da una funzione che chiama; una molla che parte già sull'arrivo si chiude subito anche se ha una velocità.
- **"Riduci movimento".** Gesti spenti, dissolvenza al posto del giro, timbri già posati.

## Accessibilità

Sopra le facce c'è un pulsante trasparente, l'unica cosa che lo screen reader trova: dice timbri e cosa manca sul fronte, lo sconto sul retro, e ha l'azione "Gira la carta". Invio e spazio la girano. Il disegno è nascosto allo screen reader; il QR no, ma si legge solo con il retro in vista.

## Come si prova

- Test in `src/__tests__/carta/`: misure, movimento (valori attesi presi dal prototipo), gesti, giro, riduci movimento.
- A mano: `npx expo start --web`, poi `/catalogo`, sezione "Carta fedeltà".
- Fluidità: `node scripts/fluidita-carta.js` misura mouse, trascinamento e giro su `/prova-carta`, la carta da sola, con il processore rallentato 4 volte. Vale solo con il codice di produzione (`npx expo start --web --no-dev --minify --port 8099`): in sviluppo salta fotogrammi anche la pagina ferma. In produzione `/prova-carta` rimanda alla Home, quindi per la misura si toglie a mano il rimando in `src/app/(sviluppo)/_layout.tsx`, e poi lo si rimette. Chi tocca il movimento rifà la misura; soglie e risultati sono nell'[ADR 0004](../adr/0004-animazioni-dell-apertura.md#carta-fedeltà).

## Cosa cambiare e dove

- **Limiti, molle, durata del timbro:** `design/tokens.json`, `movimento.carta`.
- **Misure, luce, QR:** `design/tokens.json`, `carta-fedelta`.
- **Logo:** `design/logo/`, poi `npm run logo` e `node scripts/carta-png.js`.
- **Quanti timbri, sconto e testo:** nel database, mai nel codice.
