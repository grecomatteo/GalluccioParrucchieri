---
status: accepted
data: 2026-12-10
---

# Apertura animata con React Native SVG e Reanimated, misurata prima di costruirla

Il logo animato all'apertura (regia in `DESIGN.md`, sezione "Movimento", decisioni F1-17 e T1-03) si costruisce con **React Native SVG e Reanimated 4, a strati**, su iPhone, Android e sito: ogni pezzo del logo è un disegno SVG fermo dentro una `Animated.View`, e a ogni fotogramma cambiano solo trasformazione e opacità delle View, mai i tracciati. Un solo orologio sul thread dell'interfaccia, da cui ogni pezzo calcola il suo stato. Il riflesso sono tre bande inclinate che ritagliano una copia chiara del logo, ferma rispetto al logo: il chiaro compare solo dentro le sue forme. I perni delle rotazioni vengono dai riquadri dei tracciati, calcolati da `scripts/logo-svg.js`. Come funziona nel codice: [guida, apertura](../guida/apertura.md).

**Aggiornamento dell'11/12/2026.** La prima versione animava i tracciati SVG (matrice di trasformazione per tracciato e riflesso come `gradientTransform` della sfumatura). Sull'emulatore Android con GPU andava a metà dei fotogrammi della misura di base: React Native SVG ridisegna tutto il disegno a ogni cambio di un tracciato. La versione a strati va al doppio, vicina alla base (sezione "Emulatore con GPU" sotto), e sul sito resta a 60 fotogrammi al secondo.

Prima di costruire l'apertura, una prova di fluidità su un branch che non si unisce (`chore/prova-fluidita-apertura`) ha montato la versione minima con le parti più pesanti: forbici con il loro perno, 21 lettere una per una, riflesso nel riempimento, caricamento con le forbici che tagliano il tratteggio, uscita verso l'intestazione. Soglia: almeno 55 fotogrammi al secondo di media e nessuno oltre 32 ms, in build di rilascio.

## Cosa abbiamo misurato

Un misuratore dentro la prova conta i fotogrammi sul thread dell'interfaccia (`useFrameCallback`) e fa una serie da sola: un quadrato che si muove (base del dispositivo), il logo intero che si sposta senza cambiare i tracciati (costo del solo disegno), due aperture complete e due brevi.

| Dove                                                    | Apertura completa                        | Breve                    | Esito                     |
| ------------------------------------------------------- | ---------------------------------------- | ------------------------ | ------------------------- |
| Sito, Chromium, processore normale                      | 60 fps, peggiore 16,8 ms                 | 60 fps, peggiore 16,8 ms | sopra la soglia           |
| Sito, Chromium, processore rallentato 4 volte           | 60 fps, peggiore 16,8 ms                 | 60 fps, peggiore 16,8 ms | sopra la soglia (vedi \*) |
| Sito, Chromium, processore rallentato 6 volte           | 55–60 fps, fino a 18 fotogrammi da 33 ms | 56–59 fps                | al limite                 |
| Emulatore Android 14 su GitHub Actions, senza GPU       | circa 8 fps                              | circa 8 fps              | non significativo (\*\*)  |
| Telefono Android vero, build di rilascio (APK di prova) | da misurare                              | da misurare              | conferma richiesta        |

\* Con il processore rallentato 4 volte compare un solo fotogramma da 33–50 ms quando l'animazione parte mentre la pagina sta ancora finendo di caricare; partendo dopo il caricamento, zero. Da qui una regola per l'apertura vera: l'orologio parte dopo il primo fotogramma disegnato, e i lavori pesanti dell'avvio (lettura dei dati, analisi delle risposte) non si fanno nei primi fotogrammi dell'animazione.

\*\* L'emulatore di GitHub Actions disegna tutto con il processore (SwiftShader): `dumpsys gfxinfo` dà il 99% di fotogrammi in ritardo con la GPU emulata a 5 secondi per fotogramma al 50° percentile. I numeri sono nella sezione seguente. Non dice nulla di un telefono vero, quindi non è un filtro: la conferma su Android viene da un telefono.

## Esito delle misure di confronto

Sull'emulatore (due avvii della serie, build di rilascio `prova-fluidita-5`):

| Misura                                 | Fotogrammi al secondo | Peggiore     |
| -------------------------------------- | --------------------- | ------------ |
| Quadrato che si muove (base)           | 8,7 – 10,3            | 517 – 583 ms |
| Logo intero che si sposta, senza cambi | 10,5 – 10,7           | 283 – 350 ms |
| Apertura completa                      | 6,2 – 9,3             | 267 – 667 ms |
| Apertura breve                         | 8,0 – 10,6            | 133 – 317 ms |

Anche un quadrato da solo va a 9–10 fotogrammi al secondo: il limite è l'emulatore senza GPU, non il logo, e l'apertura costa quanto la base. La misura che conta resta quella su un telefono vero.

## Emulatore con GPU (11/12/2026)

Emulatore ufficiale di Android Studio (Android 14, Pixel 6) sul PC di Matteo (Ryzen 9 4900HS, RTX 2060, GPU dell'host), build di rilascio con le due costruzioni a confronto (`prova-fluidita-6`). Secondo avvio della serie, app già aperta una volta:

| Misura                                   | Fotogrammi al secondo | Peggiore | Oltre 32 ms |
| ---------------------------------------- | --------------------- | -------- | ----------- |
| Quadrato che si muove (base)             | 55,7                  | 67 ms    | 10          |
| Apertura completa, tracciati SVG animati | 23,5                  | 117 ms   | 67          |
| Apertura completa, a strati              | 47,8 – 57,1           | 50–67 ms | 9–33        |
| Apertura breve, a strati                 | 59,1 – 60,0           | 17–33 ms | 0–1         |

Al primo avvio, appena installata, tutto va più piano (base 56,5, strati 41,7 – 49,9). Anche la base sta sotto i 60: l'emulatore stesso perde fotogrammi, quindi conta il rapporto con la base. La costruzione a strati è quella dell'app; con l'apertura vera (Home che si carica sotto) il sito resta a 60 fotogrammi al secondo, nessuno oltre 32 ms, anche con il processore rallentato 4 volte.

## Avvio dell'app vera (11–12/12/2026)

Con l'app vera (Home, sessione, dati) sull'emulatore, a confronto con la stessa app senza apertura, avvii a freddo alternati nella stessa sessione:

| Versione       | Avvio medio (`am start -W`) | p95 / p99 fotogrammi | Memoria (PSS a 12 s) |
| -------------- | --------------------------- | -------------------- | -------------------- |
| Senza apertura | 985–1415 ms (due serie)     | 36–56 / 128–200 ms   | 106 MB               |
| Pezzi in SVG   | 1233 ms                     | 45 / 288 ms          | 116 MB               |
| Pezzi in PNG   | 1156 ms                     | 51 / 263 ms          | 117 MB               |

La prima misura dell'11/12 dava l'SVG 1,1 s più lento (4,0 s contro 2,9 s), ma quel giorno l'emulatore era rallentato: la stessa app senza apertura, rimisurata il 12/12, partiva in 1,0–1,4 s. **Il costo vero dell'apertura sulla partenza sta nel rumore della misura** (circa 0,1–0,25 s); restano circa 11 MB di memoria e un p99 un po' più alto. Anche tra SVG e PNG la differenza (circa 80 ms) è più piccola di quanto la versione senza apertura varia da una serie all'altra.

**Sul telefono ogni pezzo resta un'immagine PNG già pronta** (`npm run apertura`, densità 3): React Native SVG su Android analizza i tracciati e li rasterizza sul thread dell'interfaccia, mentre le immagini si decodificano fuori; il guadagno misurato è piccolo, ma la scelta non costa nulla in più. Il sito tiene i tracciati SVG, che il browser disegna in fretta e senza trenta richieste in più.

Quello che l'apertura costa davvero è l'attesa voluta: l'app è pronta molto prima della fine dell'animazione, quindi la Home compare quando l'apertura finisce: circa 2,9 s di animazione per la completa (composizione 2,36 s più l'uscita) e circa 1,1 s per la breve, cioè circa 1,8 s di attesa in più per la completa. Sull'emulatore, con fotogrammi presi ogni mezzo secondo circa, la Home arrivava intorno ai 5 s dal tocco sull'icona con la completa. Solo un telefono Android economico vero può confermare questi numeri: sull'emulatore valgono solo versioni alternate nella stessa sessione.

**Dal 12/12/2026 la breve non c'è più.** Matteo vuole le forbici in ogni apertura: alle aperture successive c'è la **media**, la stessa regia a velocità doppia con il caricamento a forbici (1,6 s, cioè 0,5 s più della breve). Insieme il logo ha smesso di uscire prima dei dati della Home: esce quando la Home ha il suo contenuto (o al primo tentativo fallito, o al massimo 1 s dopo la fine dell'animazione), così l'attesa voluta copre il caricamento invece di aggiungersi. Le tabelle sopra con la breve restano come misura storica: la media muove gli stessi strati della completa, quindi vale la misura della completa.

## Carta fedeltà

Dal 23/12/2026 (tappa 4) anche la carta fedeltà segue questa regola: due facce, luce e ombra sono disegni fermi, il dito cambia quattro valori condivisi, il giro un quinto, e si muovono solo trasformazioni e opacità di `View`. Nessun motore 3D. Come funziona è in [`docs/guida/carta.md`](../guida/carta.md).

Misura sul sito, Chromium, schermo 390 × 844, processore rallentato 4 volte, codice di produzione, carta da sola. Soglia: 55 fotogrammi al secondo di media, nessuno oltre 32 ms.

| Movimento               | Senza strati (`will-change`) | Con facce e luce su strati propri                                                  |
| ----------------------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| Mouse che passa sopra   | 59,6 fps, peggiore 33,3 ms   | 60,0 fps, peggiore 16,8 ms                                                         |
| Trascinamento e ritorno | 59,8 fps, peggiore 33,4 ms   | 60,0 fps, peggiore 16,8 ms                                                         |
| Quattro giri            | 60,0 fps, peggiore 16,8 ms   | 60,0 fps, peggiore 16,8 ms; in una serie su tre 59,7 fps, un fotogramma da 33,3 ms |

Quel fotogramma da 33 ms supera la soglia di 1 ms ed è stato accettato: nelle stesse serie ne è capitato uno anche alla pagina ferma, quindi è il rumore della macchina di prova. Con il processore rallentato 6 volte salta qualche fotogramma anche la pagina ferma: lì il limite è la macchina di prova, non la carta.

**Resta da misurare su Android**, sull'emulatore (almeno il 90% dei fotogrammi della schermata ferma) e su un telefono economico vero. Sotto soglia si tolgono prima la luce e l'ombra mobili, poi si passa a Skia sui telefoni.

## Opzioni considerate

- **Skia (`@shopify/react-native-skia`)**: disegna su una tela, quindi non dipende dal numero di elementi animati. Scartato come scelta di partenza: sul sito pesa alcuni MB (CanvasKit) e porterebbe due implementazioni; resta il **ripiego sui telefoni** se la misura su un telefono vero scende sotto la soglia.
- **Rive o Lottie**: richiedono un file d'animazione fatto con un altro strumento, i tempi uscirebbero dai token e il logo non sarebbe più il nostro SVG. Scartati.
- **Web Animations sul sito** (come il prototipo): non servono, Reanimated regge sul sito con il processore rallentato; restano il ripiego `.web.tsx` se una versione futura cambia le cose.

## Conseguenze

- Il logo nell'app è un componente generato dal file SVG (`src/components/logo/`, `npm run logo`): un test fallisce se il file SVG cambia senza rigenerare.
- Si animano solo trasformazioni e opacità di View: è la regola per ogni animazione futura con un disegno SVG (carta fedeltà compresa). Animare tracciati o sfumature SVG costa un ridisegno intero a ogni fotogramma.
- Sul telefono molti disegni SVG montati insieme pesano sull'avvio: dove servono tanti pezzi fermi, immagini già pronte.
- La conferma su un telefono Android vero, anche economico, resta aperta: se esce sotto la soglia, l'apertura passa a Skia sui telefoni e questo ADR si aggiorna.
- La build Android di prova si costruisce su GitHub Actions (workflow del branch di prova), senza account Expo: serve solo a misurare, non è firmata per gli store.
