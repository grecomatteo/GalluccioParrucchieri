# Versioni e aggiornamenti dell'app

Come una versione nuova arriva sui telefoni, come si corregge un errore in fretta e come si obbliga ad aggiornare. Per il sito non serve niente di tutto questo: chi lo apre ha sempre l'ultima versione.

## Le due versioni

| Versione       | Da dove viene                                                    | A cosa serve                                                      | Nel codice            |
| -------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------- |
| **nativa**     | la build scaricata dallo store                                   | si confronta con la versione minima; decide l'apertura completa   | `versioneNativa()`    |
| **del codice** | `version` in `app.config.ts`, o quella dell'aggiornamento rapido | va nelle segnalazioni: dice se un aggiornamento ha rotto qualcosa | `versioneDelCodice()` |

Stanno in `src/lib/versione/`. Appena installata un'app le ha uguali; dopo un aggiornamento rapido quella del codice è più avanti.

## Aggiornamento rapido

`expo-updates` porta ai telefoni codice e testi nuovi senza passare dallo store. Mai funzioni che cambiano lo scopo dell'app: Apple (regola 2.5.2 e accordo degli sviluppatori) e Google non lo ammettono.

- **L'avvio non aspetta.** L'app parte sempre con il codice che ha, controlla e scarica in sottofondo, e usa quello nuovo **all'apertura dopo** (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`). Un'app lasciata aperta in sfondo per giorni lo riceve solo quando si chiude e si riapre: una correzione arriva a tutti in giorni, non in minuti.
- **A chi arriva.** Solo alle build con la stessa parte nativa. La riconosce un'**impronta** (`runtimeVersion: fingerprint`): una libreria nativa in più, un permesso o un'icona diversa la cambiano, e allora serve una build nuova per gli store. Non ne fanno parte il numero di versione, `eas.json`, i comandi di `package.json` e `.gitignore`: se no, dopo il primo cambio, le correzioni non raggiungerebbero nessuno. Le prime due le esclude lo strumento, le altre `fingerprint.config.js`; `scripts/__tests__/impronta.test.js` lo controlla su iPhone e Android.
- **Spento** in sviluppo, sul sito e in ogni build senza `EAS_PROJECT_ID`: l'app usa il codice con cui è nata. **Oggi è spento ovunque**, perché il progetto EAS non c'è ancora.
- **Se un aggiornamento non parte** l'app torna da sola a quello di prima.
- **Quota.** Il piano gratuito di Expo arriva a 1.000 persone al mese che scaricano almeno un aggiornamento e a 100 GB. Un telefono conta solo nei mesi in cui ne scarica uno. Prima di un aggiornamento si guarda quante installazioni ci sono: oltre, si passa a un piano a pagamento (lo decide Matteo) o si passa dagli store.

**Prima di accenderlo, l'account Expo si protegge.** Chi ci entra può mandare codice a tutti i telefoni: vale quanto l'accesso al server.

- Verifica in due passaggi per ogni persona, e pochissime persone.
- Per pubblicare da un automatismo, un gettone di un utente robot con i soli permessi che servono, tra i segreti e mai nella repo; si cambia se una persona esce.

**Come si pubblica** (quando ci sarà il progetto EAS; il canale lo mette il profilo di build, PR 8):

1. si alza `version` in `app.config.ts` (la terza cifra) e si aggiorna `CHANGELOG.md`;
2. con `EAS_PROJECT_ID` impostato come nelle build (senza, gli aggiornamenti sono spenti e l'impronta è un'altra), `npx expo-updates fingerprint:generate --platform ios` e `--platform android`: se l'impronta non è quella delle build pubblicate, serve una build;
3. `npx --yes eas-cli@28.2.0 update --channel prova --message "…"`, si prova su un telefono, aprendo l'app due volte;
4. la stessa cosa con `--channel production`;
5. per un giorno si guardano le segnalazioni con la versione nuova. Se va male: `eas-cli update:republish` con quello di prima, oppure `update:rollback`.

## Versione minima

Sotto il minimo deciso dal server l'app mostra solo **"Aggiorna l'app."**, con il pulsante dello store e quello per chiamare il salone (`src/components/aggiorna-app/`). Come si alza e quando: [produzione](produzione.md#alzare-la-versione-minima-dellapp); le regole nel database: [backend](backend.md#versione-minima-dellapp-migrazione-0100).

- Arriva insieme ai contatti del salone (`leggiSalone`), senza una richiesta in più.
- **Nel dubbio si entra.** Per bloccare serve una risposta del server arrivata in questa apertura. Senza rete, con la sola copia sul telefono, con una versione scritta male o un indirizzo che non è dei due store, l'app si apre come sempre.
- Tornando sull'app dal blocco il minimo si rilegge: se è stato abbassato si rientra da soli.
- Chi è bloccato può ancora prenotare ed eliminare l'account dal sito.

## "Segnala il problema"

Quando l'errore non è della rete, accanto a "Riprova" c'è "Segnala il problema": annota l'errore nel [registro](backend.md#registro-degli-errori-dellapp-privateerrori_app-migrazione-0101). C'è in ogni parte di pagina che non si carica (`ErroreSezione`) e nella schermata di riserva quando una pagina si rompe (`ErroreApp`).

- **Parte solo al tocco, mai da sola** (T6-03).
- Viaggiano quattro parole da elenchi chiusi: codice, schermata, versione del codice e sistema (`ios 26`). Mai il testo dell'errore, che può contenere dati. La richiesta non porta la sessione: è uguale per chi è entrato e per chi no.
- Lo stesso errore sulla stessa schermata non si rimanda per dieci minuti: l'app ringrazia e basta.
- Che errore è lo decide `codiceDi()` in `src/lib/segnalazioni/`, dall'errore più recente della pagina; la schermata è la rotta senza gruppi né valori, annotata mentre si disegna (`SeguiSchermata`), così vale anche per una schermata che si rompe all'apertura. Una rotta che il database non conosce ancora diventa `altra`: si aggiunge al tipo `schermata_app` nella prima migrazione utile.
- I blocchi veri, quelli che chiudono l'app, li raccontano i rapporti di Apple e Google.

## Prove

- `src/__tests__/versione/` e `src/__tests__/segnalazioni/`: versioni uguali, sotto e sopra il minimo, scritte male, senza rete, copia vecchia; nessun testo libero nella richiesta; niente parte senza un tocco.
- La schermata "Aggiorna l'app" si vede da sola in `/prova-aggiorna`, solo in sviluppo: sul sito non compare mai.
- **Da provare con una build vera** (PR 10): un aggiornamento che arriva alla seconda apertura, uno rotto che torna indietro, l'impronta uguale tra build e computer, il tempo di avvio prima e dopo.
