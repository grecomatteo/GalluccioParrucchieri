# Report di prova · versione 0.2.0 · 13/12/2026

## In breve

La versione **non è ancora pronta**, ma manca poco: prenotare, spostare, disdire e proteggere i dati funzionano, anche sotto attacco e con due persone insieme. Ci sono due problemi gravi da sistemare: con "Chiunque" spariscono interi giorni dal calendario, e sul sito, a rete spenta, l'app resta in attesa senza dirlo e poi prenota, sposta o disdice da sola quando la rete torna.

Numero di prove: 74 in tutto, ✅ 52 riuscite, ⚠️ 12 riuscite con un difetto, ❌ 10 non riuscite.

I problemi più gravi:

- **P15 (Grave)**: con "Chiunque" il calendario nasconde 13 giorni liberi su 43 (il 23, 24 e 25 dicembre, per esempio).
- **P1 (Grave)**: sul sito, a rete spenta, Conferma, Sposta e Disdici girano senza fine e poi partono da sole.
- **P2 (Medio)**: "Indicazioni" non apre Via Vanvitelli 2 ma un punto approssimato.
- **P3 (Medio)**: sul sito, ricaricando la Home senza rete, spariscono nome e prossimo appuntamento.
- **P4 (Medio)**: sul telefono con lo zoom al 200% la barra del riepilogo copre tutto e Conferma non si tocca.
- **P16 (Medio)**: sull'iPhone di Matteo gli orari stanno su due colonne invece di tre.
- **P5 (Medio, riguarda chi sviluppa)**: `npm run verify` non può passare su Windows.

## Cosa è stato provato

- Commit: `82f4c01` (tag `v0.2.0`). Inizio 13/12/2026 05:09; fasi B e C finite alle 06:50 circa; prove a mano con Matteo dalle 09:46 alle 10:25.
- Computer: Windows 11 Home 10.0.26300, AMD Ryzen 9 4900HS, 32 GB; Node 24.19.0, npm 11.17.0, Docker 29.3.0, Chromium 153.0.8010.12 guidato da Playwright.
- Telefoni usati da Matteo: iPhone con schermo da 440×956 punti (1320×2868 pixel), con Expo Go e SDK 58; modello e versione di iOS non chiesti. Nessun Android.
- **Come**: quasi tutte le prove sono sul sito compilato (`npm run build`), servito in locale sulla porta 8082, contro il backend locale vero. Il giro principale è stato ripetuto anche con `npm run web`.
- I file della repo sono rimasti come li scarica Git su Windows (fine riga CRLF), senza modifiche: per questo i pezzi di `verify` sono stati lanciati uno per uno.
- Per la prova "meno di 3 ore" (oggi è domenica, salone chiuso) lo script ha aggiunto al database locale un'apertura di domenica e l'ha tolta alla fine.

## Problemi trovati

### 0.2.0-P15 · Con "Chiunque" spariscono interi giorni dal calendario · Grave

- **Dove**: passo 2, "Chiunque" e poi "Scegli tu giorno e ora". Visto sull'iPhone di Matteo, confermato sul sito e chiamando direttamente l'API.
- **Passi per riprodurlo**: 1. Prenota, Taglio, Continua; 2. con "Chiunque" tocca "Scegli tu giorno e ora"; 3. scorri i giorni; 4. tocca un barbiere preciso e confronta.
- **Atteso** (da `docs/guida/prenotazione.md`): "la striscia e gli orari di tutti i barbieri".
- **Successo invece**: dopo martedì 22 si salta a sabato 26. Il 23, 24 e 25 dicembre mancano, ma con un barbiere preciso ci sono, tutti liberi. Il 22 mostra 17 posti invece di 47. Su 60 giorni mancano 13 giorni aperti su 43 e altri 5 sono incompleti, con tutti e tre i servizi.
- **Prove**: `schermate/171-iphone-chiunque-due-colonne.png`, `172-iphone-luigi-23-dicembre.png`, `170-chiunque-390.png`, `170-barbiere-390.png`; `log/chiunque.txt`; script `13-chiunque.js`.
- **Ripetibile**: sempre (1 su 1 sull'iPhone, 4 su 4 sul sito, 6 su 6 dall'API).
- **Causa**: l'app chiede gli orari a blocchi di 14 giorni (`src/lib/prenotazione/orari.ts:12`), ma il server ne restituisce al massimo 1000 per volta (`max_rows` in `supabase/config.jsonc:21`) e taglia il resto senza errore. Con 4 barbieri un blocco ne ha circa 1870. In produzione il limite è lo stesso: `infra/compose.yml:143`. Più l'agenda è vuota, più giorni spariscono.
- **Da controllare con la correzione**: anche "Sposta" con "Chiunque" usa la stessa lettura (non provato a parte).

### 0.2.0-P16 · Su iPhone grande gli orari stanno su due colonne invece di tre · Medio

- **Dove**: passo 2, iPhone di Matteo (schermo largo 440 punti, 1320×2868 pixel), Expo Go.
- **Atteso** (da `docs/guida/prenotazione.md`): orari "tre per riga".
- **Successo invece**: due per riga, con un terzo dello schermo vuoto a destra: bisogna scorrere di più per arrivare al pomeriggio. Sul sito, con la stessa larghezza, sono tre.
- **Prove**: `schermate/171-iphone-chiunque-due-colonne.png` e `170-chiunque-440.png`.
- **Ripetibile**: sempre nei due video (Chiunque, Luigi G., Vincenzo V., Vincenzo I., e anche in "Sposta").
- **Causa probabile**: `src/components/prenotazione/passo-orario.tsx:928` divide la larghezza in tre parti esatte (125,33 punti); con gli arrotondamenti del telefono la terza non ci sta e va a capo. Da provare sulle altre misure di iPhone.

### 0.2.0-P17 · Nella registrazione "Crea account" copre per 2 secondi il campo Password · Piccolo

- **Dove**: registrazione, iPhone di Matteo, dopo aver scelto l'email suggerita dalla tastiera.
- **Successo**: passando alla Password il pulsante sale troppo, copre metà del campo per circa 2 secondi, poi scende da solo. La tastiera delle password non si vede nelle registrazioni dello schermo, quindi non si sa che cosa la alzasse.
- **Prova**: `schermate/174-iphone-password-coperta.png`. **Ripetibile**: visto 1 volta.

### 0.2.0-P18 · Con il testo dell'iPhone al massimo le parole si spezzano a metà · Piccolo

- **Dove**: iPhone di Matteo (Expo Go), Accessibilità, Testo più grande, barra al massimo. Passo 1 e card della Home.
- **Successo**: al passo 1 il nome del servizio ha poco spazio accanto al prezzo: "Tagli-o", "Barb-a", "(prov-a)". Nella Home "PROSSIMO APPUNTAMENT-O".
- **Cosa funziona**: tutto si legge e si tocca; Matteo ha prenotato fino in fondo e Conferma resta visibile.
- **Prove**: `schermate/176-iphone-testo-massimo-servizi.png`, `177-iphone-testo-massimo-conferma.png`. **Ripetibile**: su tutti e tre i servizi, in un video. Con i caratteri veri dell'app, più stretti, va ricontrollato.

### 0.2.0-P1 · A rete spenta Conferma, Sposta e Disdici girano senza fine, poi partono da sole · Grave

- **Dove**: sito, vista telefono 390×844. Sull'iPhone di Matteo (Expo Go) **non succede**: in modalità aereo il messaggio con "Riprova" esce in circa 0,2 secondi, compare "Orari non aggiornati" e, tornata la rete, Conferma prenota una volta sola (1 su 1, `schermate/175-iphone-senza-rete.png`). Sposta e Disdici senza rete sull'iPhone non sono stati provati.
- **Passi per riprodurlo**: 1. arriva al passo 2 e scegli un orario; 2. spegni la rete; 3. tocca Conferma; 4. aspetta; 5. riaccendi la rete senza toccare niente.
- **Atteso** (dalla guida, "Spegni la rete al passo 2"): "Orari non aggiornati: controlla la connessione" e, toccando Conferma, il messaggio con "Riprova".
- **Successo invece**: il pulsante resta con la rotellina, nessun messaggio (aspettato fino a 45 secondi). Quando la rete torna, la prenotazione parte da sola. Lo stesso per Sposta e Disdici. L'avviso "Orari non aggiornati" non compare (aspettato fino a 100 secondi). Chi pensa che non sia andata e prenota altrove si ritrova un appuntamento che non si aspetta; chi crede di non aver disdetto lo perde.
- **Prove**: `schermate/57-conferma-senza-rete.png`, `130-conferma-spenta-1.png`, `130-conferma-spenta-2.png`, `132-disdici-spenta.png`, `133-orari-spenta.png`, `162-sposta-spenta-2.png`, `136-torna-aspetta-1.png`; script `07`, `08`, `11`, `12`.
- **Ripetibile**: sempre. Conferma senza messaggio 3 su 3; prenota da sola al ritorno della rete 4 su 4; Disdici 3 su 3; Sposta 2 su 2; orari senza avviso 3 su 3.
- **Causa probabile**: `src/lib/dati/client.ts`, `creaClientDati()` non imposta `networkMode`. TanStack Query, se il browser dice di essere senza rete, mette in pausa richieste e invii invece di farli fallire. Il limite di 20 secondi (`src/lib/tempo-massimo.ts`) non scatta perché la richiesta non parte mai.
- **Cosa funziona**: con la rete accesa e il server irraggiungibile (`npm run db:ferma`) tutto va come da guida: messaggio in 0,2 secondi, "Riprova" prenota una volta sola. Per questo il difetto sfugge a chi prova solo in quel modo.

### 0.2.0-P2 · "Indicazioni" apre un punto approssimato, non Via Vanvitelli 2 · Medio

- **Dove**: conferma e Home, sito (stessa regola su Android).
- **Passi per riprodurlo**: 1. Home; 2. tocca Indicazioni.
- **Atteso** (dalla guida): "Si apre la mappa su Via Vanvitelli 2".
- **Successo invece**: si apre `https://www.google.com/maps/search/?api=1&query=40.785%2C14.762`, cioè solo coordinate, senza indirizzo.
- **Prove**: indirizzo registrato in `log/fase-c.txt` (P10, P10b).
- **Ripetibile**: sempre (6 su 6: 4 dalla conferma, 2 dalla Home).
- **Controllo di Matteo** (13/12): ha aperto su Google Maps sia l'indirizzo sia le coordinate. Cade sul salone l'indirizzo, non le coordinate: "il primo cade sul salone Via Vanvitelli 2".
- **Su iPhone inganna di più**: Mappe di Apple mostra il nome "Via Vanvitelli 2, Mercato San Severino" sopra un punto che sta sulla Strada Statale 88, a Fisciano, un altro comune (2 su 2 nel video, `schermate/173-iphone-mappa-fisciano.png`). Se queste coordinate restano in produzione, per i clienti il problema è grave.
- **Causa**: `src/lib/salone/contatti.ts:75` usa le coordinate prima dell'indirizzo; `supabase/seed.sql:29` dice che sono "approssimate al centro di Mercato San Severino" in attesa di quelle precise. Da controllare che in produzione non restino queste.

### 0.2.0-P3 · Sul sito, ricaricando la Home senza rete, spariscono nome e appuntamento · Medio

- **Dove**: Home sul sito, cliente con un appuntamento.
- **Passi per riprodurlo**: 1. Home con la card; 2. togli la rete; 3. ricarica.
- **Atteso** (dalla guida): nome e card restano, in alto "Dati non aggiornati: controlla la connessione."
- **Successo invece**: "CIAO" senza nome, niente card, tre riquadri "Non riesco a caricare, riprova.". Mai una pagina bianca.
- **Prove**: `schermate/94-home-ricaricata-senza-rete-1.png`.
- **Ripetibile**: sempre (2 su 2).
- **Nota**: `docs/guida/architettura.md` dice che sul sito la copia locale non c'è per scelta, e che i dati dell'account non si copiano mai. Le due pagine si contraddicono: va corretta la guida di prova oppure il comportamento.

### 0.2.0-P4 · Telefono con zoom al 200%: la barra del riepilogo copre tutto · Medio

- **Dove**: passo 2, larghezza 195 px (un telefono da 390 con lo zoom del browser al 200%).
- **Passi per riprodurlo**: 1. finestra 195×421; 2. passo 2; 3. scegli barbiere, giorno e orario.
- **Atteso** (dalla guida): "i pulsanti restano toccabili".
- **Successo invece**: il testo della barra va a capo lettera per lettera, la barra è alta 870 px su 421 e Conferma non si tocca. A 220 px è alta 382 su 475 (Conferma si tocca ma gli orari quasi non si vedono). Da 240 px in su va bene.
- **Prove**: `schermate/141-largo-195.png`, `141-largo-220.png`, `74-zoom200tel-2b.png`.
- **Ripetibile**: sempre (2 su 2).
- **Nota**: sul computer lo zoom al 200% va bene, e i 23 dispositivi di `npm run schermate` non hanno una larghezza così piccola.

### 0.2.0-P5 · `npm run verify` non può passare su Windows · Medio (sviluppo)

- **Dove**: computer Windows con le impostazioni normali di Git.
- **Passi per riprodurlo**: 1. clona; 2. `npm ci`; 3. `npm run verify`.
- **Atteso**: tutto verde, come nella CI.
- **Successo invece**: si ferma al formato (circa 398 file con fine riga CRLF). Lanciando i test a parte, 6 su 1367 falliscono: 4 in `scripts/__tests__/compose-produzione.test.js:219` (`process.getuid` su Windows non c'è), 1 nello stesso file alla riga 284 (manca il comando `python3`), 1 in `src/__tests__/componenti/logo.test.tsx:20` (fine riga). In `postino:integrazione` fallisce 1 prova su 15 (`servizio.test.ts:121`, segnale SIGTERM, che Windows non gestisce).
- **Prove**: `log/` (verify, v-formato, v-test, v-test-bis, postino-integrazione-bis).
- **Ripetibile**: formato e test 2 su 2; postino 1 su 1.
- **Causa probabile**: manca un file `.gitattributes` che imponga le fini riga LF.

### 0.2.0-P6 · Una pagina che non esiste mostra una schermata in inglese · Piccolo

- **Dove**: qualunque indirizzo inventato, per esempio `/pippo/pluto`.
- **Atteso**: un messaggio in italiano nello stile dell'app, con il ritorno alla Home.
- **Successo invece**: "Unmatched Route · Page could not be found", con "Go back" e "Sitemap"; toccando Sitemap si torna alla stessa schermata.
- **Prove**: `schermate/160-inesistente-1.png`, `161-sitemap-1.png`. In `src/app` non c'è `+not-found.tsx`.
- **Ripetibile**: sempre (3 su 3).

### 0.2.0-P7 · Freccia "indietro" piccola in I tuoi dati e Notifiche · Piccolo

- **Dove**: `dati-personali` e `profilo-notifiche`, su 17-18 dei 23 dispositivi.
- **Atteso**: area toccabile di almeno 44×44. **Successo invece**: 30×30.
- **Prove**: rapporto di `npm run schermate` (avvisi, non errori). **Ripetibile**: sempre.

### 0.2.0-P8 · Dopo uno spostamento partono due richieste che il server rifiuta · Piccolo

- **Dove**: subito dopo Sposta riuscito.
- **Successo invece**: `orari_liberi` e `primi_posti_liberi` rispondono 400 e lasciano un errore in console. Il cliente non vede niente.
- **Ripetibile**: sempre (3 su 3).
- **Causa probabile**: il passo 2 rilegge gli orari passando in `ignora` il vecchio appuntamento, ormai annullato (`src/components/prenotazione/passo-orario.tsx:204`).

### 0.2.0-P9 · Controlli di accessibilità: titoli vuoti e nomi diversi dal testo · Piccolo

- **Dove**: Notifiche, I tuoi dati, Informativa e Termini hanno un titolo principale vuoto in più; in Prenota ("Ne hai già uno") e Profilo (5 voci) il nome letto ad alta voce non contiene il testo visibile; in tutte le pagine parte del contenuto è fuori dalle aree principali.
- **Prove**: `log/fase-c.txt`, righe X01 (axe). **Ripetibile**: un solo passaggio su 12 schermate.

### 0.2.0-P10 · Indirizzo scritto male: errore nascosto in console · Piccolo

- **Passi**: apri `/appuntamenti/%E0%A4%A`. La pagina mostra giustamente l'elenco, ma in console c'è l'errore React 418. **Ripetibile**: sempre (3 su 3).

### 0.2.0-P11 · Dopo "Non lo trovo" l'indirizzo resta sporco · Piccolo

- **Passi**: apri un appuntamento inventato e tocca "I tuoi appuntamenti": l'elenco è giusto, ma l'indirizzo è `/appuntamenti?id=00000000-…`. **Ripetibile**: sempre (4 su 4).

### 0.2.0-P12 · Errori 500 ogni tanto con `npm run web` · Piccolo (sviluppo)

- **Dove**: solo server di sviluppo, aprendo una pagina direttamente dopo averlo usato un po'.
- **Successo invece**: pagina d'errore 500, ricaricando passa. Nel registro 5 volte "Requiring unknown module 1901" o "Stack overflow" in `log/web-sviluppo.log` e 4 in `log/web-sviluppo-2.log`. Nei primi minuti, con gli altri controlli accesi, la pagina si è anche chiusa due volte ("Page crashed").
- **Ripetibile**: a volte. Presente in 3 giri su 4, ma 0 su 40 in una serie di aperture di fila. A computer libero la pagina ferma è stabile per 5 minuti. Sul sito compilato mai (0 su 40).
- **Nota**: sembra un difetto degli strumenti di Expo, non dell'app.

### 0.2.0-P13 · Documentazione da allineare · Piccolo

- "Sposta → stesso orario e stesso barbiere → È lo stesso orario di adesso": l'orario attuale non compare proprio fra quelli da scegliere (4 su 4), quindi la prova della guida non si può fare.
- `npm run postino:integrazione` fallisce se prima non si è lanciato `npm run postino:verify` (manca `pg`): l'ordine non è scritto.
- `docs/guida/prova-tappa-1.md`, "Sul telefono con Expo Go": manca che su un iPhone vero Expo Go apre il progetto solo se telefono e computer sono entrati con lo stesso account Expo (gratuito). Senza, si ferma con "You need to be signed in to Expo Go and Expo CLI" (2 su 2). È una regola di Expo da settembre 2026: https://docs.expo.dev/troubleshooting/expo-go-sign-in-required.md

### 0.2.0-P14 · Suggerimenti · Idea

- Prenota, Appuntamenti, dettaglio e Carta hanno tutti lo stesso titolo della scheda del browser ("Galluccio Parrucchieri").
- `impostazioni_salone` si legge due volte all'apertura di quasi tutte le schermate.
- Un nome di 80 caratteri senza spazi rende il saluto della Home minuscolo (`schermate/100-home-nome-lungo.png`, 1 su 1).
- A rete spenta, aprire per la prima volta il Profilo dà "Qualcosa si è inceppato": forse basterebbe dire che manca la rete (1 su 1).

- Email già scritta in "Accedi": toccando "Crea un account" il campo riparte vuoto e va riscritta (video, 1 su 1).
- I caratteri dell'app non si vedono in Expo Go: caricarli anche lì in sviluppo, come fa già il sito, renderebbe più fedeli le prove sul telefono. Con i caratteri di sistema i titoli hanno la parte alta tagliata; sul sito, con quelli giusti, no.
- "Sposta" si apre sul primo giorno libero, non sul giorno dell'appuntamento: chi vuole solo cambiare ora deve ritrovare il giorno (video, 1 su 1).
- Sopra la tastiera dei numeri compare "Done" in inglese: in Expo Go può essere normale, da controllare nell'app vera.

## Controlli automatici (fase B)

| Comando                                     | Esito      | Durata | Note                                            |
| ------------------------------------------- | ---------- | ------ | ----------------------------------------------- |
| `npm run verify`                            | ❌ P5      | 9-13 s | si ferma al formato, 2 volte su 2               |
| formato, accettando le fini riga di Windows | ✅         | 13 s   | il contenuto è a posto                          |
| lint                                        | ✅         | 49 s   |                                                 |
| tipi                                        | ✅         | 25 s   |                                                 |
| test dell'app                               | ❌ P5      | 162 s  | 1361 su 1367; i 6 falliti sono legati a Windows |
| test del postino                            | ✅         | 30 s   | 57 prove                                        |
| build                                       | ✅         | 136 s  |                                                 |
| `npm run db:test`                           | ✅         | 136 s  | 794 prove, ripetuto 2 volte                     |
| `npm run db:controlli`                      | ✅         | 2 s    | solo note informative                           |
| `npm run db:stress`                         | ✅         | 301 s  | 76 controlli                                    |
| `npm run postino:integrazione`              | ⚠️ P5, P13 | 6 s    | 14 su 15; l'altra è legata a Windows            |
| `npm run schermate`                         | ⚠️ P7      | 764 s  | 801 schermate, 23 dispositivi, 0 errori         |

## Prove dell'app (fase C)

### Prenotare in tre passi

| #   | Prova                     | Esito  | Note                                                                                                                          |
| --- | ------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Tocca Prenota             | ✅     | servizi, durata, prezzo                                                                                                       |
| 2   | Continua due volte        | ✅     | un solo passo 2, con Chiunque                                                                                                 |
| 3   | Prendilo                  | ✅     | niente prenotato prima di Conferma                                                                                            |
| 4   | Scegli tu giorno e ora    | ❌ P15 | con "Chiunque" mancano giorni                                                                                                 |
| 5   | Barbiere preciso          | ✅     | solo martedì-sabato, dalle 8:30                                                                                               |
| 6   | Striscia fino a 60 giorni | ⚠️ P15 | giusta con un barbiere preciso, non con "Chiunque"; ultimo giorno 10/02: il limite (11/02 alle 6:22) cade prima dell'apertura |
| 7   | Orario fra meno di 3 ore  | ✅     | con un'apertura di domenica aggiunta per la prova                                                                             |
| 8   | Conferma due volte        | ✅     | un solo invio e un solo appuntamento                                                                                          |
| 9   | Aggiungi al calendario    | ✅     | data, ora e indirizzo giusti nel file                                                                                         |
| 10  | Indicazioni               | ❌ P2  |                                                                                                                               |
| 11  | Fine, poi indietro        | ✅     |                                                                                                                               |
| 12  | "Ne hai già uno"          | ✅     |                                                                                                                               |

### Orari presi e casi strani

| #   | Prova                                 | Esito | Note                                            |
| --- | ------------------------------------- | ----- | ----------------------------------------------- |
| 1   | Due persone, stesso orario            | ✅    | anche nello stesso istante: 1 solo appuntamento |
| 2   | Stessa prova con Chiunque             | ✅    | il secondo va a un altro barbiere               |
| 3   | Due servizi alla stessa ora           | ✅    |                                                 |
| 4   | Passo 2 aperto per più di un minuto   | ✅    | avviso dopo 57 s                                |
| 5a  | Rete spenta al passo 2                | ❌ P1 |                                                 |
| 5b  | Server spento (`db:ferma`) al passo 2 | ✅    |                                                 |
| 6   | Indirizzi sbagliati                   | ✅    | 20 varianti; a parte P6 e P10                   |
| 7   | Più di 10 modifiche                   | ✅    | la disdetta funziona sempre                     |

### I tuoi appuntamenti, spostare e disdire

| #   | Prova                                | Esito  | Note                                    |
| --- | ------------------------------------ | ------ | --------------------------------------- |
| 1   | Elenco                               | ✅     |                                         |
| 2   | Dettaglio                            | ✅     |                                         |
| 3   | Sposta                               | ⚠️ P8  | riesce; due richieste inutili rifiutate |
| 4   | Stesso orario e barbiere             | ⚠️ P13 | l'orario non è fra le scelte            |
| 5   | Disdici                              | ✅     |                                         |
| 6   | Appuntamento fra meno di 3 ore       | ✅     | rifiutato anche dal server              |
| 7   | Riprenota                            | ✅     |                                         |
| 8   | Appuntamento inventato o di un altro | ⚠️ P11 | nessun dato altrui                      |

### Home e profilo

| #   | Prova                   | Esito | Note                                  |
| --- | ----------------------- | ----- | ------------------------------------- |
| 1   | Home con appuntamento   | ✅    |                                       |
| 2   | Home senza appuntamenti | ✅    |                                       |
| 3   | Ricarica senza rete     | ❌ P3 |                                       |
| 4   | Notifiche               | ✅    | gli interruttori restano              |
| 5   | Scarica i miei dati     | ✅    | nessun token, nessun dato di altri    |
| 6   | Elimina l'account       | ✅    | appuntamento annullato, orario libero |
| 7   | Informativa e Termini   | ✅    | testi dichiarati provvisori           |

### Testo grande e schermi diversi

| #   | Prova                      | Esito | Note |
| --- | -------------------------- | ----- | ---- |
| 1   | iPhone SE e computer largo | ✅    |      |
| 2a  | Zoom 200% sul computer     | ✅    |      |
| 2b  | Zoom 200% sul telefono     | ❌ P4 |      |
| 3   | Telefono girato            | ✅    |      |

### Prove aggiunte

| #   | Prova                                                                | Esito  | Note                                                    |
| --- | -------------------------------------------------------------------- | ------ | ------------------------------------------------------- |
| 1   | Circa 65 tentativi sull'API con il token di un altro cliente         | ✅     | nessuno riuscito                                        |
| 2   | Visitatore su 8 pagine riservate                                     | ✅     | sempre all'accesso                                      |
| 3   | Pagina inesistente                                                   | ❌ P6  |                                                         |
| 4   | Fusi di New York e Tokyo                                             | ✅     | ore del salone, anche nel file del calendario           |
| 5   | Rete lenta                                                           | ✅     | sagome grigie al passo 2, un solo invio                 |
| 6   | Risposta persa dopo Conferma                                         | ✅     | riconosce la prenotazione già fatta                     |
| 7   | Nomi con `<script>`, emoji, 500 caratteri, spazi; telefoni sbagliati | ✅     |                                                         |
| 8   | Registrazione, accesso, recupero password                            | ✅     | anche codice e password sbagliati                       |
| 9   | Sessione scaduta, Esci con due schede                                | ✅     |                                                         |
| 10  | Prenotare solo con la tastiera                                       | ✅     | Esc chiude il pannello e il fuoco torna al posto giusto |
| 11  | Controllo di accessibilità (axe) su 12 schermate                     | ⚠️ P9  |                                                         |
| 12  | Messaggi nella coda delle notifiche                                  | ✅     | quelli vecchi vengono annullati                         |
| 13  | Giro principale con `npm run web`                                    | ⚠️ P12 |                                                         |

## Velocità

| Schermata o azione              | Tempo sul computer                       | Sull'iPhone (dai video di Matteo)                  |
| ------------------------------- | ---------------------------------------- | -------------------------------------------------- |
| Home                            | 0,4-0,9 s                                | nessuno scatto visibile nei video                  |
| Prenota, passo 1                | 0,4 s                                    | si apre subito                                     |
| Passo 2 (orari)                 | 0,9-1,0 s                                | meno di 1 s                                        |
| Appuntamenti, dettaglio         | 0,4 s                                    | si apre subito                                     |
| Sposta (orari)                  | 0,9 s                                    | meno di 1 s                                        |
| Profilo, Notifiche, I tuoi dati | 0,4 s (primo caricamento dei dati 0,9 s) | Profilo subito; Notifiche e I tuoi dati non aperti |
| Da Conferma alla schermata oro  | 0,9 s (1,9 s con `npm run web`)          | circa 0,2 s                                        |

Matteo non ha segnalato lentezze o scatti; alla domanda diretta non ha risposto nel dettaglio. I tempi dell'iPhone sono letti dai fotogrammi, con il server sul computer di casa: in produzione saranno diversi.

## Prove a mano (fase D)

Matteo ha fatto le prove sull'iPhone e ha mandato quattro video, guardati fotogramma per fotogramma. I video restano sul suo computer perché mostrano dati personali; qui ci sono solo ritagli senza.

| #   | Prova                          | Esito       | Note                                                                      |
| --- | ------------------------------ | ----------- | ------------------------------------------------------------------------- |
| 1   | Aprire l'app con Expo Go       | ⚠️ P13      | serve lo stesso account Expo su telefono e computer, la guida non lo dice |
| 2   | Registrazione e codice         | ⚠️ P17      | riuscita; il codice giusto fa entrare da solo                             |
| 3   | Prenota con "Chiunque"         | ❌ P15, P16 | prenota, ma mancano giorni e gli orari stanno su due colonne              |
| 4   | Chiama, WhatsApp, Instagram    | ✅          | contatti giusti                                                           |
| 5   | Indicazioni                    | ❌ P2       | punto a Fisciano                                                          |
| 6   | Sposta                         | ⚠️ P16      | riesce                                                                    |
| 7   | Tornare indietro dal dettaglio | ✅          | riporta all'elenco                                                        |
| 8   | Disdici                        | ✅          | chiede conferma prima                                                     |
| 9   | Conferma in modalità aereo     | ✅          | P1 qui non succede                                                        |
| 10  | Testo di sistema al massimo    | ⚠️ P18      | si prenota fino in fondo                                                  |

**Impressione generale, parole di Matteo**: "per ora sem,bra ok ma senza font e dati ecc e relativo". Cioè: con i caratteri del telefono e i dati di prova il giudizio vale solo in parte. Da richiedere sull'app vera.

Prima, durante le prove, ha chiesto: "perche non riusciamo a metter ri lfont corretto?" (vedi P14).

## Non provato e perché

- Arrivo vero delle notifiche, accesso con Google e Apple, server vero: fuori dalle regole di questa sessione (solo in locale).
- Telefono Android e il suo gesto indietro: Matteo ha usato solo l'iPhone.
- App installata con i suoi caratteri: serve una build di sviluppo (su iPhone anche l'account sviluppatore Apple).
- Sito aperto con Safari sull'iPhone.
- Sull'iPhone: Sposta e Disdici senza rete, Profilo con il testo grande, "Aggiungi al calendario" (in Expo Go non funziona, lo dice la guida).
- "Sposta" con "Chiunque" nei giorni nascosti da P15.

## Per la prossima sessione

- Confrontare i giorni di "Chiunque" con quelli di un barbiere preciso e con il database: P15 era sfuggito alle prove automatiche, che guardavano solo l'ultimo giorno (script `13-chiunque.js`).
- Rifare le prove a mano con i caratteri veri e con servizi e prezzi veri.
- Dire nel copione che Expo Go su iPhone chiede un account Expo.
- Provare la rete assente in tutti e due i modi: `setOffline(true)` e `db:ferma`. Danno risultati opposti.
- Scrivere nel copione di lanciare `postino:verify` prima di `postino:integrazione`.
- Non tenere acceso `npm run web` mentre girano build, test e schermate.
- Aggiungere una larghezza di circa 195 px ai dispositivi di `npm run schermate`.
- Gli script di questa sessione sono in `script/` e si possono riusare; vanno lanciati su un database appena azzerato.
