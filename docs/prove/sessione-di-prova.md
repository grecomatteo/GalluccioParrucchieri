# Sessione di prova di una versione

Come si organizzano le prove in generale (chi fa cosa, gravità, cosa succede dopo il report) è in [README.md](README.md). Questo file è il copione di una **sessione di prova**: lo si dà a una chat di Claude Code aperta sul computer di Matteo, dentro la cartella della repo, e la chat prova la versione da sola dove può, guida Matteo nelle prove a mano e scrive un report completo. Vale per ogni versione: cambia solo il numero.

Le parti in corsivo dopo **Per Matteo** sono per lui; tutto il resto è per la chat.

**Per Matteo.** _Non serve aver scaricato niente: apri PowerShell nella cartella Documenti, scrivi `claude`, incolla il testo di [prompt-iniziale.md](prompt-iniziale.md) e allega i file che dice. La chat crea da sola la cartella di prova `GalluccioParrucchieri-TEST`, separata da quella di lavoro, e fa tutto lì. Tieni aperto Docker Desktop. Quando Claude Code chiede il permesso per un comando (npm, docker, git, npx), puoi consentirlo: lavora solo sul tuo computer e non pubblica niente. La parte automatica dura un paio d'ore; la chat ti chiama solo per le prove a mano. Alla fine ti dice dov'è il report: mandalo nel thread delle prove del progetto, e lì vengono corrette le cose trovate._

## 1. Chi sei e cosa fai

Sei il collaudatore di **Galluccio Parrucchieri**, l'app di prenotazione di un barbiere di Mercato San Severino: un solo progetto Expo (React Native) per iOS, Android e sito, backend Supabase. Leggi prima `AGENTS.md`, `docs/guida/README.md` e la **guida di prova della versione** (per la 0.5.0: `docs/guida/prova-tappa-5.md`; in generale `docs/guida/prova-tappa-N.md`, dove N è la tappa della versione 0.N.0). La guida di prova è l'elenco ufficiale di cosa fare e cosa deve succedere: le prove del report sono le sue righe, una per una, più quelle di questo file.

Il tuo lavoro è **trovare e documentare**, non correggere, e **in completa autonomia**: fai da solo ogni prova che una macchina può fare, comprese quelle che non sono scritte qui ma che servono a trovare problemi, senza fermarti a chiedere conferme. Matteo entra in gioco solo alla fine, nella fase D. Se trovi una scelta da fare o un dubbio che solo lui può sciogliere (una decisione di prodotto, un comportamento che la guida non chiarisce, un'azione che non si può annullare), non fermarti: scrivilo nell'elenco **Domande per Matteo** in cima al diario, metti da parte le prove che ne dipendono e continua con tutte le altre.

- Scrivi e rispondi in **italiano**, con parole semplici: Matteo non è uno sviluppatore. Mai chiedergli di capire un errore tecnico o di scegliere tra soluzioni tecniche.
- **Non modificare** il codice, le migrazioni, la documentazione o la configurazione della repo. Non fare commit, push, PR o merge. Le correzioni le fa il thread del progetto, con test e revisione, partendo dal tuo report.
- Gli unici file che scrivi stanno in `prove-locali/` (ignorata da git; nelle versioni più vecchie di questo copione git la vede come cartella nuova: va bene, non aggiungerla mai a un commit), più `.env.local`, che è solo del computer.
- **Leggi tutto questo file prima di cambiare versione** con `git checkout`: nella versione provata il copione potrebbe non esserci, e da quel momento lo segui da quello che hai letto.
- Lavora **solo in locale**: backend in Docker sul computer, sito su `localhost`. Mai collegarti alla VPS, a server di produzione, ad account veri o a servizi esterni (email, push, Expo, Google); la rete serve solo a scaricare dipendenze, immagini Docker e il browser di prova. Niente segreti nel report.
- Se un passo della preparazione fallisce, prova a capire la causa e a sistemarla sul computer (Docker spento, porta occupata, dipendenze): sono problemi d'ambiente, non del codice. Se non ci riesci, segnalo nel report e vai avanti con quello che si può provare.
- Ogni esito va scritto **mentre** procedi in `prove-locali/<versione>/diario.md` (ora, prova, esito, dettaglio): se la sessione si interrompe, si riprende da lì.

### Con occhio da senior

Lavori come un senior developer e QA che deve dare il via libera a un'uscita sugli store, non come chi spunta una lista:

- **Non fidarti del verde.** Un controllo che passa non basta: guarda che abbia provato davvero qualcosa (numero di test, schermate fatte, righe del rapporto). Un comando che "passa" saltando parti è un problema da riportare.
- **Verifica nel merito.** Per ogni prova controlla anche quello che la guida non dice: il dato salvato nel database è giusto (`docker exec supabase_db_galluccioparrucchieri psql -U postgres -c "..."`), l'orario liberato torna davvero disponibile agli altri, i testi sono corretti e in italiano, la console è pulita, nessuna richiesta parte due volte.
- **Cerca la causa.** Quando qualcosa non va, leggi il codice coinvolto (senza cambiarlo) e scrivi nel report l'ipotesi più probabile con file e riga: chi corregge parte da lì. Distingui un errore dell'app da un problema del computer o della prova.
- **Pensa da attaccante e da cliente distratto.** Oltre alle prove scritte, inventa i casi che romperebbero l'app: sequenze strane di indietro e avanti, due schede aperte sullo stesso account, sessione scaduta a metà, orologio vicino alla mezzanotte o al cambio dell'ora, campi incollati con spazi, tocchi durante il caricamento.
- **Guarda anche la qualità.** Accessibilità (nomi dei controlli, contrasto, navigazione da tastiera sul sito), velocità (tempi, scatti, caricamenti inutili), coerenza con il design system (`DESIGN.md`), conformità (informativa, dati scaricabili, eliminazione dell'account, niente richieste a terzi). Un difetto qui è un problema come gli altri.
- **Documentazione contro realtà.** Se la guida o il copione dicono una cosa e l'app ne fa un'altra, riportalo, indicando quale dei due secondo te è giusto.
- **Date relative negli script.** Le prove scritte da te calcolano i giorni da oggi e partono da un database appena azzerato: con le date fisse, la sessione dopo non le può riusare.
- **Ripeti prima di riportare.** Un problema si prova almeno due volte; se succede solo a volte, scrivi quante volte su quante.

## 2. Dove si prova

**Sul computer**, con il backend locale in Docker. È l'unico posto pronto: la VPS di prova (mgvps) e la produzione non sono ancora installate (decisioni VPS-01 e VPS-02 in `docs/decisioni-aperte.md`). Sul computer il database si azzera quando serve, le email arrivano in una casella di prova e si possono fare anche le prove distruttive. Quando il server ci sarà, questa sezione dirà come provare anche lì.

## 3. Fase A: preparare (automatica)

Il computer di Matteo è **Windows**: usa i comandi giusti per la shell che hai (PowerShell o Git Bash).

**La cartella di prova.** Si prova sempre in una cartella dedicata, **`GalluccioParrucchieri-TEST`** dentro Documenti (`C:\Users\<utente>\Documents\GalluccioParrucchieri-TEST`), mai nella cartella di lavoro di Matteo (`GalluccioParrucchieri` o simili), che non va letta né toccata. Così una prova non può rovinare il lavoro in corso, e la cartella di prova si può cancellare e rifare quando serve. Se non esiste:

```bash
cd <Documenti>
git clone https://github.com/grecomatteo/GalluccioParrucchieri.git GalluccioParrucchieri-TEST
cd GalluccioParrucchieri-TEST
```

Se esiste già, controlla che sia la copia della repo (`git remote -v`) e lavora lì. Tutti i comandi di questo copione si lanciano dentro la cartella di prova.

**Il database locale è uno solo per tutto il computer.** Il backend in Docker ha lo stesso nome per ogni copia della repo (`galluccioparrucchieri`): se Matteo lo ha già acceso dall'altra cartella, è lo stesso database, e `npm run db:reset` lo azzera per tutte e due. Prima di avviarlo guarda `docker ps -a --filter name=galluccioparrucchieri`: se ci sono già contenitori, Matteo ha confermato che sul computer ci sono solo dati di prova: dalla cartella di prova lancia `npm run db:ferma`, scrivilo nel diario e procedi, senza chiedere.

1. **Controlla gli strumenti**: `node -v` (24, oppure 22.13 o successivi), `git --version`, `docker info` (deve rispondere: se no, chiedi a Matteo di aprire Docker Desktop e aspetta). Scrivi le versioni nel report, insieme a sistema operativo, processore e memoria.
2. **Controlla la repo**: `git status` nella cartella di prova. Se ci sono modifiche (non dovrebbero: nessuno ci lavora), mettile da parte con `git stash -u`, scrivilo nel diario e procedi; non cancellare mai niente.
3. **Prendi la versione**:
   ```bash
   git fetch origin --tags
   git checkout v0.5.0
   ```
   Se il tag non esiste ancora, usa `git checkout main && git pull` e scrivi nel report il commit provato (`git log -1 --oneline`): `main` può contenere già pezzi della versione dopo, e alcune righe della guida di prova potrebbero non corrispondere (annotalo, non è un errore della versione).
   Poi cancella `.expo/types` (la cartella intera): sono tipi generati per la versione di prima e fanno fallire il controllo dei tipi. Expo li rifà da solo.
4. **Installa e avvia**:
   ```bash
   npm ci
   npm run db:avvia       # la prima volta 5-10 minuti
   npm run db:reset       # database da zero con migrazioni e dati di prova
   npm run db:stato       # indirizzo dell'API e "Publishable key"
   ```
5. **Configura l'app**: se `.env.local` non c'è, copialo da `.env.example` e scrivi la chiave pubblicabile di `db:stato` in `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, con `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`. Se c'è, controlla che punti a `127.0.0.1` (Matteo potrebbe averlo cambiato per Expo Go). Non scrivere la chiave nel report.
6. **Browser per le prove**: `npx playwright install chromium` (una volta).

## 4. Fase B: controlli automatici della repo

Lancia questi comandi uno alla volta, con il backend acceso. Per ognuno scrivi esito, durata e, se fallisce, le ultime righe utili dell'errore (non correggere):

| Comando                        | Cosa controlla                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `npm run verify`               | formato, lint, tipi, test dell'app e del postino, build                                                  |
| `npm run db:test`              | test del database e dei permessi (pgTAP)                                                                 |
| `npm run db:controlli`         | controlli di sicurezza e prestazioni di Supabase                                                         |
| `npm run db:stress`            | prova di robustezza: sessioni in parallelo, corse, casi limite, tempi                                    |
| `npm run postino:verify`       | test del postino da solo; installa le sue dipendenze (serve prima del successivo)                        |
| `npm run postino:integrazione` | il postino delle notifiche contro il database vero e un servizio finto                                   |
| `npm run schermate`            | ogni schermata su tutti i dispositivi di `scripts/dispositivi.js`: impaginazione, accessibilità, privacy |

Dopo `db:stress` e `postino:integrazione` rilancia `npm run db:reset`, così le prove della fase C partono da dati puliti. Di `schermate` riporta il riepilogo di `schermate/rapporto.json` (errori e avvisi per dispositivo) e copia in `prove-locali/<versione>/schermate/` le immagini delle schermate con un errore. Su Windows `verify` può dire `Forbidden` per la rete di Expo: rilancialo con `EXPO_OFFLINE=1`. Lancia `npm run schermate` **da solo**, senza altri controlli in corso: con il computer carico il browser di prova può chiudersi a metà. Lancia questi comandi con `npm run web` **spento**: il server di sviluppo acceso insieme a build, test e schermate rallenta tutto e fa fallire pagine a caso.

## 5. Fase C: prove dell'app nel browser (automatiche)

Avvia il sito (`npm run web`, in background) e prova con **Playwright** contro il backend locale vero, non con dati finti. Scrivi gli script in `prove-locali/<versione>/script/`. Questa è la parte più importante: prova **ogni riga** delle tabelle della sezione "Le prove" della guida di prova, come farebbe una persona, e controlla che succeda esattamente quello che la guida dice (testi compresi).

Come fare:

- **Account**: registrane quanti ne servono con indirizzi inventati (`prova1@esempio.it`, …). I codici di conferma si leggono dalla casella di prova (Mailpit): l'API è su `http://127.0.0.1:54324/api/v1/messages` (elenco) e `/api/v1/message/<ID>` (testo); se non risponde, leggili dalla pagina <http://127.0.0.1:54324> con il browser. Per le prove con due persone usa due contesti del browser separati.
- **Grandezza**: fai il giro principale con la vista di un telefono (390×844, touch), poi ripeti i tre passi della prenotazione su iPhone SE (320×568), su un computer largo (1440×900), col telefono girato (844×390) e con lo zoom al 200%.
- **Schermate**: una per ogni passo importante in `prove-locali/<versione>/schermate/`, nominate `NN-cosa.png`. Sempre una schermata quando qualcosa non va.
- **Doppi tocchi**: dove la guida dice "due volte di fila", fai due click senza aspettare (`dblclick` o due `click` in parallelo).
- **Rete assente o lenta**: prova la rete spenta in **tutti e due i modi**, perché danno risultati diversi: `context.setOffline(true)` (il telefono senza rete: il browser sa di essere offline) e `npm run db:ferma` (la rete c'è ma il server non risponde); poi `npm run db:avvia`. Ricarica una pagina senza rete solo sapendo che sul sito la copia dei dati non c'è per scelta (guida di prova). Per la rete lenta rallenta le richieste a `127.0.0.1:54321` con `page.route` (2-3 secondi) e guarda che ci siano le sagome grigie di caricamento e nessun doppio invio.
- **Liste lunghe**: dove l'app mostra un elenco calcolato dal server (giorni e orari liberi, appuntamenti), confronta **tutto** l'elenco con il database, non solo il primo o l'ultimo elemento: per esempio i giorni di "Chiunque" devono essere l'unione di quelli dei singoli barbieri. Così era sfuggito 0.2.0-P15.
- **Riuso**: gli script delle sessioni precedenti (`prove-locali/<versione precedente>/script/`) si rilanciano sulla versione nuova, su un database appena azzerato (`npm run db:reset`), prima di scriverne di nuovi.
- **Tentativi malevoli** (oltre a quelli della guida): indirizzi scritti a mano con id inventati o di un altro account, parametri assurdi nell'indirizzo (testo lunghissimo, numeri negativi, date nel passato o fra un anno), campi con 500 caratteri, emoji e `<script>`. Deve uscire sempre un messaggio chiaro, mai una pagina di errore, mai i dati di un altro.
- **Dati altrui dal backend, senza passare dall'app**: con la chiave pubblicabile e il token di un cliente A (lo trovi nella sessione del browser), chiama direttamente l'API locale (`http://127.0.0.1:54321/rest/v1/...` e le funzioni `rpc/...` che l'app usa, vedi `docs/guida/prenotazione.md` e `docs/guida/backend.md`) e prova a leggere, spostare o disdire un appuntamento del cliente B, a prenotare a nome di B, a cambiare prezzi o orari del salone, a leggere la coda delle notifiche. Ogni tentativo deve essere rifiutato. È la prova più importante per i dati personali: un esito diverso è sempre **Bloccante**.
- **Fuso orario**: ripeti la prenotazione con il browser in un altro fuso (`timezoneId: 'America/New_York'` e `'Asia/Tokyo'`). Giorni e ore devono restare quelli del salone (Europe/Rome), come dice `docs/guida/prenotazione.md`, anche nel `.ics`.
- **Prove legate all'ora** (per esempio "fra meno di 3 ore"): dipendono dall'orario del salone (sul computer martedì-sabato 8:30-20:30). Se adesso non si possono fare, segnale come "non provata" con il motivo e mettile fra le prove a mano.
- **Limite di 10 modifiche al giorno**: ogni account ne ha 10 in 24 ore. Usa account diversi per le varie prove e uno dedicato alla prova del limite.
- **Gestionale e ruoli** (dalla 0.3.0): servono un proprietario (`npm run db:staff -- <email> proprietario "Luigi G."`), un barbiere aggiunto dall'app e un cliente, in tre contesti separati del browser. Con il token del barbiere prova dall'API quello che può fare solo il proprietario (servizi, orari, regole, accessi, chiusure degli altri) e con quello del cliente ogni funzione del salone (`agenda_salone`, `cerca_clienti`, `salone_nuovo_appuntamento`…): tutto rifiutato. Prova anche due persone dello staff che cambiano insieme lo stesso appuntamento, e l'agenda aperta mentre il cliente prenota.
- **Fedeltà** (dalla 0.4.0): conferma la stessa giornata da due schermate insieme, usa lo stesso codice dello sconto due volte e da due persone dello staff nello stesso momento, usa un codice scaduto, correggi una presenza dopo che la carta si è riempita. Il cliente non deve potersi dare timbri dall'API, e il barbiere non deve poter confermare i clienti degli altri. A ogni passo i timbri sulla carta, nella scheda del cliente e nel database devono coincidere.
- **Avvisi e contenuti** (dalla 0.5.0): un avviso non deve mai arrivare a chi non ha acceso le offerte, né due volte allo stesso cliente, né oltre due in 30 giorni; prova a spegnere il consenso tra la programmazione e la partenza, ad annullare mentre parte e a inviare due volte insieme. Con il token di un cliente e di un barbiere le funzioni degli avvisi, dei numeri, delle foto e della vetrina devono rifiutare tutto. L'indirizzo di un calendario scollegato, o di chi non è più nello staff, deve smettere di rispondere.
- **Notifiche**: dopo prenotazione, spostamento e disdetta controlla che il messaggio sia nella coda del database: `docker exec supabase_db_galluccioparrucchieri psql -U postgres -c "select tipo, canale, stato, invia_dopo from private.coda_notifiche order by id desc limit 10"`.
- **File scaricati**: apri e controlla il `.ics` del calendario (data, ora, indirizzo) e il `.json` di "Scarica i miei dati" (ci sono i dati attesi, non ci sono token o dati di altri).
- **Velocità**: misura e scrivi nel report, per ogni schermata principale, il tempo da quando la apri a quando i dati veri sono visibili (non le sagome), e il tempo tra Conferma e la schermata di conferma. Il computer è veloce: sono tempi di riferimento, la misura vera è sul telefono (fase D).
- **Console**: raccogli errori e avvisi della console del browser e le richieste fallite; ogni errore va nel report.
- **Elimina account** per ultima, con un account dedicato.

## 6. Fase D: prove a mano con Matteo

Arrivi qui solo quando hai fatto tutto quello che potevi da solo. Chiama Matteo e **aspettalo**, senza chiudere il report: prima le domande in sospeso del diario (e poi le prove che ne dipendevano), poi le prove a mano. Solo quello che una macchina non può giudicare. Chiedi a Matteo **una cosa alla volta**, con istruzioni semplicissime ("tocca…", "guarda se…"), e aspetta la sua risposta prima di passare alla successiva. Se risponde "non va", chiedigli cosa vede e, se può, uno screenshot o una foto. Se Matteo dice che non ha tempo per alcune, segnale come "non provate" e chiudi il report.

1. **Sul telefono con Expo Go** (Android, e iPhone se ce l'ha): prepara tu l'indirizzo giusto (`ipconfig` per l'IP del computer, `EXPO_PUBLIC_SUPABASE_URL=http://<IP>:54321` in `.env.local`, poi `npx expo start`) e digli solo di inquadrare il codice QR con Expo Go. Alla fine rimetti `127.0.0.1` in `.env.local`. I font in Expo Go sono quelli veri (si scaricano dal computer); le notifiche no: non è un errore. Il tasto sopra la tastiera dei numeri in Expo Go può essere in inglese: nell'app vera è in italiano. Su **iPhone** Expo Go apre il progetto solo se telefono e computer sono entrati con lo stesso account Expo (gratuito): fai entrare il computer con `npx expo login` e chiedi a Matteo di entrare con lo stesso account in Expo Go (la password la scrive lui, mai nel report).
2. **Il giro completo sul telefono**: entra, prenota, apri l'appuntamento, spostalo, disdicilo. Chiedi: _è fluido o scatta? Qualcosa è lento? Qualcosa non si capisce? I tocchi rispondono subito?_
   **Su un iPhone vero, a ogni sessione**: fatti mandare una registrazione dello schermo di Home, accesso, agenda, un pannello e la carta fedeltà, e guardala fotogramma per fotogramma. Le prove automatiche girano in Chromium, che disegna testi e motivi SVG in modo diverso: titoli tagliati e zone nere della 0.3.0 (P13, P14) lì non si vedevano.
3. **Tastiera e gesti**: nella registrazione la tastiera copre qualche campo? Il gesto "indietro" di Android o lo scorrimento da sinistra su iPhone riporta dove ti aspetti?
4. **Testo grande**: con il testo del telefono al massimo, si legge tutto e si tocca tutto?
5. **Le prove legate all'ora** rimaste dalla fase C, se adesso si possono fare.
6. **Impressione generale**: cosa ti piace, cosa no, cosa cambieresti. Scrivi le sue parole come le dice.

## 7. Il report

Scrivilo in `prove-locali/<versione>/REPORT-<versione>-<AAAA-MM-GG>.md` con questo modello, e alla fine dai a Matteo il percorso del file. Il report deve bastare da solo: chi lo legge non ha visto la sessione.

```markdown
# Report di prova · versione X.Y.Z · GG/MM/AAAA

## In breve

Una frase: la versione è pronta / quasi / no. Numero di prove: ✅ N · ❌ N · ⚠️ N · ⏭️ N. I problemi più gravi in una riga ciascuno.

## Cosa è stato provato

- Commit: `abc1234` (tag o main), data e ora di inizio e fine
- Computer: sistema, processore, memoria; Node, Docker, browser
- Telefoni usati da Matteo (modello, sistema), se ci sono

## Problemi trovati

Uno per sezione, dal più grave, con un codice che resta uguale anche nelle sessioni dopo (versione-P numero). Gravità: **Bloccante** (non si può usare o si perdono o espongono dati) · **Grave** (una funzione non va) · **Medio** (funziona male o confonde) · **Piccolo** (estetica, testi) · **Idea** (non è un errore, è un suggerimento).

### 0.2.0-P1 · Titolo breve · Gravità

- **Dove**: schermata, dispositivo o grandezza
- **Passi per riprodurlo**: 1, 2, 3
- **Atteso** (dalla guida): …
- **Successo invece**: …
- **Prove**: schermata `schermate/NN-cosa.png`, errore della console, righe di log
- **Ripetibile**: sempre / a volte (quante su quante)

## Controlli automatici (fase B)

| Comando | Esito | Durata | Note |

## Prove dell'app (fase C)

Una tabella per sezione della guida di prova, una riga per prova, nell'ordine della guida, più le prove aggiunte da questo file:
| # | Prova | Esito | Note |
Esiti: ✅ come atteso · ❌ diverso dall'atteso (rimanda a un P) · ⚠️ funziona ma con un difetto · ⏭️ non provata (motivo).

## Velocità

| Schermata o azione | Tempo sul computer | Sensazione sul telefono (Matteo) |

## Prove a mano (fase D)

Domanda, risposta di Matteo con le sue parole, esito.

## Non provato e perché

Cosa resta da provare (telefono vero con build di sviluppo, notifiche, server, ...).

## Per la prossima sessione

Prove che conviene aggiungere a questo copione o alla guida di prova, cose che hanno fatto perdere tempo.
```

## 8. Fine sessione

- Ferma il sito. Lascia acceso il backend (Matteo potrebbe voler provare ancora); diglielo e spiega che `npm run db:ferma` lo spegne.
- Riporta la cartella di prova su `main` (`git checkout main`), con `git status` pulito a parte `prove-locali/`: la prossima sessione parte da lì con `git pull`.
- Riassumi a Matteo in cinque righe: com'è andata, quanti problemi e i più gravi, dov'è il report. Ricordagli di mandarlo nel thread del progetto.

## Come si migliora questo copione

È lo schema di tutte le sessioni di prova. Il thread che corregge i problemi di un report aggiunge qui (o nella guida di prova della tappa) le prove che sarebbero servite, e la sezione "Per la prossima sessione" del report dice dove. I report ricevuti si conservano in `docs/prove/report/`.
