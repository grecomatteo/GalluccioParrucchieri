# Sviluppo locale

Come avviare e provare il progetto sul proprio computer. Il computer di sviluppo di Matteo è Windows: le istruzioni valgono per Windows, macOS e Linux.

## Requisiti

- **Node.js 24** (il file `.nvmrc` lo indica; vanno bene anche 22.13 o successivi). Su Windows si installa da [nodejs.org](https://nodejs.org) o con `nvm-windows`.
- **Git**, configurato con l'identità del progetto (vedi [`../flusso-git.md`](../flusso-git.md)).
- Per Android: Android Studio con un emulatore, oppure un telefono con l'app Expo Go.
- Per iOS: da Windows non c'è il simulatore. Si usa un iPhone reale o il simulatore in cloud di Expo (skill `eas-simulator`).

## Primo avvio

```bash
git clone https://github.com/grecomatteo/GalluccioParrucchieri.git
cd GalluccioParrucchieri
npm ci          # installa le versioni esatte del lockfile e attiva gli hook git
npm run web     # apre l'app nel browser
```

`npm ci` attiva da solo gli hook git (Husky): da quel momento ogni commit viene controllato.

## Comandi di tutti i giorni

| Comando           | Quando                                                 |
| ----------------- | ------------------------------------------------------ |
| `npm run web`     | provare l'app nel browser                              |
| `npm run android` | provarla su emulatore o telefono Android (con Expo Go) |
| `npm run verify`  | prima di ogni push: formato, lint, tipi, test, build   |
| `npm test`        | solo i test                                            |
| `npm run format`  | sistemare la formattazione di tutti i file             |

Per aggiungere un pacchetto si usa sempre `npx expo install <pacchetto>`, che sceglie la versione compatibile con l'SDK Expo.

## Problemi noti

- **`Forbidden` o errori di rete con i comandi Expo** in ambienti con rete limitata (per esempio i container cloud degli agenti): i comandi provano a contattare `api.expo.dev`. Lanciali con `EXPO_OFFLINE=1`, per esempio `EXPO_OFFLINE=1 npm run verify`.
- **Il commit viene rifiutato**: l'hook ha trovato un problema di formato, lint, tipi, test o un'attribuzione vietata nel messaggio. Il messaggio in console dice quale; correggi e ripeti il commit. Gli hook non si saltano.
- **`npm audit` segnala vulnerabilità moderate**: sono negli strumenti di sviluppo di Expo e Jest, non nell'app. Vedi la voce F0-03 in [`../decisioni-aperte.md`](../decisioni-aperte.md).
