# Accesso e account

Come entra il cliente nell'app, come si configurano Google e Apple, come si elimina l'account. Le tabelle e i permessi sono in [backend](backend.md).

## Cosa può fare il cliente

| Azione                | Come funziona                                                                                                                                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registrarsi con email | nome, cognome, email, password, data di nascita, accettazione di informativa e termini, consenso facoltativo alle promozioni. Arriva un'email con un codice a 6 cifre (vale 10 minuti); inserito il codice, è dentro.                                                                                         |
| Accedere con email    | email e password. Se non ha ancora confermato l'email, l'app manda un codice nuovo (quello della registrazione può essere scaduto) e apre la schermata del codice.                                                                                                                                            |
| Password dimenticata  | chiede un codice via email, poi lo inserisce insieme alla nuova password. Dopo l'invio l'email è bloccata ("Usa un'altra email" per cambiarla). Se il codice è giusto ma il salvataggio fallisce, si riprova solo il salvataggio: il codice vale una volta.                                                   |
| Accedere con Google   | pagina di Google nel browser di sistema, poi ritorno nell'app.                                                                                                                                                                                                                                                |
| Accedere con Apple    | su iPhone la finestra nativa di Apple; su Android e sul sito la pagina di Apple come per Google. Obbligatorio su iOS perché c'è Google.                                                                                                                                                                       |
| Uscire                | chiude la sessione sul server e sul dispositivo. Senza rete l'uscita non riesce e l'app lo dice: la sessione resta, per non lasciare attivo sul server un accesso che il cliente crede chiuso.                                                                                                                |
| Scaricare i suoi dati | dal profilo, riga "Scarica i miei dati" (sezione [Profilo](#profilo)). Il database prepara un file JSON con tutti i dati personali dell'account: email, modi di accesso, sessioni, registro degli accessi, profilo, consenso, appuntamenti. Funzione `esporta_miei_dati()`, formato in [backend](backend.md). |
| Eliminare l'account   | dal profilo, con conferma. Cancella account, profilo e registro degli accessi, annulla gli appuntamenti futuri; quelli passati restano al salone senza nome. Lo staff non si elimina dall'app.                                                                                                                |

Con Google e Apple il profilo prende nome e cognome dal provider; la data di nascita non arriva, quindi il profilo la chiede con una card (sezione [Profilo](#profilo)).

Password: almeno 8 caratteri, con lettere e numeri. La regola è nel server (`supabase/config.jsonc`) e ripetuta in app solo per dare l'errore subito.

## Dove sta il codice

| File                                                                        | Cosa fa                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/supabase.ts`                                                       | crea il client Supabase al primo uso; senza variabili d'ambiente l'app parte lo stesso                                                                                                                                                   |
| `src/lib/archivio-sessione*.ts`                                             | dove si salva la sessione: SQLite locale (expo-sqlite) su iOS e Android, localStorage sul web                                                                                                                                            |
| `src/lib/database.types.ts`                                                 | tipi TypeScript generati dal database (`npm run db:tipi`); la CI controlla che siano aggiornati                                                                                                                                          |
| `src/lib/accesso/validazione.ts`                                            | controlli dei moduli (email, password, data GG/MM/AAAA, consenso)                                                                                                                                                                        |
| `src/lib/accesso/errori.ts`                                                 | traduce gli errori del server in frasi per il cliente, senza dettagli tecnici                                                                                                                                                            |
| `src/lib/accesso/azioni.ts`                                                 | le azioni della tabella sopra; ognuna restituisce `{ ok: true }` o `{ ok: false, messaggio }`                                                                                                                                            |
| `src/lib/sessione.tsx`                                                      | `SessioneProvider` e `useSessione()`: chi è collegato, condiviso con tutte le schermate; se la sessione salvata non si legge, si parte come non collegati                                                                                |
| `src/lib/accesso/email-in-attesa.ts`                                        | l'email a cui è partito il codice, passata alla schermata del codice solo in memoria (mai nell'indirizzo della pagina, che sul web finisce in cronologia e log); se la pagina si ricarica, la schermata chiede di ripartire dall'accesso |
| `src/lib/accesso/provider.ts`                                               | quali modi di accesso mostrare: legge Google e Apple accesi da `/auth/v1/settings` (sezione "Benvenuto" sotto)                                                                                                                           |
| `src/app/accesso/index.tsx`                                                 | il **benvenuto**: logo, titolo, modi di accesso, "Dai prima un'occhiata", informativa e termini; riceve anche il ritorno di Google e Apple                                                                                               |
| `src/app/accesso/`                                                          | le altre schermate, ancora **segnaposto** (email, registrazione, codice, password dimenticata)                                                                                                                                           |
| `src/app/(cliente)/profilo/`, `src/lib/profilo/`, `src/components/profilo/` | il **profilo** (sezione [Profilo](#profilo))                                                                                                                                                                                             |
| `src/lib/ritorno.ts`                                                        | ritorno dopo l'accesso alla scheda da cui si era partiti (sezione sotto)                                                                                                                                                                 |
| `src/components/segnaposto.tsx`                                             | componenti minimi senza grafica, da sostituire con quelli del design system                                                                                                                                                              |
| `supabase/templates/`                                                       | testo delle email (codice di conferma, codice per la nuova password)                                                                                                                                                                     |
| `supabase/migrations/*_0014_*`                                              | funzione `esporta_miei_dati()` (scarico dei dati personali, GDPR)                                                                                                                                                                        |
| `supabase/migrations/*_0005_*`, `*_0012_*`, `*_0016_*`                      | funzione `elimina_account()` (la 0012 la rende sicura con prenotazioni in corso, la 0016 annota l'account nell'elenco degli eliminati, così non torna con un ripristino)                                                                 |

Il flusso con Google e Apple (fuori da iOS) usa PKCE: il provider rimanda all'app con un codice monouso (`galluccioparrucchieri://accesso?code=…`), che l'app scambia con la sessione. La schermata che riceve il ritorno è `src/app/accesso/index.tsx`: sul web la sessione si legge dall'indirizzo, poi si torna alla scheda da cui si era partiti (sezione sotto). Se il provider torna con un errore (`?error=…`, per esempio il cliente ha rifiutato), la schermata mostra un messaggio generico, mai il testo tecnico del provider. Con Apple su iOS l'app manda ad Apple l'impronta SHA-256 di un valore casuale (nonce) e a Supabase il valore in chiaro, così un token rubato non si può riusare.

## Benvenuto

È la schermata `/accesso` (schermata 2 di `design/riferimenti/cliente-accesso.jpg`): logo largo 200, il titolo "Prenota in tre tocchi." ("in tre passi" sul sito, dove si clicca), sotto "Entra o registrati con" e i pulsanti di accesso, tutti quadrati della stessa misura (`PulsanteAccesso`): Apple e Google su fondo bianco con il loro marchio ufficiale, l'email in oro. Su telefono il titolo è allineato a sinistra e i pulsanti stanno in basso; da tablet in su tutto è centrato in una colonna di 480 (`misura.finestra`). La metà con la foto del salone del riferimento del sito arriva con le foto vere (F1-10).

- **Quali pulsanti.** L'email c'è sempre. Google e Apple compaiono solo se il server li ha accesi: `useProvider()` legge le impostazioni pubbliche di Auth (`GET <indirizzo API>/auth/v1/settings` con la chiave pubblicabile, campo `external`) con TanStack Query, al massimo 4 secondi a lettura e un solo nuovo tentativo, e le tiene per 10 minuti. Solo `true` accende un provider. Se la lettura non riesce (rete assente, server lento, risposta strana) si mostra solo l'email. Accendere o spegnere un provider sul server cambia il benvenuto senza aggiornare l'app.
- **Lettura anticipata.** Il gruppo `(cliente)` chiama `usePrecaricaProvider()`: chi apre l'app senza account fa partire la lettura in sottofondo, senza fermare l'avvio, e di solito il benvenuto la trova già pronta. Mentre la lettura è in corso (o si sta ancora leggendo la sessione) al posto dei pulsanti ci sono le loro sagome, così la schermata non cambia forma.
- **iPhone e linea guida 4.8 di App Store.** Su iOS, se il server ha acceso Google ma non Apple, l'app non mostra Google (e lo scrive nei log di sviluppo): chi offre un accesso con un servizio esterno deve offrire anche "Accedi con Apple".
- **Apple**: su iPhone usa il foglio di sistema quando c'è (`accediConAppleIos`), altrove e sul sito il flusso web del provider.
- Durante un accesso con Google o Apple il pulsante toccato gira e gli altri sono fermi, così non partono due accessi. Un accesso annullato dal cliente non mostra errori; uno non riuscito mostra il messaggio di `errori.ts`.
- **"Dai prima un'occhiata"** porta alla Home senza account e dimentica la scheda protetta toccata prima.
- **Informativa e termini.** Sotto i pulsanti: "Continuando accetti i termini e confermi di aver letto l'informativa", con i collegamenti a `/informativa` e `/termini` (pagine pubbliche). L'informativa non si accetta: si legge (art. 13 GDPR); il consenso vero, per auguri e sconti, è una casella a parte nella registrazione. Con Google e Apple non c'è la casella della registrazione; con l'email la casella resta nella registrazione. Data e versione dell'accettazione si salveranno quando arrivano i testi veri (ST-09, tappa 6).

## Ritorno dopo l'accesso

Chi tocca Prenota, Carta o Profilo senza essere entrato arriva al benvenuto; dopo l'accesso o la registrazione torna alla scheda toccata. Senza una scheda da ricordare (per esempio chi apre il benvenuto da solo) arriva alla Home.

- Si ricorda una **chiave da un elenco chiuso** (`prenota`, `carta`, `profilo`), mai un percorso: un indirizzo salvato e poi riusato potrebbe diventare un reindirizzamento verso un altro sito. Qualsiasi altro valore (vuoto, sconosciuto, `/profilo`, `https://…`, `//host`) è ignorato e porta alla Home.
- Sul telefono la chiave sta in memoria; sul sito in `sessionStorage`, perché Google e Apple ricaricano la pagina. `sessionStorage` vale per la sola scheda del browser e si svuota quando la si chiude. Se il browser lo blocca, dopo Google o Apple si arriva alla Home.
- La chiave vale per un solo ritorno: si cancella appena letta, e anche quando si chiude il benvenuto senza entrare (così un accesso più tardi, partito da un'altra strada, non finisce su una scheda vecchia).
- Tutte le schermate che concludono un accesso (email, codice, nuova password, ritorno da Google e Apple) chiamano `vaiDopoAccesso()`. Torna al primo elemento della pila e lo sostituisce con la scheda: non resta nessuna schermata dell'accesso, così "indietro" non riporta al modulo, sia che si fosse partiti dal menu sia da un indirizzo diretto. Il benvenuto lo chiama una volta sola e solo quando è la schermata in vista: Supabase manda più eventi per lo stesso accesso, e se l'accesso avviene da email o codice ci pensa quella schermata.

## Configurazione

### App

Copia `.env.example` in `.env.local` (non va in git):

```bash
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321           # in locale; su un telefono usa l'IP del computer
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...                   # da npm run db:stato
```

Solo la chiave **pubblicabile**: i permessi li fa il database. La chiave segreta non entra mai nell'app.

### Server (Auth di Supabase)

In `supabase/config.jsonc`, sezione `auth`:

- conferma dell'email obbligatoria, codice di 6 cifre valido 10 minuti e al massimo uno ogni 60 secondi, password di almeno 8 caratteri con lettere e numeri;
- email in italiano (`supabase/templates/`): codice di conferma, codice per la nuova password, codice per cambiare email, codice per confermare che sei tu (chiesto dal cambio password), e due avvisi di sicurezza quando password o email cambiano;
- indirizzi di ritorno ammessi: `galluccioparrucchieri://**` (app), `exp://**` (Expo Go), `http://localhost:8081/**` (sito in sviluppo). In produzione si aggiunge il dominio del sito;
- Google e Apple spenti finché non ci sono le credenziali.

In locale le email non partono davvero: si leggono nella casella di prova su <http://127.0.0.1:54324>. In produzione serve un servizio SMTP con il dominio del salone (ST-06), e gli stessi valori vanno ripetuti nelle variabili del server: vedi [messa in produzione](produzione.md).

Su Android l'app esclude i propri dati dal backup di Google (`android.allowBackup: false` in `app.config.ts`): la sessione salvata sul telefono non finisce in un backup e non si ripristina su un altro dispositivo. L'app non ha altri dati locali da salvare.

### Accendere Google

1. Su Google Cloud Console (account del salone o di Matteo, ST-07) crea un progetto, la schermata di consenso OAuth e un **ID client OAuth di tipo "Applicazione web"**, con URI di reindirizzamento `<indirizzo API>/auth/v1/callback` (in locale `http://127.0.0.1:54321/auth/v1/callback`).
2. Metti ID e segreto in `supabase/.env` (non va in git) come `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` e `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, e imposta `"enabled": true` sotto `auth.external.google`.
3. `npm run db:ferma && npm run db:avvia`.

### Accendere Apple

1. Serve l'Apple Developer Program (ST-07). Crea l'App ID con "Sign in with Apple", un **Services ID** per il web e Android, e una chiave `.p8`.
2. `SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID`: gli id separati da virgola, **prima il Services ID**, poi il bundle iOS e, per provare in Expo Go, `host.exp.Exponent`. `SUPABASE_AUTH_EXTERNAL_APPLE_SECRET`: il segreto generato dalla chiave `.p8`, che **scade ogni 6 mesi** e va rigenerato (promemoria da mettere in calendario).
3. In `app.config.ts` serve `ios.usesAppleSignIn: true` (si aggiunge con il bundle identifier, prima della prima build iOS). Il pulsante nativo funziona solo su un iPhone vero, non nel simulatore.
4. **Email nascosta.** Il cliente può far vedere al salone un indirizzo `@privaterelay.appleid.com` al posto del suo. Apple inoltra le email a quell'indirizzo solo da mittenti registrati: in Apple Developer, Certificates, Identifiers & Profiles → Services → **Sign in with Apple for Email Communication**, si registrano il dominio del salone e l'indirizzo mittente (`SMTP_ADMIN_EMAIL`, oggi su Sweego, vedi [produzione](produzione.md#email-sweego)). Il dominio deve avere lo SPF valido. Senza questo passo il cliente non riceve il recupero password né gli avvisi.

## Profilo

La scheda Profilo (`/profilo`) chiede l'accesso: chi non è entrato passa dal benvenuto e poi ci torna. Sul telefono riempie lo schermo, su schermo largo sta in una colonna di 640 px. Sul sito ha `noindex, nofollow`, come Prenota e Carta.

Dall'alto in basso:

| Parte               | Cosa fa                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intestazione        | iniziale del nome, "Cliente dal" con l'anno di registrazione, nome e cognome (o l'email se mancano), email                                                                                                                                                                                                                                                                                        |
| Card del compleanno | solo se manca la data di nascita (succede con Google e Apple). "Aggiungi la data" apre i dati personali; "Non ora" la nasconde su questo dispositivo, per quell'account (`src/lib/profilo/memoria.ts`: archivio chiave-valore sul telefono, `localStorage` sul sito)                                                                                                                              |
| I tuoi dati         | apre `/profilo/dati`: nome, cognome, data di nascita (GG/MM/AAAA, facoltativa), telefono (facoltativo: cifre, spazi e `+` iniziale, almeno 6 cifre). L'email si vede ma non si cambia da qui. Il pulsante Salva sta sopra il menu del cliente, che resta visibile; aperta da un indirizzo, senza nulla dietro, la freccia in alto porta al profilo. "Salva" aggiorna `profili` e torna al profilo |
| Auguri e sconti     | interruttore del consenso facoltativo (`consenso_promozioni`). La data del consenso la scrive il database, mai l'app. Se il salvataggio non riesce l'interruttore torna com'era e compare l'errore                                                                                                                                                                                                |
| Il salone           | indirizzo, telefono, WhatsApp, Instagram e orari della settimana, dagli stessi dati della Home ([Home](home.md#dati))                                                                                                                                                                                                                                                                             |
| Privacy e dati      | "Scarica i miei dati" (sotto), informativa privacy e termini                                                                                                                                                                                                                                                                                                                                      |
| Esci                | chiude tutte le sessioni dell'account sul server; senza rete toglie comunque la sessione da questo dispositivo (vedi "Limiti noti")                                                                                                                                                                                                                                                               |
| Elimina l'account   | pulsante rosso; apre il pannello "Eliminare l'account?" con "Sì, elimina il mio account" e "No, lo tengo". Cosa cancella è nella tabella in cima                                                                                                                                                                                                                                                  |

Mentre i dati arrivano ogni parte mostra il suo skeleton; se una lettura non riesce compare "Non riesco a caricare, riprova." con il pulsante Riprova. Gli errori di salvataggio passano dallo stesso traduttore dell'accesso (`src/lib/accesso/errori.ts`), senza dettagli tecnici.

Codice: schermate in `src/app/(cliente)/profilo/` (`index.tsx`, `dati.tsx`, e `_layout.tsx` con la pila e l'intestazione scura dei dati), lettura e chiavi della cache in `src/lib/profilo/index.ts`, controlli del modulo in `validazione.ts`, azioni (salvare, consenso, uscire) in `azioni.ts`, card del compleanno e blocco del salone in `src/components/profilo/`. Test in `src/__tests__/profilo/`.

### Scarica i miei dati

Il diritto di accesso e di portabilità (GDPR, articoli 15 e 20) in un tocco. Il database prepara un file JSON con tutti i dati personali dell'account (`esporta_miei_dati()`, formato in [backend](backend.md)); l'app lo chiama `galluccio-miei-dati-AAAA-MM-GG.json` e lo consegna:

- **sul telefono** lo scrive nella cache dell'app, apre il menu di condivisione del sistema (salva in File, invia per email…) e lo **cancella subito dopo**, anche se la condivisione non riesce o viene annullata (`src/lib/profilo/consegna.ts`, `expo-file-system` ed `expo-sharing`);
- **sul sito** lo scarica con un Blob in memoria e un collegamento `download`, poi **revoca l'indirizzo del Blob** dopo un secondo (`consegna.web.ts`).

Mentre il file si prepara la riga dice "Preparo il file…" e altri tocchi non fanno nulla. Se il database rifiuta, la rete manca o il file non si scrive, sotto la riga compare una frase senza dettagli tecnici. Il contenuto non passa mai dai log né dai messaggi di errore (`src/lib/profilo/scarica.ts`).

## Come si prova

- Test automatici: `npm test` (logica in app, con client finto; il benvenuto e la lettura dei provider in `src/__tests__/accesso/benvenuto.test.tsx` e `provider.test.ts`: nessun provider, tutti, solo Google su iPhone, rete assente, risposta lenta, risposta strana; il profilo in `src/__tests__/profilo/`: controlli del modulo, salvataggio riuscito e fallito, consenso che torna indietro se il server rifiuta, uscita senza rete, card del compleanno, conferma dell'eliminazione; lo scarico dei dati in `scarica.test.ts`: riuscito, rifiuto del database, rete assente, risposta vuota, file non scritto, file cancellato dopo la condivisione anche se fallisce, Blob revocato sul sito, nulla nei log) e `npm run db:test` (funzione `elimina_account` e permessi); `npm run db:stress` prova l'eliminazione mentre lo stesso cliente sta prenotando da un altro dispositivo: blocca subito il profilo, così nessuna prenotazione arriva a metà e resta senza cliente.
- A mano, con `npm run db:avvia`, `.env.local` compilato e `npm run web`: tocca Profilo nel menu → benvenuto → registrazione → codice dalla casella di prova → si torna al profilo → cambia nome e telefono, accendi e spegni "Auguri e sconti", scarica i tuoi dati (sul sito arriva il file JSON), esci e rientra, poi elimina l'account. Benvenuto e profilo hanno la grafica definitiva; le altre schermate dell'accesso sono segnaposto fino alla PR successiva. Per vedere Google e Apple nel benvenuto basta accenderli sul server (sezioni sopra) e riaprire l'app dopo 10 minuti o ricaricare la pagina.

## Limiti noti

- Quando un cliente entrato con Apple elimina l'account, Apple chiede di revocare anche il suo token presso Apple. Serve una funzione server con la chiave `.p8`: si fa insieme alla configurazione di Apple (BE-04).
- Un token di accesso già emesso resta valido fino alla sua scadenza (1 ora) anche dopo l'eliminazione dell'account, ma non trova più dati: profilo e appuntamenti non sono più collegati.
- Uscendo senza rete la sessione si toglie solo da questo dispositivo: il token di rinnovo resta valido sul server fino alla sua scadenza. Per chiudere tutte le sessioni basta uscire di nuovo con la rete.
