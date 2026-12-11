# Apertura animata

All'avvio dell'app (e del sito) il logo si compone sul fondo `sfondo-profondo`, copre il caricamento e alla fine sale fino al logo dell'intestazione della Home, che prende il suo posto. La regia (tempi, curve, cosa succede quando) è in [`DESIGN.md`](../../DESIGN.md#logo-allapertura); la scelta della tecnica e le misure di fluidità in [ADR 0004](../adr/0004-animazioni-dell-apertura.md). Questa pagina spiega come funziona nel codice.

## Cosa vede il cliente

| Quando                                                      | Apertura                                                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Prima apertura dopo l'installazione o dopo un aggiornamento | **completa** (circa 2,9 s): forbici, nome lettera per lettera, riflesso, caricamento a forbici |
| Aperture successive della stessa versione                   | **breve** (circa 1,1 s): logo già composto che compare, riflesso, salita                       |
| "Riduci movimento" attivo nel sistema (o nel browser)       | **ferma**: logo fermo, poi dissolvenza verso la Home                                           |

Il logo esce quando la sua animazione è finita **e** la Home si può disegnare (font e sessione pronti). I dati della Home non trattengono il logo: se non sono arrivati, la Home mostra i suoi skeleton. Se font o sessione tardano, dopo 5 secondi dall'inizio la Home compare comunque.

Le forbici del caricamento avanzano col tempo della regia ma mai oltre l'avanzamento vero dell'avvio (un terzo per ogni passo: font, sessione, primi dati della Home). Se un passo tarda, si fermano lì e continuano a oscillare.

Se l'app si apre su un'altra pagina (un collegamento in ingresso, una pagina del sito diversa dalla Home), non c'è un logo d'arrivo: il logo sale un poco e svanisce, e sotto c'è la pagina chiesta.

## Dove sta il codice

| File                                         | Cosa fa                                                                                                                                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/avvio/scelta.ts`                    | Regole pure, senza React: quale apertura (`sceltaApertura`), quanto è avanzato l'avvio (`avanzamentoAvvio`), quando il logo può uscire (`puoUscire`, `attesaMassimaMs`)                                                   |
| `src/lib/avvio/memoria.ts`, `memoria.web.ts` | L'ultima versione dell'app che ha mostrato l'apertura: salvataggio chiave-valore di `expo-sqlite` sul telefono, `localStorage` sul sito. È il numero di versione, non un dato personale                                   |
| `src/lib/avvio/arrivo.ts`                    | Il logo d'arrivo si registra qui e dice dove sta (`measureInWindow`); finché l'apertura è in corso resta nascosto (`useAperturaInCorso`). Ogni misura ha un tempo massimo di 150 ms, così l'apertura non resta mai appesa |
| `src/lib/avvio/index.ts`                     | `usePassiAvvio()`: font, sessione e primi dati della Home. Chiede subito salone e barbieri con le stesse chiavi della Home, che li trova nella cache                                                                      |
| `src/components/apertura/regia.ts`           | Tempi e curve (dai token `movimento.apertura`, i dettagli dal prototipo) e il movimento di ogni pezzo del logo, scritto come worklet                                                                                      |
| `src/components/apertura/logo-animato.tsx`   | Il logo a strati e il riflesso                                                                                                                                                                                            |
| `src/components/apertura/caricamento.tsx`    | Il tratteggio con le forbici                                                                                                                                                                                              |
| `src/components/apertura/index.tsx`          | `Apertura`: sceglie, parte, aspetta, esce. È montata una volta in `src/app/_layout.tsx`, sopra la navigazione                                                                                                             |

Il logo d'arrivo è il `Logo` con `arrivoApertura`: quello dell'intestazione della Home e quello della barra in alto sullo schermo largo.

## Come è costruita (e perché è veloce)

- **Pezzi fermi, contenitori che si muovono.** Ogni pezzo del logo (una lettera, una forbice, una riga, il sottotitolo) è un piccolo disegno SVG che si disegna una volta sola. A ogni fotogramma cambiano solo trasformazione e opacità della `Animated.View` che lo contiene, che il telefono compone senza ridisegnare i tracciati. Animare i tracciati SVG costringe React Native SVG a ridisegnare tutto il logo a ogni fotogramma: sull'emulatore Android andava a metà dei fotogrammi.
- **Un solo orologio** (`t`, in millisecondi) sul thread dell'interfaccia: ogni pezzo calcola il suo stato da lì. Un secondo orologio (`u`) conta l'uscita. React non si ridisegna durante l'animazione.
- **Il riflesso** sono tre bande inclinate di 20°, di larghezza e chiarezza diverse, che insieme fanno la sfumatura. Ogni banda ritaglia (`overflow: hidden`) una copia del logo nel colore del riflesso, che scorre al contrario: la copia resta ferma rispetto al logo, quindi il chiaro compare solo dentro le sue forme.
- **Partenza dopo il primo fotogramma.** Al primo `onLayout` si aspetta un fotogramma, si toglie la schermata di sistema (`expo-splash-screen`, stesso fondo), e al fotogramma dopo parte l'orologio. Così il lavoro del primo disegno non cade dentro l'animazione.
- **Uscita.** Si misurano il logo dell'apertura e quello d'arrivo nelle coordinate della finestra; il logo si sposta e si rimpicciolisce (origine in alto a sinistra) finché i due rettangoli coincidono, mentre il fondo svanisce. A fine uscita il logo d'arrivo ricompare nello stesso render in cui l'apertura si smonta: nessun salto.
- **Sul sito** l'HTML statico contiene già il fondo dell'apertura, quindi non si vede mai la Home per un attimo; la scelta tra completa e breve arriva al montaggio, perché il server non conosce la memoria del browser. Senza JavaScript una regola dentro `<noscript>` (`src/app/+html.tsx`) toglie l'apertura e resta la pagina. Il logo d'arrivo nell'HTML statico è visibile (è coperto dal fondo) e si nasconde al primo render dopo l'idratazione.
- **Accessibilità.** L'apertura è nascosta allo screen reader e non riceve il fuoco; mentre copre la schermata ferma i tocchi, durante l'uscita li lascia passare.

## Come si prova

- Test: `src/__tests__/avvio/` (regole pure, logo d'arrivo, e il componente con i tempi finti di Jest: completa, breve, ferma, attesa della sessione, tempo massimo).
- Sul sito: `npx expo start --web`; per rivedere la completa si cancella la chiave `galluccio.avvio.versione-vista` dal `localStorage`.
- Fluidità: misura con Playwright e processore rallentato 4 volte (60 fotogrammi al secondo, nessuno oltre 32 ms, con la Home che si carica sotto) e sull'emulatore Android, vedi [ADR 0004](../adr/0004-animazioni-dell-apertura.md). Ogni PR che tocca l'apertura rifà la misura.

## Cosa cambiare e dove

- **Tempi e colori principali**: `design/tokens.json`, `movimento.apertura` (durata completa e breve, uscita, ritardo tra le lettere, riflesso, caricamento).
- **Il movimento di un pezzo**: `src/components/apertura/regia.ts`.
- **Il logo**: `design/logo/` e `npm run logo`; i pezzi dell'apertura seguono da soli i gruppi del file.
- **Il tempo massimo d'attesa**: `attesaMassimaMs` in `src/lib/avvio/scelta.ts`.
