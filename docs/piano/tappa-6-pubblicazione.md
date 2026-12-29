# Piano della tappa 6: pubblicazione

Come si costruisce la [specifica della tappa 6](../spec/tappa-6-pubblicazione.md), versione **1.0.0**. Quattro fasi nell'ordine deciso da Matteo il 28/12/2026: l'app come la vuole lui, le regole, l'accensione, la pubblicazione. Le regole di lavoro sono quelle di [`../flusso-git.md`](../flusso-git.md) e di [`../../AGENTS.md`](../../AGENTS.md).

Stato: scritto il 28/12/2026 con effort alto (regola 18). Rivisto lo stesso giorno in un thread separato (regola 10, report `handoff/tappa-6/REVISIONE-piano.md` nella cartella del progetto), con le correzioni già qui e nella specifica. Migrazioni riservate dal coordinatore: blocco **0100–0119**; la 0089 resta ai video.

## Cosa resta delle tappe 1-5

Controllato su `main` (`9de5622`), decisioni aperte e handoff. Tutto ha un posto qui sotto o è fuori di proposito.

| Resta                                                       | Codice                        | Dove finisce                   |
| ----------------------------------------------------------- | ----------------------------- | ------------------------------ |
| Correzioni dopo la 0.5.1                                    | PR 274                        | si unisce prima di tutto       |
| Build e sito di prova, mai fatti                            | PR 17 della tappa 1           | PR 7 e 8                       |
| Prove su telefono vero: notifiche, calendari, foto, Android | T1-03, HB-02, prova tappa 5   | passo 14                       |
| Accesso con Google e Apple, revoca Apple                    | BE-04                         | PR 3 e 10                      |
| Informativa e termini, piè di pagina                        | ST-09, SW-04                  | PR 6                           |
| Informativa dello staff, foglio foto, testo in salone       | T3-08, T5-08, T3-06           | passo D                        |
| Avvisi scelti dagli appuntamenti: solo da 18 anni           | T5-15                         | PR 6-bis                       |
| Sconto della carta, prezzi in vetrina                       | T4-09, T5-09                  | domande ai consulenti, passo D |
| Registro degli errori                                       | T1-16                         | PR 1 e 2                       |
| Dati veri, onomastici e testi degli avvisi                  | F1-10, F1-06, F1-08, F1-14    | passo 15                       |
| Server, backup, dominio                                     | ST-05, VPS-01, VPS-03, VPS-04 | passi 11 e 12                  |
| Mappa in Home                                               | T1-01                         | non si fa: resta "Indicazioni" |
| Video dei lavori                                            | T5-07, migrazione 0089        | 1.1.0                          |
| Annulla iscrizione dalla posta, wallet                      | T5-17, ST-04                  | dopo l'apertura                |

## Mappa delle aree

Due PR vanno in parallelo solo se non toccano la stessa area.

| Area            | Cartelle e file                                                                    | PR             |
| --------------- | ---------------------------------------------------------------------------------- | -------------- |
| Aspetto e testi | tutte le schermate                                                                 | A              |
| Database        | `supabase/`, `scripts/stress-*.js`, `src/lib/database.types.ts`                    | 1, 3, 4, 6     |
| Avvio dell'app  | `src/app/_layout.tsx`, `src/lib/versione/`, `src/lib/errori/`, `app.config.ts`     | 2, 8           |
| Accesso         | `src/lib/accesso/`, `src/lib/supabase.ts`, `src/app/accesso/`, `infra/compose.yml` | 3, 5, 6, 9, 10 |
| Postino         | `servizi/postino/`                                                                 | 3              |
| Testi di legge  | `src/app/{informativa,termini,elimina-account}.tsx`, piè di pagina                 | 6              |
| Sito            | `infra/sito/`, `.github/workflows/`                                                | 7              |
| Build           | `eas.json`, `app.config.ts`                                                        | 8              |
| Immagini store  | `scripts/immagini-store.js`, `design/store/`                                       | I              |

File condivisi, in quest'ordine: `src/lib/database.types.ts` e i test dei permessi 1 → 3 → 4 → 6-bis → correzioni privacy → 6 (generati, mai fusi a mano); `app.config.ts` 2 → 8 → 10; `infra/compose.yml` 3 → 4 → 7 → 10; `scripts/schermate.js` A → I → 2 → 5 → 6 → 9; `src/lib/accesso/azioni.ts` 3 → 5 → 6 → 9 → 10.

## Ordine

```
PR 274
  │
FASE 1   test nostri → revisione e proposte → Matteo sceglie → correzioni (A)
  │        → giro di Matteo → correzioni (A) → Matteo riguarda → 0.6.0
  │
  │      in parallelo, senza toccare schermate: PR 1 → 3 → 4 · PR 7 · passo D
  │
  ├──────▶ immagini per gli store (I)
FASE 2   PR 2 · PR 5 → PR 6-bis → correzioni privacy → PR 6 → PR 9 → controllo App Store, Google Play, GDPR (C1) → correzioni
  │
FASE 3   dominio, server vero e di prova → sito ed email → account → PR 8 → PR 10
  │        → secondo controllo sulle build (C2) → prove su telefoni veri → correzioni
  │
FASE 4   dati veri → ultimo sguardo di Matteo → revisione finale → invio
           → prova con lo staff → passaggio → apertura → 1.0.0
```

- Le PR in parallelo alla fase 1 passano in coda **dopo** le correzioni di Matteo, se arrivano insieme.
- Le PR 2, 5, 6 e 9 aggiungono schermate: partono dopo il suo giro, così non guarda cose a metà. Le rivede nell'ultimo sguardo.
- Dalla 0.6.0 le schermate esistenti cambiano solo per un problema trovato.

**Con tempi che non dipendono da noi**

| Attesa                                               | Quanto                                        | Quando conviene chiederlo                                                                            |
| ---------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Tipo di azienda, partita IVA e sede legale, da Luigi | una telefonata                                | subito: decide il resto                                                                              |
| Numero D-U-N-S, gratuito                             | fino a 30 giorni                              | dopo la risposta sulla sede legale, che diventa pubblica. Non apre nessun account e non costa niente |
| Risposte dei consulenti                              | settimane                                     | appena pronte le bozze (passo D), durante la fase 1                                                  |
| Listino, foto, pausa pranzo                          | dipende da Luigi                              | durante la fase 1: le foto servono alle immagini per gli store                                       |
| Verifica dell'identità di Apple e Google             | da un giorno a qualche settimana              | inizio della fase 3                                                                                  |
| 12 persone in prova per 14 giorni su Android         | almeno 14 giorni                              | solo se l'account di Google è personale; con quello per organizzazioni no                            |
| Revisione degli store                                | di solito pochi giorni, di più al primo invio | fase 4                                                                                               |

## Fase 1: l'app come la vuole Matteo

### A0 · Test completi nostri

`main` con la PR 274 dentro: `npm run verify`, prove del database e del carico, tutte le schermate sui 25 dispositivi, percorsi interi della guida [`prova-tappa-5.md`](../guida/prova-tappa-5.md) e delle precedenti. I problemi si correggono prima di far guardare l'app a Matteo.

### A1 · Revisione di aspetto e testi, solo proposte

Thread già avviato il 28/12. Skill: `unslop-anything`, `impeccable`, `mobile-design-review`, `no-ai-slop` e `humanizer` come elenco di controllo per l'italiano. Consegna un elenco numerato: schermata, prima, dopo, motivo, gravità. Non apre PR.

Deve coprire **tutte** le rotte di `src/app/` (89 file, meno i layout), gli stati vuoti, gli errori, le email e i testi delle notifiche. L'elenco delle schermate è la lista di `scripts/schermate.js`: se una rotta non c'è, prima si aggiunge.

### A2 · Correzioni scelte

PR `fix(...)` per area: cliente, gestionale, testi condivisi. Una proposta che tocca il design system va prima e da sola, perché cambia tutte le altre. Test: schermate fotografate prima e dopo su tutti i dispositivi, contrasto, testo al massimo.

### A3 · Il giro di Matteo

Matteo riceve l'app sul telefono come nelle prove precedenti e un elenco di schermate da spuntare, in ordine di percorso: primo avvio, registrazione, Home, prenotazione, appuntamenti, carta, lavori, vetrina, avvisi, profilo; poi il gestionale. Gli appunti si raccolgono in `handoff/tappa-6/appunti-matteo.md` con stato: corretto, spiegato, da decidere.

### A4 · Correzioni, riprova, secondo sguardo

Come A2. Poi si riprova quello che è cambiato e Matteo riceve **solo** le schermate cambiate. Si ripete finché dice che va bene. Chiusura della **0.6.0** come da [regola delle versioni](README.md#versioni).

## Immagini per gli store

### I · `feat(store): genera le immagini delle schede`

- **Area:** immagini store. **Dipende da:** A4; dalle foto di Luigi per la serie definitiva.
- **Decisione di Matteo:** quale delle due impostazioni grafiche; poi l'approvazione della serie.
- **Contenuto:** `npm run store:immagini` parte dal meccanismo di `scripts/schermate.js`, con dati finti dedicati e le misure della [tabella della specifica](../spec/tappa-6-pubblicazione.md#immagini-per-gli-store). Frasi e testi alternativi in un solo file. Immagine in evidenza e icona di Google dal logo vettoriale. I file finiti vanno nella cartella del progetto, `consegne/store/`, divisi per store e misura e con un nome che dice l'ordine: si caricano così come sono. Nella repo restano solo comando, testi e impostazione.
- **Attenzione:** il sito non è uguale all'app (benvenuto, barra alta, menu, vetro, carta). Le schermate del sito servono per scegliere l'impostazione; il comando accetta una cartella di schermate, e la serie finale parte da quelle dell'app su simulatore ed emulatore, prese al passo 14.
- **Test:** misure, numero, formato, peso, trasparenza, testi alternativi entro 140 caratteri, frasi entro lo spazio a ogni misura.
- **Documentazione:** `guida/privacy-e-store.md`, sezione nuova sulle schede.

## Fase 2: in regola

### 1 · `feat(backend): versione minima e registro degli errori` (migrazioni 0100 e 0101)

- **Area:** database. **Dipende da:** niente.
- **Contenuto:** 0100, versione minima e indirizzo dello store per iPhone e Android, letti nella stessa risposta dei dati pubblici del salone; li cambia solo chi gestisce il server. 0101, `registra_errore` con codice e schermata da elenchi chiusi, versione e sistema con formato controllato, tetto al minuto globale e per codice di errore (mai per telefono: vorrebbe dire riconoscerlo), pulizia a 30 giorni con quella notturna, conteggio per l'allarme di `controlli.sh`.
- **Test:** pgTAP su permessi, valori assurdi, versioni come `1.10.0` e `1.9.0` (confronto per numeri, non per testo); stress con molte sessioni che scrivono errori mentre altre prenotano: le prenotazioni non rallentano.
- **Documentazione:** `backend.md`, `produzione.md`, `privacy-e-store.md`, T1-16.

### 2 · `feat(app): chiede di aggiornare e riceve le correzioni`

- **Area:** avvio dell'app. **Dipende da:** 1, A4.
- **Da decidere prima:** se gli errori partono da soli o solo quando la persona tocca "Segnala il problema" (T6-03, art. 122 del Codice privacy).
- **Contenuto:** `expo-updates` con versione nativa a impronta (`fingerprint`) e nessuna attesa all'avvio; schermata "Aggiorna l'app"; "Segnala il problema", che manda l'errore solo al tocco (T6-03), con un freno nell'app per lo stesso errore ripetuto. Avviso sulla quota di Expo (1.000 installazioni al mese nel piano gratuito). Da spento (sviluppo, sito) tutto resta com'è.
- **Test:** sotto, uguale e sopra il minimo; senza rete; risposta rotta; prova che nessun testo libero entra nel registro. Misura del tempo di avvio prima e dopo: nessun peggioramento.
- **Da tenere d'occhio:** una versione minima sbagliata chiude fuori tutti. Il server rifiuta un minimo più alto dell'ultima versione dichiarata pubblicata.
- **Documentazione:** guida nuova `guida/rilascio.md`, `architettura.md`, `CONTEXT.md`.

### 3 · `feat(accesso): revoca l'accesso Apple quando si elimina l'account` (migrazione 0102)

- **Area:** database, postino, accesso. **Dipende da:** 1. Si costruisce con un Apple finto; quello vero nel passo 14.
- **Contenuto, due strade.**
  - _iPhone_: `authorizationCode` dalla finestra di Apple, con il bundle come `client_id`. L'app lo consegna con una funzione del database, il postino lo scambia.
  - _Android e sito_: il codice di Apple lo consuma Auth, l'app riceve solo quello di Supabase. Si legge `provider_refresh_token` subito al ritorno, con il Services ID come `client_id`. In `accediConProvider` è nella risposta di `exchangeCodeForSession`; sul sito la sessione nasce da sola (`detectSessionInUrl`), quindi si prende dal primo evento di accesso. **Che Auth lo restituisca con Apple si può provare solo con l'account vero** (PR 10): se no, questa strada si toglie e restano le istruzioni a mano della TN3194.
- Il codice dura cinque minuti: lo scambio ha un suo passaggio **prima** del lotto delle notifiche, svegliato dalla stessa segnalazione, così una coda lunga non lo fa scadere.
- Il postino firma da sé, a ogni chiamata, un segreto breve con la chiave `.p8`. L'allarme a 30 giorni riguarda solo il segreto di Auth, che dura sei mesi.
- Chiavi cifrate in `private`; `elimina_account` mette la revoca in coda nella stessa transazione, senza dati del cliente. Senza chiave risponde all'app di mostrare le istruzioni.
- **Perché il postino e non una Edge Function:** le funzioni di Supabase oggi sono spente; accenderle vorrebbe dire un servizio in più da tenere aggiornato e un indirizzo pubblico in più.
- **Test:** codice scaduto, usato due volte, di un altro cliente; mille notifiche in coda mentre arriva un codice; accesso dal browser con e senza chiave; Apple lento, che rifiuta, spento per un giorno; eliminazione durante lo scambio; nessun ruolo legge le chiavi; riuso della stessa email dopo l'eliminazione.
- **Documentazione:** `accesso.md`, `backend.md`, `produzione.md`, `privacy-e-store.md`, BE-04.

### 4 · `feat(backend): il gestionale vuole il secondo fattore` (migrazione 0103)

- **Area:** database. **Dipende da:** 3.
- **Contenuto:** TOTP acceso in `config.jsonc` e nel compose; interruttore per renderlo obbligatorio. Il controllo entra in `private.e_proprietario`, `private.e_staff` e `private.barbiere_corrente`, da cui passano policy, Storage e Realtime, **e nelle strade che non le usano** (trovate dalla revisione):
  - `private.solo_con_ruolo`: calendari collegati;
  - `registra_dispositivo`, per chi ha un ruolo; e gli avvisi allo staff partono solo verso telefoni registrati così;
  - `esporta_miei_dati` ed `elimina_account`, per chi ha un ruolo.
- Quando si accende l'interruttore i telefoni già registrati dallo staff si tolgono.
- **Azzeramento** del secondo fattore di un barbiere: nella stessa transazione si cancellano fattore, sessioni e telefoni, e la password va rifatta. Traccia di chi e quando. Comando sul server per il proprietario.
- **Test:** ogni tabella e funzione del gestionale con sessione a un solo fattore: rifiuto. Un test elenca le funzioni che leggono `ruoli_utente` o `account_barbieri` e fallisce se ne nasce una non classificata. Cliente: nessun cambiamento. Sessioni già aperte quando si accende l'interruttore. Rinnovo della sessione dopo l'azzeramento: rifiutato. Tempo reale, foto. Misura delle letture dell'agenda prima e dopo.
- **Da tenere d'occhio:** con la sola password un account dello staff vale quanto un cliente qualunque, meno le quattro strade qui sopra: vede solo i propri dati di cliente e può attivare il secondo fattore. Il gettone già emesso vale comunque fino alla scadenza, un'ora: le funzioni del gestionale controllano anche che la sessione esista ancora.
- **Documentazione:** `accesso.md`, `backend.md`, `gestionale.md`, `produzione.md`, punto 4 dei controlli.

**Dopo la 4: revisione critica del database e degli accessi (R1).** Thread separato, `claude-opus-5-6`, effort alto: chiavi Apple, secondo fattore, registro degli errori. Skill `insecure-defaults` e `differential-review`. Report `handoff/tappa-6/REVISIONE-accessi.md`.

### 5 · `feat(accesso): attiva e chiede il codice dello staff`

- **Area:** accesso, gestionale. **Dipende da:** 4, A4.
- **Contenuto:** attivazione con QR e codice da copiare (chi usa il telefono non può inquadrare sé stesso), richiesta all'accesso, secondo dispositivo, "Ho perso il telefono", azzeramento per un barbiere con la password da rifare, e in "Chi può entrare" chi ha il secondo fattore e da quando.
- **Test:** codice sbagliato, vecchio, orologio del telefono sbagliato, uscita a metà attivazione, lettore di schermo, tutti i dispositivi.
- **Anteprima a Matteo** prima del merge (regola 5).

### 6 · `feat(legale): informativa, termini ed eliminazione definitivi` (migrazione 0108)

- **Area:** testi di legge, database, accesso. **Dipende da:** 5, A4; dai dati di Luigi per la pubblicazione, non per scriverla.
- **Contenuto:** pagine definitive con data e versione, `/elimina-account`, piè di pagina con i dati di legge, sezione sui cookie. Migrazione 0108: i dati del titolare che mancano, e versione e data dei termini accettati per ogni account, anche con Google e Apple (oggi non si salva niente: rimandato qui da [`accesso.md`](../guida/accesso.md)). L'informativa si segna come mostrata, e nomina **Cloudflare** tra chi riceve i dati: quella provvisoria non lo fa. Avviso quando cambiano; voce nello scarico dei dati. `/elimina-account` dice nome dell'app, passi dal sito, cosa si cancella e cosa resta, senza rimandare all'app. Un controllo di rilascio fallisce se un dato obbligatorio manca.
- **L'informativa è pronta quando dice** (punto A5 della revisione privacy, GDPR artt. 12, 13 e 21): chi è il titolare, con i contatti; la base giuridica di ogni scopo e quali sono gli interessi legittimi; le garanzie per i trasferimenti fuori UE; quali dati sono obbligatori e che cosa succede senza; a che cosa serve il telefono; che la revoca di un consenso non tocca ciò che è già stato fatto; in quanto tempo si risponde. Il diritto di opporsi sta in un paragrafo suo, ben visibile.
- **I termini sono pronti quando dicono** (punto A12; D.Lgs. 70/2003 art. 7, Codice del consumo art. 33): nome, sede, email, partita IVA e numero REA del salone; la data; che cosa succede se cambiano; legge applicabile e foro del consumatore. Timbri e sconto della carta cambiano solo per un motivo scritto nei termini, con preavviso, e i timbri già presi restano.
- **Test:** ogni dato di `privacy-e-store.md` compare nell'informativa; pagine leggibili senza accesso, senza rete dopo la prima volta, con testo al massimo e da lettore di schermo.
- **Documentazione:** `privacy-e-store.md`, `accesso.md`, ST-09, SW-04.

### 6-bis · Maggiore età per gli avvisi scelti dagli appuntamenti (migrazione 0104)

- **Thread:** "Rafforzare accessi e versioni dell'app". PR a sé, non dentro la 6. **Condizione per aprire** (T5-15).
- **Area:** consensi, motore degli avvisi, database. **Dipende da:** 4 (migrazione 0103). **Entra prima delle correzioni della revisione privacy** (0105 e 0106) e della 6 (0108; la 0107 è della revisione di tutta l'app).
- **Contenuto:** oggi chi non ha scritto la data di nascita e accende il secondo consenso riceve questi avvisi. Il consenso chiederà una data da 18 anni in su o la dichiarazione "Ho almeno 18 anni"; senza nessuna delle due il database esclude la persona, sia nella scelta sia all'invio. Cambiano testo e versione del consenso, informativa, gestionale e scarico dei dati; chi ha già dato il consenso senza data lo conferma di nuovo.
- **Test:** data mancante, con e senza dichiarazione; data che contraddice la dichiarazione; compleanno dei 18 anni nel giorno esatto; consenso dato con il testo vecchio.
- **Documentazione:** T5-15, `privacy-e-store.md`, `backend.md`; documenti 5 e 8 del salone (passo D).

### Passo D · Documenti del salone e domande ai consulenti

Bozze dei documenti elencati nella [specifica](../spec/tappa-6-pubblicazione.md#documenti-del-salone) in `consegne/documenti/`, fuori dalla repo perché avranno nomi e firme veri. Comprendono valutazione d'impatto, autorizzazione ai barbieri e nomina dell'amministratore di sistema: **sono una condizione per aprire**. Una pagina con quattro domande, tre per il commercialista e una per il consulente del lavoro, pronta da inoltrare. Il salone non ha un consulente per la privacy: a quelle domande rispondiamo noi, sulle fonti ufficiali ([risposte](../guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)).

Stato: bozze e pagina pronte dal 28/12/2026 (T6-10). La **revisione critica separata, in due giri**, chiesta da Matteo, non aspetta C1: i due giri sono finiti nella notte tra il 28 e il 29/12/2026 e i documenti sono corretti (`handoff/tappa-6/REVISIONE-privacy.md`). Le sue correzioni all'app usano le migrazioni 0105 e 0106; i suoi punti A1, A5 e A12 completano la PR 6-bis e la PR 6. Restano i dati di Luigi e le risposte. Dopo le PR 1-6 i documenti si riallineano a ciò che l'app fa in quel momento, C1 lo ricontrolla, e solo allora Luigi firma come titolare.

### 7 · `feat(infra): prepara il sito`

- **Area:** sito. **Dipende da:** niente; si prova in locale. La messa online è il passo 13.
- **Contenuto:** configurazione di Cloudflare per file statici: un piccolo Worker riceve **solo** le richieste che non trovano un file (`not_found_handling: "none"`): se il percorso è di una rotta `[…]` serve quel file con 200, altrimenti la nostra pagina con 404. L'elenco si genera da `dist/`. Intestazioni di sicurezza, anche sulle risposte del Worker; cache lunga solo per i file con l'impronta nel nome. `robots` per le parti private. I testi delle email di Auth non passano più dal sito: li dà il gateway interno (fatto il 29/12/2026, [produzione](../guida/produzione.md#testi-delle-email-di-auth)). Flusso di pubblicazione avviato a mano, spento finché mancano le chiavi.
- **Test:** ogni rotta aperta direttamente, indirizzi inventati, nessun errore della politica dei contenuti su tutte le schermate, peso del sito. Con wrangler in CI: ogni rotta con un codice risponde 200 senza cambiare indirizzo, e ogni rotta fissa vicina (`appuntamenti/sposta`, `i-tuoi-avvisi/scelte`, quelle del gestionale) mostra sé stessa.
- **Perché non `_redirects`:** provato con wrangler dalla revisione. Le riscritture verso `[id]` diventano un rinvio che perde il codice, oppure coprono le rotte fisse, perché [valgono anche quando il file esiste](https://developers.cloudflare.com/workers/static-assets/redirects/).
- **Documentazione:** `produzione.md`, `docs/skill.md`, ADR breve sul sito fuori dalla VPS.

### 9 · `feat(accesso): gli account di prova usano il server di prova`

- **Area:** accesso. **Dipende da:** 5, 6. Si costruisce con due Supabase locali; quello vero arriva al passo 12.
- **Contenuto:** secondo indirizzo pubblico nella configurazione; la scelta avviene dall'email prima dell'accesso, si conserva con la sessione e finisce all'uscita, svuotando i dati in memoria e su disco; fascia "Ambiente di prova" su ogni schermata; dati finti rigenerati ogni notte con un comando che non tocca account e sessioni, e che si sospende nei giorni della prova con lo staff. Un controllo ogni pochi minuti prova l'accesso dei due account dati agli store, li ricrea o rimette la password se servono, e avvisa se non riesce. Account separati per lo staff (un proprietario e i barbieri); quelli degli store non possono attivare il secondo fattore. Vale anche sul sito.
- **Test:** nessuna richiesta all'altro server, prima e dopo il passaggio (rete registrata); chiusura forzata a metà; scaduta la sessione; stessa email con maiuscole e spazi; notifiche, calendari e collegamenti aperti dal server sbagliato; server di prova spento: chi usa il salone vero non se ne accorge; account degli store eliminato, password cambiata, secondo fattore richiesto a mano dall'API: entro pochi minuti si rientra come prima.
- **Attenzione:** un cliente vero non deve mai finirci. L'elenco sono indirizzi esatti del dominio del salone, controllati da un test; chiunque altro va alla produzione.
- **Sostituisce** l'idea di un cliente di prova in produzione, che chiedeva eccezioni in agenda, timbri, numeri e avvisi (T6-07).

### C1 · Controllo di App Store, Google Play e GDPR

Thread separato, `claude-opus-5-6`, effort alto, dopo le PR 1-7 e 9. Guarda tutto ciò che si vede senza account; quello che resta va in un elenco per C2. Skill `mjmirza/app-store-compliance` (riletta e bloccata prima di installarla), `supply-chain-risk-auditor`, `static-analysis`.

- Ogni regola che ci riguarda, con esito e prova: codice, schermata o documento. Regole rilette quel giorno sulle pagine ufficiali.
- Permessi e librerie dal manifesto di Android generato in locale, configurazione di iPhone, licenze.
- Paesi, età e pubblico dichiarato. Stato delle riforme europee su registro e violazioni, e dell'accordo UE-USA: per Expo e Cloudflare si tengono anche le clausole standard.
- Ogni dato: dove nasce, dove va, quando si cancella, dove è dichiarato. Le tre dichiarazioni (informativa, App Store, Google Play) devono dire la stessa cosa. Negli elenchi per gli store vanno aggiunti l'identificativo dell'account e l'indirizzo IP, e l'informativa deve dire che i terzi proteggono i dati allo stesso modo (Apple 5.1.1(i), Google "User IDs"; punto A13 della revisione privacy).
- **Documenti del salone** (passo D), già passati dalla revisione critica in due giri: qui si controlla che dicano ciò che l'app fa quel giorno e che i punti rimasti aperti siano chiusi (copia dei termini di Expo, fornitore della casella email, elenco ufficiale del Data Privacy Framework). È l'ultima verifica nostra prima della firma di Luigi come titolare.
- Articolo 30 del GDPR: la modifica approvata l'11/12/2026 toglie il registro sotto 1.000 persone salvo rischio alto (T6-10). Si controlla se è in vigore.
- Prova dei diritti: scarico, correzione, opposizione, eliminazione, anche nei backup.

Report `handoff/tappa-6/REVISIONE-compliance.md`, correzioni in PR normali, poi si ricontrolla solo ciò che era aperto. **Si aprono gli account solo dopo l'esito positivo**, come chiesto da Matteo.

## Fase 3: accesa

Qui iniziano spese e azioni su servizi veri: ognuna ha il suo sì.

### Passo 11 · Dominio e account

Ordine: dominio e casella, server (12), sito ed email (13), poi gli account. Google per organizzazioni chiede sito e email dell'azienda, e Apple li chiede alle società.

1. **Matteo sceglie** il nome del dominio, con la disponibilità controllata quel giorno (proposta: `galluccioparrucchieri.it`), e dà il sì alla spesa.
2. Dominio intestato al salone, DNS su Cloudflare, casella email del salone.
3. D-U-N-S, se non è già arrivato.
4. Dopo il passo 13, Luigi apre gli account con una guida passo passo, una schermata per volta (skill `wizard`); password e codici non passano da noi. Ordine: Apple, Google Play, Firebase e Google Cloud, Expo. Sweego serve già al passo 13.
5. Se Apple lo iscrive come persona, crea **lui** ciò che Matteo non può vedere: App ID, Services ID, chiave per "Accedi con Apple", chiave delle notifiche, chiave per inviare le build, mittente per l'email nascosta. La guida li elenca uno per uno.
6. Accordi sul trattamento dei dati accettati e salvati.

### Passo 12 · Server

Con la scelta di Matteo su VPS-01 e VPS-03 (i prezzi si rileggono quel giorno sul sito del fornitore), e con il suo sì a usare mgvps come **server di prova** sempre acceso, senza toccare gli altri progetti che ospita. Tutti e due si aggiornano con la stessa procedura, prima quello di prova. Lì le registrazioni sono **spente in Auth**: `GOTRUE_DISABLE_SIGNUP`, oggi fisso a `'false'` in `infra/compose.yml`, diventa una variabile (PR 7), e si controlla da fuori che una registrazione venga rifiutata.

Produzione: installazione come da [`produzione.md`](../guida/produzione.md), 16 controlli, dati finti solo per le prove di carico e tolti prima che il sito vada online, scansione da fuori, prova di carico con il doppio del sabato più pieno, spegnimento e riaccensione, ripristino da zero cronometrato, registro degli accessi degli amministratori per almeno sei mesi (controllo 16, da predisporre), controllo esterno di raggiungibilità. Dopo una registrazione, un accesso, una foto e un'email che non parte, si cercano email e indirizzi IP nei registri di Auth, Storage, imgproxy e cloudflared: non devono comparire (punto A11 della revisione privacy). Ogni passo che non corrisponde alla guida corregge la guida.

### Passo 13 · Sito ed email online

PR 7 accesa: sito sul dominio, email vere verso Gmail e iCloud, SPF, DKIM e DMARC verificati, tracciamento di Sweego spento. Fino all'apertura il sito chiede ai motori di ricerca di non mostrarlo. Fino al passo 15 in produzione ci sono solo i contatti veri: niente listino e niente orari, quindi non si può prenotare. Le prenotazioni si provano sul server di prova; i controlli 10 e 13 di `produzione.md`, che le vogliono in produzione, si fanno in una finestra breve con un servizio di prova che poi si toglie.

### 8 · `feat(build): identificativi e profili di EAS`

- **Area:** build. **Dipende da:** passo 11 (dominio registrato), 2.
- **Contenuto:** `ios.bundleIdentifier` e `android.package`, `usesAppleSignIn`, `eas.json` con i tre profili, numeri di build tenuti da EAS, variabili per ambiente, esclusione dei file riservati dall'archivio che va ai server di Expo. CLI alla versione bloccata in `AGENTS.md`.
- **Test:** configurazione risolta per ogni profilo; nessun segreto nell'archivio; permessi nel manifest finale confrontati con quelli dichiarati; `expo-doctor`.
- **Documentazione:** `rilascio.md`, `produzione.md`, `README.md`.

### 10 · `feat(accesso): accende Google e Apple`

- **Area:** accesso, infra. **Dipende da:** 3, 8, passo 12.
- **Contenuto:** variabili dei due fornitori nel compose, indirizzi di ritorno, email nascosta di Apple registrata presso Apple. Su iPhone Google compare solo se c'è Apple.
- **Test:** guida [`accesso.md`](../guida/accesso.md) sui telefoni veri: stessa email con due modi di entrare, email nascosta, annullo a metà, eliminazione con revoca verificata nelle impostazioni Apple.

### C2 · Secondo controllo degli store, sulle build vere

Breve, stesso thread di C1, dopo la PR 10: permessi e librerie dentro i file firmati, manifesti della privacy di iPhone, Google, Apple e aggiornamenti rapidi accesi, dichiarazioni confrontate con il traffico vero. Chiude l'elenco lasciato da C1.

### Passo 14 · Prove su telefoni veri

Tutte le voci della [specifica](../spec/tappa-6-pubblicazione.md#prove-su-telefoni-veri). Prima Android, che dà una build da installare senza attese, poi iPhone con TestFlight. Noi prepariamo la guida, `guida/prova-tappa-6.md`: cosa toccare, cosa deve succedere, dove scrivere l'esito. Le prove che chiedono solo un comando le facciamo noi; a Matteo resta ciò che si può vedere solo con il telefono in mano.

Budget: apertura fino alla Home entro 2 secondi sull'Android economico, scorrimento senza scatti visibili, notifica entro 10 secondi dalla prenotazione. Problemi corretti e riprovati prima della fase 4.

Tra le prove, **il codice dello staff su un iPhone e su un Android**: attivazione dal telefono, uscita, rientro con password e codice, app chiusa e riaperta. Il sito l'ha già provato con l'accesso vero; sui telefoni mancano solo l'app dei codici e la sessione salvata.

## Fase 4: pubblicata

### Passo 15 · Dati veri

Un foglio solo da compilare con Luigi, con quello che già sappiamo scritto. Comprende le sue decisioni in sospeso: mancate presentazioni (F1-06), chi usa i calendari (F1-08), giorni per confermare (F1-14), testi degli avvisi e onomastici. Si inseriscono dal gestionale e Luigi li rilegge sullo schermo. Restano fuori dalla repo; si salvano come esportazione da ricaricare all'apertura.

Da qui in produzione ci sono listino e orari veri, perché chi rivede apre l'app prima di entrare con l'account di prova e un salone vuoto sembrerebbe un'app incompleta (Apple 2.1). Le prenotazioni restano chiuse con una **chiusura del salone** lunga quanto tutto il periodo prenotabile, spostata in avanti finché non si apre.

### Passo 16 · Schede degli store e ultimo sguardo di Matteo

Testi delle schede, questionari su età e privacy, note per chi rivede in inglese con gli account del server di prova, immagini rigenerate se una schermata è cambiata. Matteo guarda: le schermate nuove o cambiate dopo la 0.6.0, l'app vera sul suo telefono, le due schede come le vedrà un cliente.

### Passo 17 · Revisione critica finale

Thread separato, `claude-opus-5-6`, effort alto: regole 10, 13, 15, 16 e 17 su app installata, server e sito veri. Report `REVISIONE-finale.md`, correzioni, riprova.

### Passo 18 · Invio

**Con il sì di Matteo su quella build.** Chi rivede usa gli account del server di prova. Paesi: solo Italia.

- **App Store**: rilascio manuale.
- **Google Play**: la pubblicazione gestita [non si può usare per un'app mai pubblicata](https://support.google.com/googleplay/android-developer/answer/9859654?hl=en), e senza l'approvazione aprirebbe l'app ai clienti. Quindi: 1) versione approvata sulla **prova chiusa**; 2) si accende la pubblicazione gestita; 3) si **controlla sulla console** che sia accesa; 4) solo allora la versione per tutti. La pagina di Google non dice quale stato basti: se dopo la prova chiusa non si accende, **si apre con sito e iPhone** e il passo 4 si fa quel giorno: Android segue quando Google approva, e la revisione può durare sette giorni o più. Nel frattempo chi ha Android usa il sito.

In caso di rifiuto: causa, correzione, risposta. Se nel frattempo cambia la build, Matteo dà un nuovo sì.

### Passo 19 · Prova con lo staff e passaggio

La sequenza della [specifica](../spec/tappa-6-pubblicazione.md#il-passaggio-dalla-vecchia-app), con un foglio orario per il giorno. La prova con lo staff si fa sul server di prova, con gli account dello staff e mai con quelli degli store, a rigenerazione dei dati sospesa. In produzione, in quest'ordine e con una riga ciascuno nel foglio:

1. database ricreato dalle migrazioni, dati veri ricaricati, chiusura del salone compresa;
2. ogni persona dello staff si registra, riceve il ruolo, attiva il secondo fattore; poi si accende l'obbligo e si prova che tutti entrano. **Prima di accenderlo**: un accesso di prova con il codice su un iPhone e uno su un Android, con l'app installata;
3. Sweego al piano da 10 € per un mese e limite dei codici a 100 all'ora, provato: con quello gratuito dalla ventunesima registrazione in un'ora il codice non arriva;
4. di là prenotazioni spente, e disdette e promemoria se si può; altrimenti la vecchia agenda si guarda mattina e sera finché restano appuntamenti;
5. tolta la chiusura, che farebbe saltare gli appuntamenti fissi, poi subito appuntamenti futuri inseriti, contati e confrontati. Il sito non è ancora annunciato e le app non sono pubblicate;
6. messaggio ai clienti dal salone, senza offerte.

Serve un giorno di chiusura del salone: il lunedì è già libero.

**L'apertura ha il suo sì**, separato dall'invio.

### Passo 20 · Apertura e chiusura della 1.0.0

Prima il sito, visibile ai motori di ricerca, poi i due store, che possono mostrare l'app in momenti diversi; tetto delle email promozionali a 10 al giorno dopo la prova di `/disiscrizione`. `1.0.0` è la versione delle build inviate: il numero cambia nella PR di rilascio prima del passo 18; tag e release su GitHub all'apertura. Due settimane di controllo quotidiano, poi handoff e piano della 1.1.0 (video, annulla iscrizione dalla posta, collegamenti che aprono l'app).

## Cosa serve da Matteo e da Luigi

Verificato nella repo e negli handoff del progetto: di queste cose non c'è ancora traccia, tranne dove indicato.

| Cosa                                                                                                      | Da chi         | Quando                        | Già c'è                                               |
| --------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------- | ----------------------------------------------------- |
| Tipo di azienda, nome legale, partita IVA, e se la sede legale è il salone o casa                         | Luigi          | subito                        | nome del titolare e indirizzo del salone              |
| Quale app usa oggi, quanti appuntamenti futuri, se si spengono disdette e promemoria, eventuale contratto | Luigi          | subito                        | si sa solo che c'è                                    |
| Listino con durate e prezzi, pausa pranzo, foto con permesso                                              | Luigi          | durante la fase 1             | giorni e orari, quattro barbieri, telefono, Instagram |
| Scelta delle proposte e giro dell'app                                                                     | Matteo         | fase 1                        |                                                       |
| Impostazione delle immagini per gli store                                                                 | Matteo         | dopo la fase 1                | logo e design system                                  |
| Inoltro delle domande a commercialista e consulente del lavoro, poi firma dei documenti                   | Matteo, Luigi  | fase 1, firme prima di aprire |                                                       |
| Nome del dominio e spesa                                                                                  | Matteo         | inizio fase 3                 | deciso che è un `.it` del salone (VPS-04)             |
| Server e backup, spesa; sì a mgvps come server di prova                                                   | Matteo         | inizio fase 3                 | installazione e ripristino pronti e provati in locale |
| Account Apple, Google Play, Expo, Firebase, Sweego                                                        | Luigi, Matteo  | fase 3                        | deciso che gli store sono del salone (ST-07)          |
| Un Android economico per le prove                                                                         | Matteo o staff | fase 3                        |                                                       |
| Sì all'invio, sì all'apertura                                                                             | Matteo         | fase 4                        |                                                       |

**Spese previste** (prezzi letti il 28/12/2026, IVA esclusa): Apple 99 USD all'anno, Google 25 USD una volta sola, [server](https://costgoat.com/pricing/hetzner) circa 7,70 € al mese con i suoi backup, [spazio per le copie](https://www.hetzner.com/storage/storage-box/bx11/) 3,20 € al mese, dominio da verificare alla registrazione (di solito una decina di euro all'anno). Sweego 10 € per il mese dell'apertura, poi gratuito fino a 100 email al giorno. Expo gratuito fino a 1.000 installazioni al mese che ricevono aggiornamenti, poi da [19 USD al mese](https://docs.expo.dev/billing/faq/). Cloudflare e Firebase nel piano gratuito. Il prezzo del server viene da un sito terzo: si rilegge da Hetzner prima di chiedere il sì.

## Dalla specifica alle PR

| Specifica                                  | Dove                 |
| ------------------------------------------ | -------------------- |
| L'app come la vuole Matteo                 | A0-A4, passo 16      |
| Immagini per gli store                     | I, passo 16          |
| Informativa, termini, eliminazione via web | 6                    |
| Documenti e domande ai consulenti          | passo D              |
| Regole degli store                         | C1, C2, passo 16     |
| Google e Apple, revoca                     | 3, 10                |
| Secondo fattore                            | 4, 5                 |
| Versione minima, correzioni rapide         | 1, 2                 |
| Registro degli errori                      | 1, 2                 |
| Server, sito, email                        | 7, passi 12 e 13     |
| App da installare, account degli store     | passo 11, 8          |
| Prove su telefoni veri                     | passo 14             |
| Dati veri                                  | passo 15             |
| Account per chi rivede, server di prova    | 9, passi 12, 16 e 18 |
| Invio, passaggio, apertura                 | passi 18, 19, 20     |

## Rischi

| Rischio                                               | Come lo teniamo basso                                                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Due agende aperte e clienti alla stessa ora           | giorno unico di passaggio, di là si chiude prima di aprire di qua, conteggio e confronto a due                                        |
| Rifiuto degli store                                   | C1 prima degli account, C2 sulle build; chi rivede vede tutta l'app; tempo per una seconda revisione prima della data di apertura     |
| Google apre l'app ai clienti appena la approva        | prova chiusa, poi pubblicazione gestita, controllata sulla console prima dell'invio                                                   |
| Il server di prova è spento quando Google ricontrolla | controllo da fuori anche su quello, e si aggiorna con la stessa procedura                                                             |
| Un cliente vero finisce sul server di prova           | indirizzi esatti del dominio del salone, fascia sempre visibile, test sulla rete                                                      |
| I clienti continuano a disdire dalla vecchia app      | si spengono le disdette di là, o si controlla due volte al giorno finché serve                                                        |
| Identificativo o dominio scelti in fretta             | si fissano dopo la registrazione del dominio; prima solo build di sviluppo                                                            |
| Lo staff resta fuori per il secondo fattore           | si impara sul server di prova, si attiva in produzione prima di accendere l'obbligo; secondo telefono, azzeramento provato            |
| Segreto di Apple o account scaduti                    | allarmi e promemoria con anticipo                                                                                                     |
| L'Android economico scatta                            | si misura nella fase 3, con il tempo per alleggerire; niente sfocatura dove pesa (HB-02)                                              |
| Un aggiornamento rapido rompe l'app                   | prima al gruppo di prova, poi a una parte dei clienti; ritorno alla versione precedente provato prima dell'apertura                   |
| Le risposte dei consulenti arrivano tardi             | nel codice c'è già la scelta più prudente; blocca l'apertura la risposta sul lavoro dei barbieri, quindi le domande partono in fase 1 |
| Le regole cambiano prima dell'invio                   | si rileggono in C1 e di nuovo al passo 16                                                                                             |
| Si apre a ridosso di un periodo pieno                 | non si apre nelle due settimane prima di Pasqua o Natale; la data la scelgono Matteo e Luigi                                          |
