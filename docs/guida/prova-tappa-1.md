# Provare la versione 0.1.0 (tappa 1)

Come provare l'app della tappa 1 passo per passo: dove aprirla oggi, cosa toccare e cosa deve succedere. È scritta per Matteo, ma va bene per chiunque.

Il server di produzione non è ancora acceso (VPS, dominio `.it` ed email del salone sono rimandati, vedi [in fondo](#cosa-serve-per-provarla-sul-telefono-con-il-server-vero)). Per questo oggi l'app si prova **con il backend sul computer**: tutto funziona come sarà online, ma le email arrivano in una casella di prova locale invece che nella posta vera.

## 1. Preparare il computer (una volta sola)

Serve un computer Windows, macOS o Linux con:

- **Node.js 24** da [nodejs.org](https://nodejs.org);
- **Docker Desktop** avviato (su Windows con WSL 2);
- **Git**.

Poi, da un terminale:

```bash
git clone https://github.com/grecomatteo/GalluccioParrucchieri.git
cd GalluccioParrucchieri
git checkout v0.1.0      # la versione da provare
npm ci                   # installa tutto (qualche minuto)
npm run db:avvia         # avvia database, login e casella email di prova (la prima volta 5-10 minuti)
npm run db:stato         # mostra l'indirizzo dell'API e la "Publishable key"
```

Copia `.env.example` in un file nuovo chiamato `.env.local` e scrivi la chiave pubblicabile mostrata da `npm run db:stato` dopo `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=`. L'indirizzo `http://127.0.0.1:54321` va già bene per il computer.

Il database sul computer parte con dati di prova dichiarati come tali ("Barbiere Uno", "Via di Prova 1"): servono solo a vedere le schermate piene. I dati veri del salone (Via Vanvitelli 2 a Mercato San Severino, martedì-sabato 8:30-20:30, i quattro barbieri) sono annotati in [decisioni aperte](../decisioni-aperte.md) (T1-21) e si caricano sul server vero dal gestionale.

## 2. Dove aprirla

| Dove                                  | Come                                                                                                                                                                                              | Quando usarlo                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Sito sul computer** (consigliato)   | `npm run web`, poi apri <http://localhost:8081>. Per vederla come su un telefono: tasto F12 nel browser, icona del telefono, scegli un modello (prova anche "iPhone SE", lo schermo più stretto). | Sempre: è la prova completa di oggi                                         |
| **Telefono Android con Expo Go**      | Vedi sotto                                                                                                                                                                                        | Per sentire l'app in mano, con il computer acceso e sulla stessa rete Wi-Fi |
| **iPhone con Expo Go**                | Come Android, con Expo Go dall'App Store                                                                                                                                                          | Come sopra                                                                  |
| **App installata (APK o TestFlight)** | Non ancora: vedi in fondo                                                                                                                                                                         | Dalla prova con il server vero                                              |

### Sul telefono con Expo Go

Expo Go è un'app gratuita (Play Store e App Store) che apre il progetto che gira sul computer, senza installare niente di nostro. Va bene per una prova veloce, con un limite: **Google e Apple** non funzionerebbero comunque (oggi sono spenti). I **font** sono quelli veri (Saira e Barlow): nell'app vera sono incorporati, in Expo Go si scaricano dal computer all'apertura (`src/theme/caricamento-font.ts`, solo in sviluppo).

1. Computer e telefono sulla **stessa rete Wi-Fi**.
2. Trova l'indirizzo IP del computer (Windows: `ipconfig`, riga "Indirizzo IPv4", per esempio `192.168.1.20`).
3. In `.env.local` cambia `127.0.0.1` con quell'indirizzo: `EXPO_PUBLIC_SUPABASE_URL=http://192.168.1.20:54321`. Il telefono non conosce `127.0.0.1` del computer.
4. Avvia con `npx expo start` e inquadra il codice QR: su Android dall'app Expo Go, su iPhone con la fotocamera.
   Su un **iPhone vero** Expo Go apre il progetto solo se telefono e computer sono entrati con lo **stesso account Expo** (gratuito): accedi in Expo Go e sul computer con `npx expo login`. Senza, si ferma con "You need to be signed in to Expo Go and Expo CLI" ([regola di Expo](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/), da settembre 2026).
5. Se Windows chiede di consentire l'accesso alla rete a Node.js o Docker, consenti per le reti private.

Finita la prova, rimetti `127.0.0.1` in `.env.local` per il sito.

## Com'è fatta

Le schermate principali su un telefono di 390 punti, con i dati veri del salone (giro di `npm run schermate`, che le rifà tutte a sei grandezze).

| Benvenuto                                    | Registrazione                                        | Codice                                 |
| -------------------------------------------- | ---------------------------------------------------- | -------------------------------------- |
| ![Benvenuto](immagini/tappa-1/benvenuto.png) | ![Registrazione](immagini/tappa-1/registrazione.png) | ![Codice](immagini/tappa-1/codice.png) |

| Home del visitatore                                          | Home del cliente                                       | Profilo                                  |
| ------------------------------------------------------------ | ------------------------------------------------------ | ---------------------------------------- |
| ![Home del visitatore](immagini/tappa-1/home-visitatore.png) | ![Home del cliente](immagini/tappa-1/home-cliente.png) | ![Profilo](immagini/tappa-1/profilo.png) |

## 3. Le prove

Per ogni prova: cosa fare e cosa deve succedere. Se succede altro, segnalalo (vedi [sezione 5](#5-come-segnalare-un-problema)).

Le email (codici di conferma e di recupero) arrivano nella casella di prova: <http://127.0.0.1:54324>. Qualsiasi indirizzo va bene, anche inventato, ma scrivilo uguale ogni volta.

### Visitatore

| Fai                                             | Deve succedere                                                                                                                   |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Apri l'app                                      | Home del salone: sagome grigie per un attimo, poi barbieri, "Dove siamo" con orario della settimana e oggi evidenziato, contatti |
| Tocca Chiama, WhatsApp, Instagram, Indicazioni  | Si apre l'app giusta (telefono, WhatsApp, Instagram, mappe)                                                                      |
| Tocca Prenota o Carta nel menu                  | Ti chiede di entrare; dopo l'accesso torni lì                                                                                    |
| Apri Informativa e Termini dal fondo della Home | Testi leggibili; l'informativa dice che l'account si crea da 14 anni                                                             |

### Registrazione e codice

| Fai                                                               | Deve succedere                                                                                             |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Entra → Continua con l'email → scrivi un'email nuova → Registrati | Modulo con nome, cognome, data di nascita facoltativa, password, consenso facoltativo a offerte e sorprese |
| Prova data `31/02/2000`, poi una data futura, poi `01/01/1850`    | Messaggi chiari: data inesistente, data nel futuro, controlla l'anno                                       |
| Password corta                                                    | Messaggio sulla lunghezza minima                                                                           |
| Compila tutto e tocca Crea account due volte di fila              | Una sola email nella casella di prova, schermata del codice                                                |
| Scrivi un codice sbagliato                                        | "Il codice è scaduto o non è corretto"                                                                     |
| Scrivi il codice giusto                                           | Sei dentro: torni dove volevi andare (Home o Prenota)                                                      |

### Accesso e password dimenticata

| Fai                                                             | Deve succedere                                                                    |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Esci dal profilo, poi entra con password sbagliata              | "Email o password non corrette"                                                   |
| Entra con l'email scritta in MAIUSCOLO                          | Entra lo stesso                                                                   |
| Password dimenticata con un'email che non esiste                | Stesso messaggio di un'email vera (non si scopre chi è registrato)                |
| Password dimenticata con la tua email → codice → nuova password | Con la stessa password di prima: "deve essere diversa"; con una nuova: sei dentro |

### Profilo

| Fai                                                                     | Deve succedere                                                                                                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Apri Profilo                                                            | Il tuo nome, i tuoi dati, il salone con orari e contatti                                                                                    |
| I tuoi dati → cambia telefono e data → Salva                            | "Salvato", torni al profilo, i dati nuovi restano dopo aver ricaricato                                                                      |
| Accendi e spegni "Offerte e sorprese" (da tappa 2: Profilo → Notifiche) | L'interruttore cambia e resta così dopo aver ricaricato                                                                                     |
| Scarica i miei dati                                                     | Sul sito parte il download di un file `.json`; sul telefono si apre la condivisione (prova Gmail o Drive: l'allegato non deve essere vuoto) |
| Elimina l'account → conferma                                            | Torni alla Home con "Account eliminato"; rientrando con quelle credenziali: "Email o password non corrette"                                 |

### Casi strani

| Fai                                                                          | Deve succedere                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Spegni il Wi-Fi (o `npm run db:ferma`) e ricarica la Home                    | Ogni parte dice che non riesce a caricare, con "Riprova"; mai una pagina bianca |
| Con la rete spenta prova Salva o Scarica i miei dati                         | "Connessione assente o lenta…", niente dati persi                               |
| Ingrandisci il testo del telefono al massimo (o lo zoom del browser al 200%) | Tutto leggibile, niente esce dallo schermo, i titoli lunghi si riducono         |
| Apri <http://localhost:8081/profilo/dati> direttamente e premi indietro      | Torni al profilo (dopo l'accesso, se non eri dentro)                            |

## 4. Cosa non c'è ancora (non è un errore)

- **Prenotare**: la schermata Prenota è un segnaposto, la prenotazione arriva con la 0.2.0.
- **Carta fedeltà**: segnaposto, arriva con la 0.4.0.
- **Google e Apple**: i pulsanti compaiono quando il salone avrà gli account sviluppatore e il server li accende.
- **Apertura animata con le forbici**: rimandata, aspetta la prova su un telefono Android vero.
- **Dati veri del salone nel database**: sul computer restano quelli di prova; sul server vero si inseriscono quando sarà acceso. Servizi, durate e prezzi mancano ancora: servono per la 0.2.0.

## 5. Come segnalare un problema

Scrivi nel progetto: cosa hai fatto, cosa ti aspettavi, cosa è successo, su cosa (sito, Android, iPhone, quale browser) e, se puoi, uno screenshot. Non serve sapere perché è successo.

## Cosa serve per provarla sul telefono con il server vero

Per installare l'app sul telefono come un'app normale, senza il computer acceso:

| Serve                                | Perché                                                                                                | Chi                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Server acceso (VPS in UE, VPS-01)    | L'app installata deve parlare con un backend raggiungibile da internet                                | Matteo sceglie, poi l'installazione si fa da qui ([produzione](produzione.md)) |
| Dominio `.it` (VPS-04)               | Indirizzo del server e del sito di prova, mittente delle email, identificativi dell'app per gli store | Matteo                                                                         |
| Email del salone con Sweego (VPS-02) | I codici di registrazione arrivano nella posta vera                                                   | Matteo crea l'account, la configurazione si fa da qui                          |
| Account Expo (gratuito)              | Le build dell'app si fanno nel cloud di Expo (EAS), senza Mac né Android Studio                       | Matteo                                                                         |

Con questi pronti:

- **Android**: si prepara una build `preview` con EAS, che dà un link per scaricare l'APK. Si installa sul telefono (consentendo le app da fonti sconosciute) e si aggiorna con un nuovo link. Non serve l'account Google Play.
- **iPhone senza Mac**: la build si fa sempre nel cloud di EAS, ma Apple permette di installarla solo con **TestFlight**, che richiede l'**Apple Developer Program** (99 dollari l'anno, a nome del salone o di Matteo, ST-07). Senza l'account Apple, su iPhone resta Expo Go con il computer acceso (sezione 2).
- **Sito di prova**: lo stesso codice esportato come sito, pubblicato sul dominio.

La preparazione di build e sito di prova è la PR 17 del [piano della tappa 1](../piano/tappa-1-fondamenta.md), rimandata finché questi punti non sono pronti (decisione [T1-02](../decisioni-aperte.md#t1-02--come-matteo-prova-la-tappa)).
