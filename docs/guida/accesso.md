# Accesso e account

Come entra il cliente nell'app, come si configurano Google e Apple, come si elimina l'account. Le tabelle e i permessi sono in [backend](backend.md).

## Cosa può fare il cliente

| Azione                | Come funziona                                                                                                                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registrarsi con email | nome, cognome, email, password, data di nascita (non obbligatoria), informativa letta e termini accettati, consenso facoltativo alle promozioni. Arriva un'email con un codice a 6 cifre (vale 10 minuti); inserito il codice, è dentro.                                              |
| Accedere con email    | email e password. Se non ha ancora confermato l'email, l'app manda un codice nuovo (quello della registrazione può essere scaduto) e apre la schermata del codice.                                                                                                                    |
| Password dimenticata  | chiede un codice via email, poi lo inserisce insieme alla nuova password. Dopo l'invio l'email è bloccata ("Usa un'altra email" per cambiarla). Se il codice è giusto ma il salvataggio fallisce, si riprova solo il salvataggio: il codice vale una volta.                           |
| Accedere con Google   | pagina di Google nel browser di sistema, poi ritorno nell'app.                                                                                                                                                                                                                        |
| Accedere con Apple    | su iPhone la finestra nativa di Apple; su Android e sul sito la pagina di Apple come per Google. Obbligatorio su iOS perché c'è Google.                                                                                                                                               |
| Uscire                | chiude la sessione sul server e sul dispositivo. Senza rete l'uscita non riesce e l'app lo dice: la sessione resta, per non lasciare attivo sul server un accesso che il cliente crede chiuso.                                                                                        |
| Scaricare i suoi dati | dal profilo (schermata nella PR 14 del piano). Il database prepara un file JSON con tutti i dati personali dell'account: email, modi di accesso, sessioni, registro degli accessi, profilo, consenso, appuntamenti. Funzione `esporta_miei_dati()`, formato in [backend](backend.md). |
| Eliminare l'account   | dal profilo, con conferma. Cancella account, profilo e registro degli accessi, annulla gli appuntamenti futuri; quelli passati restano al salone senza nome. Lo staff non si elimina dall'app.                                                                                        |

Con Google e Apple il profilo prende nome e cognome dal provider; la data di nascita non arriva, quindi l'app la chiede dopo (schermata da fare con la grafica).

Password: almeno 8 caratteri, con lettere e numeri. La regola è nel server (`supabase/config.jsonc`) e ripetuta in app solo per dare l'errore subito.

## Dove sta il codice

| File                                                                       | Cosa fa                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/supabase.ts`                                                      | crea il client Supabase al primo uso; senza variabili d'ambiente l'app parte lo stesso                                                                                                                                                   |
| `src/lib/archivio-sessione*.ts`, `archivio-cifrato.ts`, `cifratore-aes.ts` | dove si salva la sessione: su iOS e Android **cifrata** (AES-GCM) nel localStorage di expo-sqlite, con la chiave nel portachiavi del sistema (sezione "Sessione sul telefono" sotto); localStorage del browser sul web                   |
| `src/lib/tempo-massimo.ts`                                                 | tempo massimo di 20 secondi per le richieste ad Auth e al database: un server che non risponde non lascia il pulsante in caricamento per minuti                                                                                          |
| `src/lib/database.types.ts`                                                | tipi TypeScript generati dal database (`npm run db:tipi`); la CI controlla che siano aggiornati                                                                                                                                          |
| `src/lib/accesso/validazione.ts`                                           | controlli dei moduli (email, password, data GG/MM/AAAA non obbligatoria, consenso); `formattaData()` mette le barre mentre si scrive                                                                                                     |
| `src/lib/accesso/errori.ts`                                                | traduce gli errori del server in frasi per il cliente, senza dettagli tecnici                                                                                                                                                            |
| `src/lib/accesso/azioni.ts`                                                | le azioni della tabella sopra; ognuna restituisce `{ ok: true }` o `{ ok: false, messaggio }`                                                                                                                                            |
| `src/lib/sessione.tsx`                                                     | `SessioneProvider` e `useSessione()`: chi è collegato, condiviso con tutte le schermate; se la sessione salvata non si legge, si parte come non collegati                                                                                |
| `src/lib/accesso/email-in-attesa.ts`                                       | l'email a cui è partito il codice, passata alla schermata del codice solo in memoria (mai nell'indirizzo della pagina, che sul web finisce in cronologia e log); se la pagina si ricarica, la schermata chiede di ripartire dall'accesso |
| `src/lib/accesso/provider.ts`                                              | quali modi di accesso mostrare: legge Google e Apple accesi da `/auth/v1/settings` (sezione "Benvenuto" sotto)                                                                                                                           |
| `src/app/accesso/index.tsx`                                                | il **benvenuto**: logo, titolo, modi di accesso, "Dai prima un'occhiata", informativa e termini; riceve anche il ritorno di Google e Apple                                                                                               |
| `src/app/accesso/`                                                         | le schermate dell'accesso: email, registrazione, codice, password dimenticata (sezione "Schermate" sotto)                                                                                                                                |
| `src/lib/accesso/attesa.ts`, `riga-nuovo-codice.tsx`                       | tempi del codice (60 secondi tra due invii, vale 10 minuti, uguali a `supabase/config.jsonc`, con un test che lo controlla) e la riga "Non è arrivato? Invia di nuovo"                                                                   |
| `src/app/(cliente)/profilo/`                                               | profilo ancora **segnaposto** (uscita ed eliminazione), fino alla PR 13 del piano                                                                                                                                                        |
| `src/lib/ritorno.ts`                                                       | ritorno dopo l'accesso alla scheda da cui si era partiti (sezione sotto)                                                                                                                                                                 |
| `src/components/segnaposto.tsx`                                            | componenti minimi senza grafica, usati ormai solo dal profilo segnaposto; si tolgono con la PR 13                                                                                                                                        |
| `supabase/templates/`                                                      | testo delle email (codice di conferma, codice per la nuova password)                                                                                                                                                                     |
| `supabase/migrations/*_0014_*`                                             | funzione `esporta_miei_dati()` (scarico dei dati personali, GDPR)                                                                                                                                                                        |
| `supabase/migrations/*_0005_*`, `*_0012_*`, `*_0016_*`                     | funzione `elimina_account()` (la 0012 la rende sicura con prenotazioni in corso, la 0016 annota l'account nell'elenco degli eliminati, così non torna con un ripristino)                                                                 |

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

## Schermate

Schermate 3 e 4 di `design/riferimenti/cliente-accesso.jpg`, tutte con `SchermataModulo` (il pulsante principale in basso sale con la tastiera e non viene mai coperto) e la `Testata` in alto (freccia "Indietro" ed etichetta). "Indietro" torna alla schermata di prima o, se la pagina è stata aperta da un indirizzo, all'accesso con email (`tornaIndietro()` in `src/lib/navigazione/indietro.ts`). Su tablet e sito il modulo è una colonna di 640 al centro. "Invio" sulla tastiera passa al campo dopo; sull'ultimo invia.

- **Accesso con email** (`/accesso/email`): "Rieccoti.", email e password, "Password dimenticata?", pulsanti "Accedi" e "Crea un account".
- **Registrazione** (`/accesso/registrazione`): "Piacere.", nome e cognome affiancati, email, password con l'aiuto "Almeno 8 caratteri, con lettere e numeri.", data di nascita, la casella per informativa e termini con i collegamenti alle due pagine sotto, la casella per auguri e sconti (non spuntata, F1-12). La data di nascita non ha la scritta "facoltativo" ma si può lasciare vuota: arriva al database come `null`. Si scrive con le sole cifre (le barre le mette `formattaData()`); se è scritta deve esistere, non essere dopo oggi (giorno di calendario del telefono, non di UTC) e non prima del 1900. Gli errori stanno sotto ogni campo e spariscono appena lo si corregge; "Crea account" resta attivo e al tocco porta il fuoco al primo campo sbagliato.
- **Codice** (`/accesso/codice`): "Controlla la mail.", l'email a cui è partito e la durata (10 minuti), sei caselle (`CampoCodice`: incolla e suggerimento del codice dalla tastiera). A sei cifre conferma da solo; un codice sbagliato mostra il messaggio sotto le caselle. "Non è arrivato?" con il conto alla rovescia: "Invia di nuovo" si accende dopo 60 secondi, come il limite del server, e il conto riparte solo se il nuovo invio è riuscito. Il conto segue l'orologio, quindi un'app rimasta in sfondo ritrova il tempo passato. Se la pagina è stata ricaricata e l'email non c'è più, chiede di ripartire dall'accesso.
- **Password dimenticata** (`/accesso/password`): prima l'email ("Mandami il codice"), poi codice e nuova password nella stessa schermata, con "Invia di nuovo" come sopra e "Usa un'altra email". Il messaggio dice "Se … è registrata, è arrivato un codice": l'app non rivela se un'email ha un account.

I testi d'errore restano quelli di `errori.ts`.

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

### Sessione sul telefono

La sessione (token di accesso e di rinnovo) resta sul telefono tra un'apertura e l'altra. Su iPhone il file di expo-sqlite sta nella cartella Documents, che entra nei backup di iCloud e del computer: in chiaro, un backup ripristinato su un altro telefono riporterebbe la sessione, e chi avesse il backup potrebbe leggere il token di rinnovo. Per questo il valore è **cifrato** (AES-GCM di `expo-crypto`, con il nome del valore come dato autenticato) e la chiave sta nel portachiavi del sistema con `expo-secure-store`, accessibile dopo il primo sblocco e **solo su questo dispositivo** (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`): non passa nei backup.

- Dopo un ripristino su un altro telefono (o con il portachiavi azzerato) il valore non si decifra più: si cancella e il cliente rientra con le sue credenziali.
- Un valore in chiaro, alterato o spostato sotto un altro nome si scarta allo stesso modo.
- Se il portachiavi per un momento non risponde, l'app parte come non collegata ma non cancella niente: al tentativo dopo la sessione torna.
- La chiave si crea una sola volta anche se Supabase scrive due valori insieme (sessione e verificatore PKCE).
- È la strada che indica Supabase per Expo (chiave in SecureStore, valore cifrato fuori), con la cifratura di `expo-crypto` al posto di una libreria in più.

Su Android in più l'app esclude i propri dati dal backup di Google (`android.allowBackup: false` in `app.config.ts`). Sul sito la sessione resta nel localStorage del browser, come fa Supabase di base.

Le richieste ad Auth (`/auth/v1/`) e al database (`/rest/v1/`) hanno un tempo massimo di 20 secondi (`src/lib/tempo-massimo.ts`, passato a Supabase come `global.fetch`): dopo, il cliente legge "Connessione assente o lenta". Gli invii di foto e il tempo reale non hanno il limite, per non interrompere un caricamento lento ma in corso.

### Accendere Google

1. Su Google Cloud Console (account del salone o di Matteo, ST-07) crea un progetto, la schermata di consenso OAuth e un **ID client OAuth di tipo "Applicazione web"**, con URI di reindirizzamento `<indirizzo API>/auth/v1/callback` (in locale `http://127.0.0.1:54321/auth/v1/callback`).
2. Metti ID e segreto in `supabase/.env` (non va in git) come `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` e `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, e imposta `"enabled": true` sotto `auth.external.google`.
3. `npm run db:ferma && npm run db:avvia`.

### Accendere Apple

1. Serve l'Apple Developer Program (ST-07). Crea l'App ID con "Sign in with Apple", un **Services ID** per il web e Android, e una chiave `.p8`.
2. `SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID`: gli id separati da virgola, **prima il Services ID**, poi il bundle iOS e, per provare in Expo Go, `host.exp.Exponent`. `SUPABASE_AUTH_EXTERNAL_APPLE_SECRET`: il segreto generato dalla chiave `.p8`, che **scade ogni 6 mesi** e va rigenerato (promemoria da mettere in calendario).
3. In `app.config.ts` serve `ios.usesAppleSignIn: true` (si aggiunge con il bundle identifier, prima della prima build iOS). Il pulsante nativo funziona solo su un iPhone vero, non nel simulatore.
4. **Email nascosta.** Il cliente può far vedere al salone un indirizzo `@privaterelay.appleid.com` al posto del suo. Apple inoltra le email a quell'indirizzo solo da mittenti registrati: in Apple Developer, Certificates, Identifiers & Profiles → Services → **Sign in with Apple for Email Communication**, si registrano il dominio del salone e l'indirizzo mittente (`SMTP_ADMIN_EMAIL`, oggi su Sweego, vedi [produzione](produzione.md#email-sweego)). Il dominio deve avere lo SPF valido. Senza questo passo il cliente non riceve il recupero password né gli avvisi.

## Come si prova

- Test automatici: `npm test` (logica in app, con client finto; le schermate in `schermate.test.tsx`, i tempi del codice in `attesa.test.ts`; il benvenuto e la lettura dei provider in `src/__tests__/accesso/benvenuto.test.tsx` e `provider.test.ts`: nessun provider, tutti, solo Google su iPhone, rete assente, risposta lenta, risposta strana; la sessione cifrata e il tempo massimo in `src/__tests__/sessione/`: ripristino su un altro telefono, valore in chiaro o spostato, portachiavi bloccato, scritture in parallelo, cifratura vera con l'implementazione web di `expo-crypto`) e `npm run db:test` (funzione `elimina_account` e permessi); `npm run db:stress` prova l'eliminazione mentre lo stesso cliente sta prenotando da un altro dispositivo: blocca subito il profilo, così nessuna prenotazione arriva a metà e resta senza cliente.
- A mano, con `npm run db:avvia`, `.env.local` compilato e `npm run web`: tocca Profilo nel menu → benvenuto → registrazione → codice dalla casella di prova → si torna al profilo → elimina account. Le schermate dell'accesso hanno la grafica definitiva; il profilo è segnaposto fino alla PR 13. Per vedere Google e Apple nel benvenuto basta accenderli sul server (sezioni sopra) e riaprire l'app dopo 10 minuti o ricaricare la pagina.

## Limiti noti

- Quando un cliente entrato con Apple elimina l'account, Apple chiede di revocare anche il suo token presso Apple. Serve una funzione server con la chiave `.p8`: si fa insieme alla configurazione di Apple (BE-04).
- Un token di accesso già emesso resta valido fino alla sua scadenza (1 ora) anche dopo l'eliminazione dell'account, ma non trova più dati: profilo e appuntamenti non sono più collegati.
