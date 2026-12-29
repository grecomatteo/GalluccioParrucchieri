# Sviluppo locale

Come avviare e provare il progetto sul proprio computer. Il computer di sviluppo di Matteo è Windows: le istruzioni valgono per Windows, macOS e Linux.

## Requisiti

- **Node.js 24** (il file `.nvmrc` lo indica; vanno bene anche 22.13 o successivi). Su Windows si installa da [nodejs.org](https://nodejs.org) o con `nvm-windows`.
- **Git**, configurato con l'identità del progetto (vedi [`../flusso-git.md`](../flusso-git.md)).
- **Docker Desktop**, solo per lavorare sul backend (database, login, permessi). Su Windows con WSL 2 attivo. L'app da sola si avvia anche senza.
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

Per collegare l'app al backend locale copia `.env.example` in `.env.local` e compila i valori (vedi [accesso](accesso.md)). Senza, l'app parte lo stesso ma non può fare login.

## Comandi di tutti i giorni

| Comando                     | Quando                                                                                                                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run web`               | provare l'app nel browser                                                                                                                                                                                |
| `npm run android`           | provarla su emulatore o telefono Android (con Expo Go)                                                                                                                                                   |
| `npm run verify`            | prima di ogni push: formato, lint, tipi, test, test e tipi del postino (`servizi/postino`), build                                                                                                        |
| `npm test`                  | solo i test                                                                                                                                                                                              |
| `npm run format`            | sistemare la formattazione di tutti i file                                                                                                                                                               |
| `npm run logo`              | dopo un cambio a `design/logo/`: rigenera i tracciati del logo per l'app                                                                                                                                 |
| `npm run font`              | dopo un aggiornamento di `@expo-google-fonts/barlow`: riscrive il font del testo in `assets/font/` ([perché](design-system.md#il-testo-al-centro))                                                       |
| `npm run icone`             | rigenera icona dell'app, icone di Android e favicon dal logo (serve Chromium, vedi sotto)                                                                                                                |
| `npm run apertura`          | rigenera le immagini dei pezzi del logo per l'apertura sul telefono (`assets/apertura/`) e il loro elenco; dopo `npm run logo` se cambia il disegno (stessa preparazione di Playwright)                  |
| `node scripts/carta-png.js` | rigenera le immagini della carta fedeltà (`assets/carta/`: logo nero, forbici dei timbri, riflesso); dopo `npm run logo` se cambia il disegno (stessa preparazione di Playwright)                        |
| `npm run giro`              | fa da solo le righe 1-36 della [guida del giro](prova-tappa-6.md) con un database vero e separato (serve Docker acceso); dettagli in [controlli automatici](controlli-automatici.md#il-giro-della-guida) |
| `npm run schermate`         | fotografa tutte le schermate su 25 dispositivi e controlla leggibilità e riflusso (serve Chromium, vedi sotto); dettagli in [controlli automatici](controlli-automatici.md#schermate-e-leggibilità)      |
| `npm run db:avvia`          | avviare il backend locale in Docker (prima volta: alcuni minuti per scaricare le immagini)                                                                                                               |
| `npm run db:test`           | test del database e dei permessi (backend avviato)                                                                                                                                                       |

Per `icone`, `schermate` e `giro` serve una volta il browser di Playwright: `npx playwright install chromium` (Playwright stesso arriva con `npm ci`).

Tutti i comandi del backend sono in [backend](backend.md).

Per aggiungere un pacchetto si usa sempre `npx expo install <pacchetto>`, che sceglie la versione compatibile con l'SDK Expo.

## Problemi noti

- **`Forbidden` o errori di rete con i comandi Expo** in ambienti con rete limitata (per esempio i container cloud degli agenti): i comandi provano a contattare `api.expo.dev`. Lanciali con `EXPO_OFFLINE=1`, per esempio `EXPO_OFFLINE=1 npm run verify`.
- **`npm run db:avvia` dice che Docker non risponde**: avvia Docker Desktop e aspetta che sia pronto. Se le porte 54321–54324 sono occupate, `npm run db:ferma` ferma un'istanza rimasta accesa.
- **Il commit viene rifiutato**: l'hook ha trovato un problema di formato, lint, tipi, test o un'attribuzione vietata nel messaggio. Il messaggio in console dice quale; correggi e ripeti il commit. Gli hook non si saltano.
- **Su Windows `npm run verify` si ferma al formato** su centinaia di file: è la fine riga CRLF che Git per Windows mette di suo. Il file `.gitattributes` impone LF a tutti i file di testo; in una copia clonata prima di quel file, dalla cartella del progetto: `git rm --cached -r . -q` e poi `git reset --hard` (rifà i file con LF; perde le modifiche non salvate). Su Windows si saltano da sole le prove che usano cose solo di Linux (gli script dei segreti della VPS e la chiusura del postino con `SIGTERM`): la CI, su Linux, le fa sempre.
- **`npm audit` segnala vulnerabilità moderate**: sono negli strumenti di sviluppo di Expo e Jest, non nell'app. Vedi la voce F0-03 in [`../decisioni-aperte.md`](../decisioni-aperte.md).
