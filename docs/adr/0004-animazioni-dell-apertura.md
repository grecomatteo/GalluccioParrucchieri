---
status: accepted
data: 2026-12-10
---

# Apertura animata con React Native SVG e Reanimated, misurata prima di costruirla

Il logo animato all'apertura (regia in `DESIGN.md`, sezione "Movimento", decisioni F1-17 e T1-03) si costruisce con il **logo vettoriale di `react-native-svg` animato da Reanimated 4**, su iPhone, Android e sito, con un solo orologio sul thread dell'interfaccia da cui ogni parte del logo calcola il suo stato. Il riflesso è una sfumatura nel riempimento del logo (`gradientTransform` animato), quindi non può uscire dalle forme. I perni delle rotazioni li calcola `scripts/logo-svg.js` dai riquadri dei tracciati, perché React Native SVG non ha `transform-box`.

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

## Opzioni considerate

- **Skia (`@shopify/react-native-skia`)**: disegna su una tela, quindi non dipende dal numero di elementi animati. Scartato come scelta di partenza: sul sito pesa alcuni MB (CanvasKit) e porterebbe due implementazioni; resta il **ripiego sui telefoni** se la misura su un telefono vero scende sotto la soglia.
- **Rive o Lottie**: richiedono un file d'animazione fatto con un altro strumento, i tempi uscirebbero dai token e il logo non sarebbe più il nostro SVG. Scartati.
- **Web Animations sul sito** (come il prototipo): non servono, Reanimated regge sul sito con il processore rallentato; restano il ripiego `.web.tsx` se una versione futura cambia le cose.

## Conseguenze

- Il logo nell'app è un componente generato dal file SVG (`src/components/logo/`, `npm run logo`): un test fallisce se il file SVG cambia senza rigenerare.
- Su Android React Native SVG vuole la trasformazione come `matrix` di sei numeri, sul sito come `transform`: l'apertura passa la stessa matrice nei due modi, scelti per piattaforma.
- La conferma su un telefono Android vero è aperta finché qualcuno non apre l'APK di prova e manda lo screenshot dei numeri. Se esce sotto la soglia, la PR dell'apertura passa a Skia sui telefoni e questo ADR si aggiorna.
- La build Android di prova si costruisce su GitHub Actions (workflow del branch di prova), senza account Expo: serve solo a misurare, non è firmata per gli store.
