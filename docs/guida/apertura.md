# Apertura animata

All'avvio dell'app (e del sito) il logo si compone sul fondo `sfondo-profondo`, copre il caricamento e alla fine sale fino al logo dell'intestazione della Home, che prende il suo posto. La regia (tempi, curve, cosa succede quando) è in [`DESIGN.md`](../../DESIGN.md#logo-allapertura); la scelta della tecnica e le misure di fluidità in [ADR 0004](../adr/0004-animazioni-dell-apertura.md). Questa pagina spiega come funziona nel codice.

## Cosa vede il cliente

| Quando                                                      | Apertura                                                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Prima apertura dopo l'installazione o dopo un aggiornamento | **completa** (circa 2,9 s): forbici, nome lettera per lettera, riflesso, caricamento a forbici |
| Ogni altra apertura da zero (app chiusa e riaperta)         | **media** (circa 1,6 s): la stessa regia a velocità doppia, con forbici e caricamento          |
| "Riduci movimento" attivo nel sistema (o nel browser)       | **ferma**: logo fermo, poi dissolvenza verso la Home                                           |

Se l'app era solo in background e ci si torna sopra, non parte nessuna apertura: è già aperta.

Il logo esce quando la sua animazione è finita **e** la Home ha il suo contenuto: font, sessione e primi dati (salone e barbieri). Al primo tentativo fallito dei dati (senza rete) non si aspettano i nuovi tentativi, che durano fino a circa 3 secondi: la Home entra e mostra errore o skeleton mentre riprova. Così l'animazione copre il caricamento e il cliente non vede prima il logo e poi una Home vuota (richiesta di Matteo, 12/12/2026). Dalla seconda apertura salone e barbieri arrivano dalla copia sul telefono ([livello dati](architettura.md#livello-dati)), quindi di solito sono già pronti alla fine dell'animazione. I dati però si aspettano al massimo 1 secondo dopo la fine dell'animazione (`attesaDatiMs`): con la rete lenta la Home entra con gli skeleton invece di tenere il cliente sul logo. Se font o sessione tardano, dopo 5 secondi dall'inizio (`attesaMassimaMs`) la Home compare comunque: sul sito, se i font non sono ancora arrivati, con i font di sistema, sostituiti da soli appena arrivano (`src/app/_layout.tsx`).

**Rete di sicurezza.** Qualunque cosa si inceppi (un fotogramma che non arriva, un'animazione interrotta, un errore), dopo 10 secondi dal montaggio (`attesaSicurezzaMs`) la schermata di sistema e l'apertura si tolgono comunque. Sul sito la stessa regola c'è anche in CSS (`src/app/+html.tsx`): se il JavaScript non parte (rete, browser vecchio, errore) l'apertura sparisce da sola e resta la pagina statica. Se una schermata si rompe, la schermata d'errore della radice toglie anche la schermata di sistema.

Le forbici del caricamento avanzano col tempo della regia ma mai oltre l'avanzamento vero dell'avvio (un terzo per ogni passo: font, sessione, primi dati della Home). Se un passo tarda, si fermano lì e continuano a oscillare, con un orologio loro che non si ferma a fine animazione. Nella media la regia del taglio va a velocità doppia (`velocitaMedia` in `regia.ts`).

Se l'app si apre su un'altra pagina (un collegamento in ingresso, una pagina del sito diversa dalla Home), sotto c'è la pagina chiesta. Sullo schermo largo (da 900 punti) il logo d'arrivo è quello della barra in alto, presente in tutte le schede del cliente; altrimenti, se la pagina non ha un logo d'arrivo (accesso, informativa, Prenota sul telefono), il logo sale un poco e svanisce.

## Dove sta il codice

| File                                         | Cosa fa                                                                                                                                                                                                                                  |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/avvio/scelta.ts`                    | Regole pure, senza React: quale apertura (`sceltaApertura`), quanto è avanzato l'avvio (`avanzamentoAvvio`), quando il logo può uscire (`puoUscire`, `attesaMassimaMs`)                                                                  |
| `src/lib/avvio/memoria.ts`, `memoria.web.ts` | L'ultima versione dell'app che ha mostrato l'apertura: salvataggio chiave-valore di `expo-sqlite` sul telefono, `localStorage` sul sito. È il numero di versione, non un dato personale                                                  |
| `src/lib/avvio/arrivo.ts`                    | Il logo d'arrivo si registra qui e dice dove sta (`measureInWindow`); finché l'apertura è in corso resta nascosto (`useAperturaInCorso`). Ogni misura ha un tempo massimo di 150 ms: una misura che non risponde vale come nessun arrivo |
| `src/lib/avvio/index.ts`                     | `usePassiAvvio()`: font, sessione e primi dati della Home. Chiede subito salone e barbieri con le stesse chiavi della Home, che li trova nella cache                                                                                     |
| `src/components/apertura/regia.ts`           | Tempi e curve (dai token `movimento.apertura`, i dettagli dal prototipo) e il movimento di ogni pezzo del logo, scritto come worklet                                                                                                     |
| `src/components/apertura/logo-animato.tsx`   | Il logo a strati e il riflesso                                                                                                                                                                                                           |
| `src/components/apertura/caricamento.tsx`    | Il tratteggio con le forbici                                                                                                                                                                                                             |
| `src/components/apertura/index.tsx`          | `Apertura`: sceglie, parte, aspetta, esce. È montata una volta in `src/app/_layout.tsx`, sopra la navigazione                                                                                                                            |

Il logo d'arrivo è il `Logo` con `arrivoApertura`: quello dell'intestazione della Home e quello della barra in alto sullo schermo largo.

## Come è costruita (e perché è veloce)

- **Pezzi fermi, contenitori che si muovono.** Ogni pezzo del logo (una lettera, una forbice, una riga, il sottotitolo) si disegna una volta sola: sul telefono è un'immagine PNG già pronta, sul sito un piccolo disegno SVG. A ogni fotogramma cambiano solo trasformazione e opacità della `Animated.View` che lo contiene, che il telefono compone senza ridisegnare i tracciati. Animare i tracciati SVG costringe React Native SVG a ridisegnare tutto il logo a ogni fotogramma: sull'emulatore Android andava a metà dei fotogrammi.
- **Un solo orologio** (`t`, in millisecondi) sul thread dell'interfaccia: ogni pezzo calcola il suo stato da lì. Un secondo orologio (`u`) conta l'uscita. React non si ridisegna durante l'animazione.
- **Il riflesso** sono tre bande inclinate di 20°, di larghezza e chiarezza diverse, che insieme fanno la sfumatura. Ogni banda ritaglia (`overflow: hidden`) una copia del logo nel colore del riflesso, che scorre al contrario: la copia resta ferma rispetto al logo, quindi il chiaro compare solo dentro le sue forme.
- **Immagini già pronte sul telefono.** Un disegno SVG su Android si rasterizza sul thread dell'interfaccia: con trenta pezzi più tre copie del logo per il riflesso, le immagini PNG, che si decodificano fuori da quel thread, sono la scelta più sicura. Sull'emulatore il guadagno misurato è piccolo (circa 80 ms) e l'apertura nel complesso pesa sulla partenza meno del rumore della misura, più circa 11 MB di memoria (ADR 0004). Quello che si sente è l'attesa voluta: la completa dura circa 2,9 s, la media circa 1,6 s, e il logo resta solo finché la Home non ha il suo contenuto. Le genera `npm run apertura` a densità 3 dal file del logo; un test controlla che ce ne sia una per ogni tracciato.
- **Partenza.** Dopo il montaggio (sul sito dopo l'idratazione, quando si conosce la scelta), al primo fotogramma disegnato si toglie la schermata di sistema (`expo-splash-screen`, stesso fondo). L'orologio parte un fotogramma dopo che tutti i pezzi sono pronti (immagini decodificate), al più tardi dopo 800 ms (`ATTESA_PEZZI`): un pezzo che non si è ancora caricato non compare a metà animazione, e il lavoro del primo disegno non cade dentro l'animazione.
- **"Riduci movimento" e i tempi.** Reanimated, con "riduci movimento" attivo, salta le animazioni di base: l'orologio e l'uscita dell'apertura dicono `ReduceMotion.Never`, perché nella versione ferma servono la sosta e la dissolvenza, che sono permesse.
- **Uscita.** Si misurano il logo dell'apertura e quello d'arrivo nelle coordinate della finestra; il logo si sposta e si rimpicciolisce (origine in alto a sinistra) finché i due rettangoli coincidono, mentre il fondo svanisce. A fine uscita il logo d'arrivo ricompare nello stesso render in cui l'apertura si smonta: nessun salto.
- **Sul sito** l'HTML statico contiene già il fondo dell'apertura, quindi non si vede mai la Home per un attimo; la scelta tra completa e media arriva al montaggio, perché il server non conosce la memoria del browser. Senza JavaScript una regola dentro `<noscript>` (`src/app/+html.tsx`) toglie l'apertura e resta la pagina. Il logo d'arrivo nell'HTML statico è visibile (è coperto dal fondo) e si nasconde al primo render dopo l'idratazione.
- **Accessibilità.** L'apertura è nascosta allo screen reader e non riceve il fuoco; mentre copre la schermata ferma i tocchi, durante l'uscita li lascia passare.

## Come si prova

- Test: `src/__tests__/avvio/` (regole pure, logo d'arrivo, e il componente con i tempi finti di Jest: completa, media, ferma, attesa della sessione e dei dati, tempo massimo, rete di sicurezza, partenza appena le immagini sono pronte) e il controllo che ci sia un'immagine per ogni tracciato.
- Sul sito: `npx expo start --web`; per rivedere la completa si cancella la chiave `galluccio.avvio.versione-vista` dal `localStorage`.
- Fluidità: misura con Playwright e processore rallentato 4 volte (60 fotogrammi al secondo, nessuno oltre 32 ms, con la Home che si carica sotto) e sull'emulatore Android, vedi [ADR 0004](../adr/0004-animazioni-dell-apertura.md). Ogni PR che tocca l'apertura rifà la misura.

## Cosa cambiare e dove

- **Tempi e colori principali**: `design/tokens.json`, `movimento.apertura` (durata completa e media, uscita, ritardo tra le lettere, riflesso, caricamento).
- **Il movimento di un pezzo**: `src/components/apertura/regia.ts`.
- **Il logo**: `design/logo/`, poi `npm run logo` e `npm run apertura`; i pezzi dell'apertura seguono i gruppi del file.
- **Il tempo massimo d'attesa e la rete di sicurezza**: `attesaMassimaMs` e `attesaSicurezzaMs` in `src/lib/avvio/scelta.ts`.
