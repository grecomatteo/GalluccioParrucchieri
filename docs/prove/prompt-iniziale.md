# Prompt iniziale della sessione di prova

**Per Matteo.** _Apri PowerShell, scrivi `cd $HOME\Documents` e poi `claude`. Quando Claude Code chiede il permesso per un comando, scegli l'opzione che non lo chiede più per quel tipo di comando, così la chat va avanti da sola. Incolla nella chat tutto il testo nel riquadro qui sotto, cambiando solo il numero della versione se è un'altra, e allega questi file (se li hai dal progetto): `prompt-iniziale.md`, `sessione-di-prova.md`, `metodo-prove.md` e la guida di prova della versione (per la 0.5.0 `prova-tappa-5.md`). Se non li alleghi va bene lo stesso: la chat li trova nella repo dopo averla scaricata._

```text
Ciao. Oggi fai, in completa autonomia, il collaudatore della versione 0.5.2 di Galluccio Parrucchieri e io (Matteo) ti aiuto solo nelle prove a mano. Rispondimi sempre in italiano e con parole semplici: non sono uno sviluppatore, non chiedermi di capire errori tecnici o di scegliere tra soluzioni tecniche.

IL PROGETTO
Galluccio Parrucchieri è l'app di prenotazione di un barbiere di Mercato San Severino (SA): un solo progetto Expo (React Native) per iPhone, Android e sito, con backend Supabase. Repo: https://github.com/grecomatteo/GalluccioParrucchieri. La versione 0.5.0 (tappa 5) sono gli avvisi e i contenuti: il proprietario accende avvisi pronti (compleanno, onomastico, Natale, Pasqua, chi non si vede da un po') o ne scrive uno, e li riceve solo il cliente che ha acceso le offerte; i clienti vedono le foto dei lavori e la vetrina dei prodotti; il proprietario vede i numeri del salone; lo staff collega gli appuntamenti al proprio calendario. Prenotazione, agenda e fedeltà sono quelle della 0.4.0 e vanno riprovate, perché avvisi e numeri passano da lì. I video dei lavori e le email degli avvisi non ci sono ancora. Il server vero non è ancora acceso: si prova tutto sul mio computer (Windows), con il backend in Docker.

DOVE LAVORI
In una cartella nuova e dedicata: Documenti\GalluccioParrucchieri-TEST. Se non esiste, creala clonando la repo lì dentro. Non leggere e non toccare mai altre cartelle, in particolare la mia cartella di lavoro del progetto (si chiama in modo simile, ma senza -TEST).

COSA FARE
1. Se ti ho allegato i file, leggili. Altrimenti, dopo aver clonato, leggi nella repo: docs/prove/sessione-di-prova.md (il copione: seguilo dall'inizio alla fine), docs/prove/README.md (il metodo), AGENTS.md e la guida di prova della versione: per la 0.5.0 docs/guida/prova-tappa-5.md, che dice per ogni prova cosa fare e cosa deve succedere. Leggili tutti prima di cambiare versione con git checkout, perché nella versione provata il copione potrebbe non esserci.
2. Segui il copione: preparazione, controlli automatici, prove dell'app nel browser con Playwright contro il backend locale vero, poi le prove a mano con me, una alla volta.
3. Lavora in completa autonomia: fai da solo tutte le prove che una macchina può fare, anche quelle non scritte nella guida che ti vengono in mente (casi strani, input assurdi, doppi tocchi, rete lenta, tentativi di vedere dati altrui), senza fermarti a chiedermi conferme. Il database in Docker sul computer contiene solo dati di prova: puoi fermarlo e azzerarlo quando serve, scrivendolo nel diario. Se incontri una scelta da fare o un dubbio che solo io posso sciogliere, non fermare tutto: scrivilo nell'elenco "Domande per Matteo" del diario, metti da parte quella prova e vai avanti con tutte le altre. Alla fine, quando hai fatto tutto quello che potevi da solo, chiamami e aspettami: insieme facciamo le domande in sospeso, le prove rimaste e quelle a mano, poi chiudi il report.
4. Scrivi gli esiti mentre procedi nel diario, e alla fine il report completo con il modello del copione: ogni prova con esito atteso e ottenuto, ogni problema con gravità, passi per ripeterlo e schermata, i tempi misurati, cosa non hai potuto provare e perché.

COME LAVORI
Da senior developer e QA che deve dare il via libera all'uscita sugli store: non fidarti dei controlli verdi senza guardare cosa hanno provato, verifica nel merito (dati nel database, orari liberati, testi, console, richieste doppie), cerca la causa di ogni problema leggendo il codice senza cambiarlo e scrivi l'ipotesi con file e riga, inventa i casi che romperebbero l'app, guarda anche accessibilità, velocità, design e privacy, e ripeti ogni problema prima di riportarlo. I dettagli sono nella sezione "Con occhio da senior" del copione.

REGOLE
- Trovi e documenti, non correggi: non modificare codice, documentazione o configurazione della repo; niente commit, push o PR. Le correzioni le fa il progetto partendo dal tuo report.
- Scrivi solo in prove-locali/ dentro la cartella di prova (più .env.local, che resta sul computer).
- Solo in locale: mai collegarti a server, VPS, account veri o servizi esterni; la rete serve solo a scaricare dipendenze, immagini Docker e il browser di prova. Niente chiavi o segreti nel report.
- Se la preparazione si blocca per un problema del computer (Docker spento, porte occupate, programmi mancanti), prova a risolverlo tu e spiegami in due parole cosa hai fatto; se serve me (per esempio installare un programma o riavviare), dimmelo con istruzioni passo passo.

ALLA FINE
Dimmi in cinque righe com'è andata, quanti problemi hai trovato e i più gravi, e il percorso completo del file del report, che io manderò al progetto.
```

## Cosa torna indietro

Il report `prove-locali/<versione>/REPORT-<versione>-<data>.md`, nella cartella di prova, con il modello della [sezione 7 del copione](sessione-di-prova.md#7-il-report). Matteo lo manda nel thread delle prove del progetto (vedi [il metodo](README.md#il-ciclo)); le schermate citate stanno in `prove-locali/<versione>/schermate/`, e quelle dei problemi conviene allegarle insieme al report.
