# Decisioni aperte

Ogni punto ancora da decidere, con da dove viene, le opzioni e lo stato. Regole:

- Una voce per punto, con un codice stabile (`<origine>-<numero>`, es. `F0-01`).
- Ogni thread aggiunge o modifica solo le proprie voci; non si riscrivono righe condivise.
- Quando un punto si chiude, lo stato diventa **Deciso** con la scelta e dove è scritta (ADR, specifica, PR). La voce resta, per memoria.

Stati: **Aperto** · **In corso** · **Deciso** · **Annullato**.

---

## Dal documento di progetto dello stack (9/12/2026)

### ST-01 · Animazione del logo

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** Rive · 3D reale · animazione pre-renderizzata.
- **Stato:** Aperto. Si decide dopo aver visto il logo, misurando peso e fluidità.

### ST-02 · Tecnica della carta fedeltà 3D in app

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** legata alla scelta di ST-01 (three.js con expo-gl, Rive, Skia).
- **Stato:** Deciso (tecnico, 23/12/2026, [specifica della tappa 4](spec/tappa-4-fedelta.md)): nessun motore 3D. Reanimated e Gesture Handler con trasformazioni e opacità di `View`, come l'apertura ([ADR 0004](adr/0004-animazioni-dell-apertura.md)). Vedi T4-08.

### ST-03 · QR della carta fedeltà

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** confermare che serve solo al riscatto dello sconto e chi lo inquadra (proprietario o barbiere).
- **Stato:** Deciso (23/12/2026, [specifica della tappa 4](spec/tappa-4-fedelta.md)): il QR serve solo a usare il premio e lo leggono barbiere e proprietario (tabella dei permessi dei requisiti). Vedi T4-05.

### ST-04 · Wallet Apple e Google

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** quali dati mostra la carta e in quale tappa entra.
- **Stato:** Aperto.

### ST-05 · Fornitore e taglia della VPS

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** configurazione consigliata da Supabase (8 GB RAM, 4 core, 80 GB SSD) presso un fornitore UE.
- **Stato:** Aperto, ripreso da VPS-01: si decide all'inizio della fase 3 della [tappa 6](piano/tappa-6-pubblicazione.md).

### ST-06 · Fornitore delle email e dominio del salone

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** servizio SMTP esterno collegato a Supabase, con dominio del salone.
- **Stato:** Aperto.

### ST-07 · Intestazione degli account Apple e Google

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** al salone · a Matteo.
- **Stato:** Deciso da Matteo (28/12/2026): al salone. La forma (Luigi come persona o l'azienda) dipende dal tipo di azienda, ancora da sapere: [specifica della tappa 6](spec/tappa-6-pubblicazione.md#account-degli-store). Si aprono solo dopo il controllo di App Store, Google Play e GDPR.

### ST-08 · Disdetta, mancata presentazione e sconto fedeltà

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** arrivano con i requisiti.
- **Stato:** Deciso: disdetta in F1-04, sconto in F1-05 e T4-01, mancata presentazione in F1-06.

### ST-09 · Privacy policy, termini e consenso per le comunicazioni promozionali

- **Origine:** documento dello stack, punti aperti.
- **Opzioni:** da scrivere prima della pubblicazione sugli store.
- **Stato:** Aperto. **Chi conferma (Matteo, 28/12/2026):** il salone non ha un consulente per la privacy. Informativa, termini e documenti li verifichiamo noi sulle fonti ufficiali, con una revisione critica in due giri, e li firma Luigi come titolare. Risposte, fonti e punti non risolti: [privacy e store](guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli). Da tenere nel testo definitivo dei termini: il limite giornaliero conta prenotazioni, spostamenti **e disdette** del cliente (5 prenotazioni e 5 disdette fanno 10); il testo provvisorio lo dice dalla 0.3.1 (report di prova 0.3.0, P10).

---

## Fase 0 (setup della repo)

### F0-01 · Protezione di `main` e impostazioni di merge

- **Origine:** Fase 0. L'agente non può cambiare le impostazioni della repo su GitHub.
- **Opzioni:** Matteo importa il ruleset `.github/rulesets/main.json` e imposta solo squash merge con cancellazione dei branch (passi nel README, sezione "Configurazione di GitHub").
- **Stato:** Deciso: ruleset "Protezione main" attivo dal 9/12/2026 (PR obbligatoria, solo squash, CI ok e Nessuna attribuzione obbligatori, branch aggiornato, niente push forzati né cancellazioni); cancellazione automatica dei branch attiva.

### F0-02 · Installazione di Renovate

- **Origine:** Fase 0. Renovate funziona solo con la sua app GitHub installata sulla repo.
- **Opzioni:** app Mend Renovate (gratuita) limitata a questa repo.
- **Stato:** Deciso: app installata il 9/12/2026, Dependency Dashboard aperta (issue #3). Dal 24/12/2026 tocca le PR solo il lunedì mattina, e apre quelle maggiori e dell'SDK Expo solo su richiesta dalla dashboard ([perché](flusso-git.md#dipendenze-renovate)). Le correzioni di sicurezza arrivano subito, cercate nell'archivio OSV: gli avvisi Dependabot sulla repo sono spenti, quindi prima non arrivavano.

### F0-03 · Vulnerabilità nelle dipendenze

- **Origine:** `npm audit` sullo scaffold Expo SDK 58.
- **Opzioni:** `glob` e `minimatch` dentro gli strumenti di Expo e Jest, usati solo in sviluppo e build, non nell'app. Correggerle a mano vorrebbe dire forzare versioni non supportate dall'SDK. La CI blocca le vulnerabilità alte nelle dipendenze di produzione; le altre si risolvono con gli aggiornamenti di Expo e Jest.
- **Stato:** Deciso: monitorate, nessuna azione manuale. Il 23/12/2026 sono usciti avvisi di gravità alta su `domutils` (arriva con `react-native-svg`) e `plist` (arriva con gli strumenti di Expo): quel giorno le versioni corrette erano incompatibili con quelle richieste. Controllato sui pacchetti esportati per il sito e per Android: quel codice non c'è (`domutils` serve solo a `react-native-svg/css`, che non usiamo; `plist` solo a costruire l'app). Si aspettavano gli aggiornamenti di Expo e di `react-native-svg`, e intanto `npm audit` fermava le PR che cambiano le dipendenze, comprese quelle di Renovate. **Aggiornato il 24/12/2026:** `domutils` 4.1.2 è corretto, ma `react-native-svg` chiede ancora `css-select` 5. In `package.json`, `overrides` gli dà `css-select` 7.0.0, che porta `domutils` e `css-what` corretti: `npm audit --omit=dev --audit-level=high` torna verde, e `react-native-svg/css`, provato a parte anche se non lo usiamo, applica gli stili come prima. `plist` non risulta più tra gli avvisi. L'override si toglie quando `react-native-svg` chiede da solo una versione corretta. Nella stessa PR i pacchetti dell'SDK Expo sono allineati (`expo` 58.1.5, `react-native-worklets` 0.13.3), perché `expo-doctor` ferma le PR sulle dipendenze come `npm audit`. **Eccezione del 25/12/2026, decisa da Matteo:** solo per queste versioni (8 pacchetti diretti e gli 11 di Expo che portano con sé) non si sono aspettati fino in fondo i 3 giorni di `minimumReleaseAge` (mancavano 4 ore). La regola non cambia; `noxcturnal`, uscito il 23/12, resta alla versione del 15/12. **Il 28/12/2026** è uscito un avviso di gravità alta su `node-forge`, che arriva con gli strumenti di Expo e non è nell'app: nel lockfile passa da 1.4.5 a 1.5.0, la prima versione corretta, che Expo accetta già (`^1.4.0`). È una correzione di sicurezza, quindi non aspetta i 3 giorni.

### F0-04 · Gestore dei pacchetti

- **Origine:** Fase 0.
- **Opzioni:** npm · pnpm · bun.
- **Stato:** Deciso: npm, il predefinito di Expo ed EAS, con lockfile committato e `npm ci` in CI. Gli aggiornamenti passano da Renovate con un'attesa minima di 3 giorni dall'uscita.

### F0-05 · Riga di attribuzione aggiunta alle descrizioni delle PR

- **Origine:** Fase 0. L'integrazione GitHub usata dagli agenti aggiunge sempre una riga "Generated by …" in fondo alla descrizione delle PR, e non si può togliere via API.
- **Opzioni:** tollerarla solo nella descrizione · toglierla a mano a ogni PR · descrizioni vuote.
- **Stato:** Deciso da Matteo (9/12/2026): si tollera solo quella riga, identica e in fondo alla descrizione. Commit, titoli, branch e la storia di `main` restano senza attribuzioni: il messaggio del commit di squash si scrive a mano, senza la descrizione.

---

## Fase 1 (requisiti e design)

### F1-01 · Font del testo

- **Origine:** Fase 1, anteprime del design.
- **Opzioni:** Barlow · Inter · Manrope, confrontati sulle stesse schermate.
- **Stato:** Deciso da Matteo (9/12/2026): Barlow per il testo, Saira Semi Condensed 900 per i titoli. Scritto in `DESIGN.md`, sezione "Tipografia". Il font è una voce sola dei token, quindi si può cambiare in seguito senza rifare le schermate.

### F1-02 · Tono dell'oro

- **Origine:** Fase 1. L'oro del logo (`#C59732`) sullo schermo risulta spento.
- **Opzioni:** `#DDAA2B` · `#EBB526` · `#F7C32E`.
- **Stato:** Deciso (10/12/2026): `#EBB526`, approvato da Matteo sulla terza versione delle anteprime. Anche il logo nell'app usa questo oro. Scritto in `DESIGN.md`, sezioni "Colori" e "Logo".

### F1-03 · Acconto alla prenotazione

- **Origine:** Fase 1, requisiti.
- **Opzioni:** acconto online · nessun acconto.
- **Stato:** Deciso da Matteo (9/12/2026): nessun acconto, si paga in salone.

### F1-04 · Limite per disdire o spostare dall'app

- **Origine:** Fase 1, requisiti. Riprende la parte sulla disdetta di ST-08.
- **Opzioni:** un numero di ore prima dell'appuntamento, impostabile dal gestionale. Proposta: 3 ore; oltre il limite l'app mostra i pulsanti per chiamare o scrivere al salone.
- **Stato:** Deciso da Matteo (10/12/2026): 3 ore, modificabile dal gestionale (`impostazioni_salone`). Il valore definitivo si rivede più avanti senza toccare l'app.

### F1-05 · Premio della carta fedeltà

- **Origine:** Fase 1, requisiti. Riprende la parte sullo sconto di ST-08.
- **Opzioni:** quale premio e dopo quanti tagli, impostabili dal gestionale.
- **Stato:** Deciso da Matteo (10/12/2026): dopo 10 tagli, 20% di sconto su un prodotto del salone, non sul taglio. Numero di tagli, percentuale e testo del premio restano impostabili dal gestionale.

### F1-06 · Mancate presentazioni ripetute

- **Origine:** Fase 1, requisiti. Riprende la parte sulla mancata presentazione di ST-08.
- **Opzioni:** nessun blocco, il salone lo vede nella scheda del cliente · blocco delle prenotazioni dall'app dopo un certo numero.
- **Stato:** Aperto. Risponde Luigi. Proposta: nessun blocco automatico.

### F1-07 · Accesso dei barbieri al gestionale

- **Origine:** Fase 1, requisiti.
- **Opzioni:** solo il proprietario · il proprietario vede e cambia tutto, ogni barbiere vede il proprio calendario · tutti vedono tutti gli appuntamenti.
- **Stato:** Deciso da Matteo (10/12/2026): Luigi e ogni barbiere hanno un proprio accesso e vedono tutti gli appuntamenti. Proposta non contestata per il resto: i barbieri inseriscono, spostano e annullano appuntamenti e confermano la fine giornata; solo il proprietario cambia servizi, prezzi, orari, chiusure, avvisi, foto, vetrina e accessi. Oggi nel database il barbiere legge solo i propri appuntamenti: va allineato (specifica, sezione "Chi può fare cosa").

### F1-08 · Sincronizzazione con i calendari del telefono

- **Origine:** Fase 1, richiesta di Matteo.
- **Opzioni:** un collegamento in sola lettura per barbiere, che Google Calendar e Apple Calendar aggiornano da soli · sincronizzazione nei due sensi.
- **Stato:** In corso. Entra nella specifica con la prima opzione; chi la usa (solo il proprietario o ogni barbiere) lo dice Luigi.

### F1-09 · Incassi e statistiche nel gestionale

- **Origine:** Fase 1, requisiti.
- **Opzioni:** incassi e statistiche · solo statistiche · niente.
- **Stato:** Deciso da Matteo (10/12/2026): niente incassi. Restano i "numeri del salone" senza importi: appuntamenti, clienti nuovi, non venuti, carte completate, per giorno e per servizio (per barbiere fino al 30/12/2026, T5-10).

### F1-10 · Dati veri del salone

- **Origine:** Fase 1. Le anteprime usano segnaposto.
- **Opzioni:** servono indirizzo, telefono, WhatsApp e profili social; orari, giorno di chiusura e pause; nomi, foto e specialità dei barbieri; servizi con durata e prezzo e chi li fa.
- **Stato:** Aperto. Matteo li fornisce più avanti, prima della pubblicazione (10/12/2026); entrano nel database dal gestionale, non nel codice.

### F1-11 · Voci del menu del cliente

- **Origine:** Fase 1, terza versione delle anteprime. "Tagli" nel menu si confondeva con "farsi tagliare i capelli" e il profilo era raggiungibile da due punti.
- **Opzioni:** Home, Prenota, Carta, Profilo, con la sola campanella in alto · Home, Prenota, Appuntamenti, Carta, con il profilo in alto a destra.
- **Stato:** Deciso (10/12/2026): la prima. La galleria si chiama "I nostri lavori" e si apre dalla Home; gli appuntamenti si aprono dalla card in Home e dal Profilo. Scritto in `DESIGN.md`, componente "Barra del menu".

### F1-12 · Consenso a auguri e sconti

- **Origine:** Fase 1. Matteo voleva auguri e sconti non disattivabili, con casella obbligatoria in registrazione. Riprende ST-09.
- **Opzioni:** consenso obbligatorio e non revocabile · consenso facoltativo e revocabile.
- **Stato:** Deciso (10/12/2026): la seconda, perché la prima non è ammessa. La regola 4.5.4 di App Store vieta le notifiche promozionali senza un sì esplicito e senza un modo per disattivarle; il GDPR vieta di legare il consenso promozionale alla registrazione. In pratica: gli avvisi sull'appuntamento (conferma, spostamento o annullamento da parte del salone) arrivano sempre, anche per email, e non si spengono; i promemoria si possono spegnere; auguri e sconti hanno una casella facoltativa in registrazione, non preselezionata, e un solo interruttore nel profilo.

### F1-13 · Chiusura di uno o più giorni con avviso ai clienti

- **Origine:** Fase 1, richiesta di Matteo (10/12/2026): se un barbiere si ammala, chiudere i giorni e avvisare chi aveva prenotato.
- **Opzioni:** annullare gli appuntamenti e avvisare i clienti con l'invito a riprenotare · proporre un altro barbiere · solo elenco dei clienti da chiamare.
- **Stato:** Deciso (T3-02, Matteo 13/12/2026): annulla e avvisa, con l'elenco di chi non ha riprenotato. Database fatto nella migrazione 0035 (`chiudi_e_annulla`, anteprima, riepilogo, riapertura); le schermate del gestionale arrivano con la loro PR della tappa 3.

### F1-14 · Conferma di fine giornata: chi e fino a quando

- **Origine:** Fase 1, richiesta di Matteo (10/12/2026): poter confermare anche dopo qualche giorno.
- **Opzioni:** quanti giorni a ritroso · chi riceve il promemoria.
- **Stato:** In corso. Proposta in specifica: si conferma fino a 7 giorni dopo (valore impostabile); il promemoria arriva al proprietario, e ogni barbiere può confermare i propri appuntamenti. Il limite lo conferma Luigi. Regole di dettaglio nella [specifica della tappa 4](spec/tappa-4-fedelta.md): l'ultimo giorno utile è compreso, oltre il limite interviene solo il proprietario, un appuntamento alla volta.

### F1-15 · Foto e video dei lavori caricati dal telefono

- **Origine:** Fase 1, richiesta di Matteo (10/12/2026): aggiungere foto, video e prodotti in vetrina direttamente dall'app.
- **Opzioni:** solo foto · foto e video brevi; con o senza registrazione del permesso del cliente ritratto.
- **Stato:** In corso. Proposta in specifica: foto e video fino a 30 secondi, scattati o scelti dalla galleria; al caricamento si segna che il cliente è d'accordo a comparire (lo chiede il GDPR). Durata dei video e abitudini del salone le dice Luigi.

### F1-16 · Appuntamento per chi non ha l'app

- **Origine:** Fase 1, richiesta di Matteo (10/12/2026), pensando ai clienti anziani.
- **Opzioni:** due modalità separate · un solo campo che suggerisce i clienti e accetta un nome nuovo.
- **Stato:** Deciso da Matteo (10/12/2026): un solo campo. Mentre si scrive escono i clienti registrati; se non c'è, si usa il nome scritto (nome e cognome, telefono facoltativo). Proposta non contestata: se poi quella persona si registra, il salone la collega al suo account dalla scheda cliente e lei ritrova i suoi tagli.

### F1-17 · Movimento del logo e della carta fedeltà

- **Origine:** Fase 1. Dà una forma a ST-01 e ST-02, che restano aperte per la scelta della tecnica.
- **Opzioni:** carta fedeltà: oro pieno · nera lucida · biglietto timbrato. Movimento: prototipo in `design/prototipi/movimento/`.
- **Stato:** Deciso da Matteo (10/12/2026). Carta: oro pieno, movimento approvato ("mi piace tantissimo"). Apertura: animazione approvata, a patto che attorno al logo non si veda nessun riquadro e che il riflesso resti dentro le forme del logo; come caricamento ha scelto le forbici che tagliano il tratteggio, scartando il palo del barbiere e il solo logo che pulsa. I tempi si possono ancora ritoccare quando l'animazione gira su un telefono vero. Indicazione per il piano: entrambe le animazioni si reggono su trasformazioni 2D e 3D semplici di elementi vettoriali, quindi non richiedono un motore 3D; la tecnica si sceglie nel piano con la documentazione di Expo alla mano.

---

## Fondamenta del backend

### BE-01 · Convenzioni Docker della VPS

- **Origine:** fondamenta del backend, richiesta di Matteo (10/12/2026): tutto dockerizzato, come gli altri servizi già sulla VPS.
- **Opzioni:** reverse proxy, rete Docker, organizzazione dei compose, porte, firewall, Tailscale/Funnel, segreti, backup, monitoraggio, SMTP e deploy da allineare a quelli esistenti. Domande in `/mnt/project-files/vps/domande-per-la-chat-vps.md` (cartella condivisa del progetto).
- **Stato:** Deciso (10/12/2026): risposte della VPS ricevute e riviste in modo critico (report in `/mnt/project-files/vps/revisione-risposte-vps.md`). Ingresso solo da Cloudflare Tunnel con regole per percorso, nessuna porta, Supabase ridotto dentro un budget di 1 core e 2,5 GiB, segreti in `/etc/galluccio/secrets/`, backup e ripristino propri: [ADR 0003](adr/0003-ingresso-con-tunnel-e-supabase-ridotto.md) e [messa in produzione](guida/produzione.md). Il compose (`infra/`) è portabile: vale per la VPS di prova e per quella di produzione (VPS-01). Installazione sulla VPS ancora da fare, con il sì di Matteo.

### BE-02 · Dove stanno i ruoli dello staff

- **Origine:** fondamenta del backend.
- **Opzioni:** tabella `ruoli_utente` letta dalle policy · claim nel token con un hook di Auth.
- **Stato:** Deciso: tabella, con funzioni nello schema `private`. Motivi e via di passaggio all'hook in [ADR 0002](adr/0002-backend-in-docker-permessi-nel-database.md).

### BE-03 · Regole della prenotazione nel database

- **Origine:** fondamenta del backend, dai requisiti.
- **Opzioni:** valori modificabili dal gestionale nella tabella `impostazioni_salone`.
- **Stato:** In corso. Usati per ora i valori proposti: limite per disdire 3 ore (F1-04, risponde Luigi), orari ogni 15 minuti, prenotazioni fino a 60 giorni avanti, un solo appuntamento futuro per servizio per cliente, mai due appuntamenti sovrapposti dello stesso cliente (regola fissa nel database, dalla revisione delle fondamenta). Si cambiano senza aggiornare l'app. Premio della carta (F1-05) e mancate presentazioni (F1-06) entrano con la tappa della fedeltà; oggi lo stato `mancato` esiste già.

### BE-04 · Credenziali di Google e Apple, revoca del token Apple

- **Origine:** fondamenta del backend, login.
- **Opzioni:** il codice per Google e Apple è pronto ma spento; servono gli account sviluppatore (intestazione: ST-07), le credenziali e il bundle identifier dell'app. Con Apple, all'eliminazione dell'account va revocato il token presso Apple con una funzione server.
- **Stato:** Aperto. Passi in [`guida/accesso.md`](guida/accesso.md). Si chiude quando gli account esistono. La revoca del token Apple è pronta e provata con un Apple finto (T6-05, migrazione 0102): la fa il postino, non una funzione server.

---

## Revisione della VPS (10/12/2026)

### VPS-01 · Dove va la produzione

- **Origine:** revisione delle risposte della VPS. mgvps (Oracle, piano gratuito, arm64, Francoforte) ospita già Feedway e iduefratelli in produzione, e Oracle può riprendersi le istanze gratuite poco usate. Riprende ST-05.
- **Opzioni:** mgvps solo per le prove e produzione su una VPS separata (proposta: Hetzner CAX11 arm64, 2 vCPU e 4 GB, circa 6,49 €/mese, ingrandibile) · tutto su mgvps · Supabase Cloud a Francoforte (circa 25 $/mese).
- **Stato:** Aperto. Decide Matteo più avanti; il compose funziona uguale ovunque. Le misure dicono che bastano 1,2 GiB al picco, quindi la raccomandazione di 8 GB e 4 core di ST-05 non serve più.

### VPS-02 · Fornitore delle email

- **Origine:** revisione delle risposte della VPS: non c'è un SMTP condiviso, la porta 25 è chiusa e la 587 aperta. Riprende ST-06.
- **Opzioni:** Brevo (300 al giorno gratis, ma con "Sent with Brevo" in ogni email) · Sweego (100 al giorno gratis senza logo, 10 €/mese per 20.000, già usato da Feedway, dati in Francia) · Mailjet (200 al giorno, con logo) · Amazon SES (a consumo, fuori UE come società). Confronto nel report della revisione.
- **Stato:** Deciso da Matteo (10/12/2026): **Sweego**, mittente sul `.it` del salone (VPS-04). Piano gratuito con 20 email di Auth all'ora; se all'apertura non bastano, un mese di piano a pagamento. Chi entra con Google o Apple non riceve email di conferma. Impostazioni in [produzione](guida/produzione.md#email-sweego). Restano da fare, quando c'è il dominio: record DNS, credenziali, registrazione del mittente presso Apple. I testi italiani con il codice sono collegati dal 29/12/2026 e li dà il gateway interno, non il sito ([perché](guida/produzione.md#testi-delle-email-di-auth)). I promemoria degli appuntamenti si pensano come notifiche push, così le email restano poche.

### VPS-03 · Dove vanno backup e foto

- **Origine:** revisione delle risposte della VPS: il backup di mgvps va su Google Drive (15 GB condivisi, nessuna garanzia UE, nessun contratto GDPR con un account personale).
- **Opzioni:** storage S3 in UE (proposta: Hetzner Object Storage, circa 6,49 €/mese con 1 TB) · Google Drive attuale.
- **Stato:** Aperto. Si decide insieme a VPS-01. Il nostro backup (`infra/scripts/backup.sh`) è già pronto e provato; cambia solo dove viene copiato.

### VPS-04 · Dominio

- **Origine:** revisione delle risposte della VPS: serve per API, sito, email, login con Apple e link dell'app. Riprende la parte sul dominio di ST-06.
- **Opzioni:** un `.it` del salone · un sottodominio di un dominio di Matteo.
- **Stato:** Deciso da Matteo (10/12/2026): un `.it` del salone, usato anche come mittente delle email. Si registra presso un registrar italiano o europeo (Cloudflare non vende i `.it`) con i DNS su Cloudflare. Nome esatto e intestazione (ST-07) da definire.

---

## Tappa 1 (fondamenta e aspetto)

### VPS-05 · Account eliminati e ripristino dei backup

- **Origine:** controllo GDPR della produzione (regola di Matteo del 10/12/2026). Se si ripristina un backup, tornano anche gli account che i clienti hanno eliminato dopo quel backup: il loro diritto alla cancellazione (art. 17) verrebbe annullato senza che nessuno se ne accorga.
- **Opzioni:** elenco minimo degli id eliminati (solo id e data, nello schema `private`, conservato quanto i backup), che `ripristina.sh` usa per cancellarli di nuovo · procedura a mano: dopo un ripristino si chiede a chi ha eliminato l'account di recente · nessuna misura.
- **Stato:** Deciso (10/12/2026) e fatto: la prima. La seconda dipende dalla memoria di qualcuno, la terza non rispetta il GDPR. Migrazione 0016 (`private.account_eliminati`, riempita da un trigger su `auth.users`), `account_eliminati.csv` in ogni backup, nuova eliminazione in `ripristina.sh` nella stessa transazione del caricamento ([backend](guida/backend.md#account-eliminati-privateaccount_eliminati-migrazione-0016), [produzione](guida/produzione.md#backup-e-ripristino)). L'elenco si tiene 90 giorni, almeno quanto la copia di backup più vecchia. Limite: se la macchina va persa, le eliminazioni dopo l'ultimo backup si perdono con gli altri dati di quel periodo e si rifanno a mano. L'elenco va citato nell'informativa (ST-09): id e data dell'eliminazione, per 90 giorni, per rispettare la cancellazione anche dopo un ripristino.

### T1-01 · Mappa in fondo alla Home

- **Origine:** specifica della tappa 1. Una mappa disegnata nell'app chiede un servizio di mappe (Apple Maps su iPhone, Google Maps su Android con una chiave, altro sul sito), e oggi l'indirizzo è un segnaposto (F1-10).
- **Opzioni:** card con indirizzo e pulsante "Indicazioni" che apre l'app delle mappe · mappa disegnata subito con `expo-maps` · immagine statica della mappa.
- **Stato:** In corso. Nella tappa 1 la card con indirizzo e "Indicazioni"; la mappa disegnata si sceglie nella tappa 6, quando arriva l'indirizzo vero. Proposta della [specifica della tappa 6](spec/tappa-6-pubblicazione.md#dentro-e-fuori): restare così, senza un fornitore di mappe in più. È un cambio visibile rispetto alla schermata 7: prima del merge della Home, Matteo vede il prima e dopo (regola 5).

### T1-02 · Come Matteo prova la tappa

- **Origine:** piano della tappa 1, PR 17 (era la 13 prima della revisione del piano). Ogni tappa è una versione da provare sul telefono.
- **Opzioni:** build Android installabile con EAS (profilo `preview`, nessun account store) e sito di prova · Expo Go con il computer di Matteo acceso · TestFlight (serve l'account Apple, ST-07).
- **Stato:** In corso. Proposta: build Android con EAS e sito di prova, entrambi collegati al backend di prova su mgvps; iPhone con TestFlight appena c'è l'account Apple, e intanto i simulatori iOS di EAS (non serve l'account Apple). Expo Go non basta più (font inclusi, moduli nativi): durante lo sviluppo si usano build di sviluppo. Servono il sì di Matteo all'installazione del backend di prova, il fornitore email (VPS-02) con il dominio verificato per ricevere il codice di registrazione e il nome del dominio `.it` (VPS-04), da cui nascono gli identificativi dell'app (`android.package`, `ios.bundleIdentifier`), che dopo la pubblicazione non si cambiano più. Il sito di prova non ha ancora dove girare: il tunnel lascia passare solo l'API; la PR 17 lo prepara d'accordo con il thread della VPS. **Aggiornamento dell'11/12/2026 (chiusura della 0.1.0):** Matteo ha rimandato dominio, backup e prova del logo su Android per andare avanti; la PR 17 passa alla prima versione che avrà il server acceso. Intanto la 0.1.0 si prova con il backend sul computer, sul sito o con Expo Go sulla stessa rete Wi-Fi (Expo Go mostra i font del telefono invece di Saira e Barlow, che nell'app vera sono incorporati): [guida di prova](guida/prova-tappa-1.md). Su iPhone senza Mac l'app installata passa solo da TestFlight, quindi dall'Apple Developer Program (ST-07).

### T1-03 · Tecnica dell'apertura animata

- **Origine:** piano della tappa 1. Riprende ST-01 (che resta aperta finché questa non si chiude) e anticipa ST-02.
- **Opzioni:** logo vettoriale con `react-native-svg` animato da Reanimated · Skia · Rive o Lottie.
- **Stato:** Deciso (10/12/2026, aggiornato l'11/12, [ADR 0004](adr/0004-animazioni-dell-apertura.md)): `react-native-svg` e Reanimated **a strati**: pezzi del logo fermi, si muovono solo le View che li contengono; riflesso con bande che ritagliano una copia chiara del logo. Sull'emulatore Android con GPU (PC di Matteo) la prima versione, con i tracciati animati, andava a metà della misura di base (23 fotogrammi al secondo contro 56); quella a strati va da 48 a 57, la breve (sostituita il 12/12 dalla media, con le forbici a ogni riapertura) a 59–60. Sul sito 60 anche con il processore rallentato 4 volte. Costruita nella PR dell'apertura ([guida](guida/apertura.md)). Resta aperta la **conferma su un telefono Android vero**, anche economico: sotto soglia, Skia sui telefoni. La carta fedeltà (tappa 4) userà Reanimated e Gesture Handler con trasformazioni 3D, decisione da confermare nella sua specifica.

### T1-04 · Icona dell'app

- **Origine:** revisione del piano della tappa 1. Icona, icona adattiva Android, splash e favicon sono ancora quelli predefiniti di Expo; la build di prova di Matteo li mostrerebbe. `DESIGN.md` vuole sempre il logo completo, che a 48 pixel non si legge.
- **Opzioni:** forbici oro su nero, eccezione alla regola del logo completo solo per icona e favicon · logo completo ridotto su nero · decidere nella tappa 6 e tenere l'icona di Expo fino ad allora.
- **Stato:** Deciso da Matteo (10/12/2026): logo completo su nero, come vuole la regola di `DESIGN.md`; nessuna eccezione. Lo fa la PR del logo (PR 6), con anteprima prima/dopo. Il logo sta dentro la zona sicura dell'icona adattiva di Android (il cerchio centrale, circa due terzi del lato), così nessun telefono lo taglia. Fatto nella PR 6: icona di iPhone, icona adattiva e monocroma di Android e favicon generate dal file SVG con `npm run icone`; nell'icona di iPhone e nella favicon, che il sistema non ritaglia in forme diverse, il logo è più grande ma tiene lo spazio libero di un quarto della sua altezza chiesto da `DESIGN.md`.

### T1-05 · Menu del cliente su schermo medio e largo

- **Origine:** revisione del piano della tappa 1. `DESIGN.md` diceva "nessuna barra fissa" sullo schermo medio e "barra laterale" su quello largo; la specifica della tappa 1 tiene il cliente a una colonna centrata.
- **Opzioni:** barra del menu del cliente in basso a ogni larghezza, barra laterale solo per il gestionale · barra laterale anche per il cliente su schermo largo.
- **Stato:** Annullato (10/12/2026): sostituita da SW-01. Era stata costruita nella PR 8 (barra in basso a ogni larghezza, larga al massimo 560); dopo la domanda di Matteo su come si vede il sito da computer, SW-01 ha deciso la barra in alto da 900 punti. Fatto nella PR della barra in alto: sotto i 900 la barra resta in basso (token `larghezza.menu-in-basso`).

### T1-06 · Contenuto dello scarico dei dati

- **Origine:** revisione del piano della tappa 1. La specifica dava profilo, consenso e appuntamenti; il diritto di accesso e la portabilità (GDPR, articoli 15 e 20) riguardano tutti i dati personali dell'account.
- **Opzioni:** solo profilo e appuntamenti · tutti i dati personali (email, data dell'account, modi di accesso, profilo, consenso, appuntamenti con le note del salone).
- **Stato:** Deciso (10/12/2026): la seconda, perché la prima non rispetta il GDPR. Scarico per ogni account, solo dei propri dati; esclusi `creato_da` e i dati di altre persone. Il 10/12/2026 Matteo ha deciso di togliere del tutto le note sugli appuntamenti (migrazione 0015): non ci sono più né nel database né nello scarico. Scritto in `docs/spec/tappa-1-fondamenta.md`, "Migrazione 0014". Fatto nel database con la migrazione 0014 (`esporta_miei_dati()`, formato in `docs/guida/backend.md`): oltre alla lista sopra ci sono anche i dati arrivati da Google o Apple, le sessioni aperte (dispositivo e indirizzo IP), il registro degli accessi, i ruoli nel salone e, per un barbiere, la sua scheda: sono tutti dati personali che il backend tiene.

### T1-07 · Interlinea e testo grande nel tema

- **Origine:** PR del tema (tappa 1). Specifica e piano chiedevano un tema che calcolasse l'interlinea dalla scala del testo di sistema, temendo righe sovrapposte con il testo ingrandito.
- **Opzioni:** interlinea moltiplicata dal tema per la scala corrente · interlinea in punti fissa, lasciata scalare a React Native.
- **Stato:** Deciso (10/12/2026): la seconda. Nel codice di React Native 0.88 l'interlinea è convertita come la misura del testo (in "sp" su Android, con lo stesso moltiplicatore su iPhone) e rispetta lo stesso tetto `maxFontSizeMultiplier`: moltiplicarla nel tema la farebbe crescere due volte. Il tema dà quindi stili fissi (`tema.testo`, `propsTesto()`), con il tetto al 130% solo sui titoli grandi (`scala-massima` nei token). Con i componenti (PR 3) il `Titolo`, su Android, aggiunge sopra lo spazio per gli accenti delle maiuscole (È), che l'interlinea sotto 1 taglierebbe; resta da guardare su un telefono vero con la build di prova.

### T1-08 · Icone Phosphor nell'app

- **Origine:** piano della tappa 1, PR del tema: verificare `phosphor-react-native` prima di adottarlo.
- **Opzioni:** `phosphor-react-native` con import per singola icona · set locale di SVG Phosphor generato da uno script.
- **Stato:** Deciso (10/12/2026): `phosphor-react-native` 3.0.6. È solo JavaScript sopra `react-native-svg` (niente codice nativo, quindi nessun problema con la New Architecture), dichiara come peer `react: *` e funziona sul sito tramite `react-native-svg`. Le singole icone si importano da `phosphor-react-native/src/icons/<Nome>`, un percorso che il pacchetto espone apposta; i loro sorgenti passano il typecheck grazie a una piccola dichiarazione in `src/types/phosphor.d.ts` (aggiunge `className` alle props di `react-native-svg`; puntare i percorsi ai tipi compilati rompeva i test). Le 19 icone usate pesano circa 59 KB sul sito, senza il resto del set ([misura](guida/design-system.md#peso-sul-sito)).

### T1-09 · Marchi ufficiali di Apple, Google, WhatsApp e Instagram

- **Origine:** PR dei campi e dei pulsanti di accesso (tappa 1). `DESIGN.md` chiede il segno originale di ogni marchio, mai un'icona che gli somiglia, con fonte e regole d'uso in `assets/marchi/README.md`.
- **Opzioni:** scaricare i file dalle pagine ufficiali · farli caricare a Matteo.
- **Stato:** Deciso (10/12/2026): scaricati dalle pagine ufficiali, dopo che Matteo ha aperto la rete a quei siti. In `assets/marchi/` ci sono i PNG usati dall'app e gli SVG originali, con fonte e regole nel README. Due scelte vengono dalle regole dei proprietari: il pulsante di Google ha il filo grigio `#747775` (token `bordo-marchi`) e i glifi di WhatsApp e Instagram restano bianchi, non nel crema `testo` (vietato cambiarne il colore). `DESIGN.md` è aggiornato di conseguenza.

### T1-10 · Pulizia del registro degli accessi

- **Origine:** revisione della migrazione 0014 (scarico dei dati). Auth scrive una voce in `auth.audit_log_entries` a ogni accesso e a ogni rinnovo del token, con l'indirizzo IP, e la tabella non ha un indice sull'utente: lo scarico dei dati la legge tutta (con 200.000 voci resta sotto i 200 ms) e ogni voce è un dato personale conservato.
- **Opzioni:** tenere tutto · pulizia periodica delle voci più vecchie di 90 giorni (minimizzazione dei dati, GDPR) · spegnere il registro in Postgres e affidarsi ai log dei container.
- **Stato:** Deciso (10/12/2026): pulizia delle voci più vecchie di 90 giorni, ogni notte, con `infra/scripts/pulizia-registro.sh` e un timer di systemd sulla VPS ([produzione](guida/produzione.md#pulizia-del-registro-degli-accessi)). Tenere tutto non rispetta la limitazione della conservazione; spegnere il registro in Postgres toglierebbe allo scarico e alle indagini su un abuso l'unica traccia degli accessi. I 90 giorni vanno nell'informativa privacy (ST-09). Rinumerata da T1-09, sigla usata anche per i marchi di Google e Meta. Se un giorno si accende la verifica in due passaggi, lo scarico va esteso a `auth.mfa_factors`.

---

### T1-11 · Età minima per creare un account

- **Origine:** schermate dell'accesso (PR 10 del piano della tappa 1). La data di nascita non è obbligatoria, quindi oggi l'app non sa l'età di chi si registra. In Italia un minore può dare da solo il consenso ai servizi online da 14 anni (art. 2-quinquies del Codice privacy, che applica l'art. 8 del GDPR); sotto, serve un genitore. Conta per il consenso ad auguri e sconti; prenotare un taglio è un servizio richiesto, non un consenso.
- **Opzioni:** account da 14 anni, scritto nei termini e nell'informativa, senza controlli in app (consigliata: la data resta facoltativa e non si raccolgono dati in più) · come la prima, e in più se la data scritta dice meno di 14 anni la registrazione si ferma con un messaggio · nessun limite.
- **Stato:** Deciso (10/12/2026, Matteo): la prima, account da 14 anni scritto nei termini e nell'informativa, nessun controllo in app. **Per l'informativa e i termini (ST-09):** età minima per l'account e per il consenso a auguri e sconti; che la data di nascita è facoltativa e serve solo agli auguri. **Cambiata da Matteo il 28/12/2026** dopo la revisione della privacy, con la seconda: se la data scritta dice meno di 14 anni la registrazione si ferma e il profilo non la salva, perché il salone in quel caso lo sa e i suoi termini lo vietano. La data resta facoltativa e chi la lascia vuota passa. Fatto con la migrazione 0105.

### T1-12 · Home del visitatore sul telefono

- **Origine:** PR della Home. La specifica della tappa 1 dice "visitatore: saluto senza nome"; la decisione SW-02 fa della Home senza account la pagina pubblica ("Prenota il tuo taglio." con "Prenota"). Il sito è la stessa rotta e l'HTML statico che leggono Google e le anteprime dei link si genera alla larghezza del telefono.
- **Opzioni:** presentazione pubblica a ogni larghezza (stessa pagina che vede Google, un invito a prenotare anche sul telefono) · "Ciao" senza nome sul telefono e presentazione pubblica solo su schermo largo.
- **Stato:** In corso. Proposta: la prima, con anteprima prima e dopo per Matteo (regola 5).

### T1-13 · Indirizzo del sito per anteprima social e canonico

- **Origine:** PR della Home (SW-02). Open Graph vuole l'indirizzo assoluto dell'immagine 1200 × 630.
- **Opzioni:** variabile di build `EXPO_PUBLIC_SITO_URL` (solo `https`), impostata quando c'è il dominio · indirizzo scritto nel codice.
- **Stato:** Deciso (la prima): senza variabile la pagina ha titolo e descrizione ma niente immagine né indirizzo canonico. Si imposta con il dominio (VPS-04), nella PR della build di prova (17).

### T1-14 · Data di nascita, auguri e minori

- **Origine:** revisione critica di Home e profilo (M5). La data di nascita serve solo agli auguri di compleanno, che partono solo con il consenso "Auguri e sconti" (F1-12). Chiederla a chi ha gli auguri spenti vuol dire chiedere un dato senza uno scopo (GDPR, art. 5, minimizzazione). Il consenso al marketing va dato sapendo con quale mezzo arrivano i messaggi.
- **Opzioni:** card del compleanno solo con il consenso acceso · card a tutti, con il testo "serve solo per gli auguri, se li accendi".
- **Stato:** Deciso (10/12/2026): la prima. La riga del consenso dice il canale ("con una notifica o un'email", come i requisiti) e porta all'informativa; l'aiuto del campo dice "Serve solo per gli auguri, se li hai accesi nel profilo". **Per la tappa degli auguri:** escludere dagli auguri e dagli sconti i profili con una data di nascita sotto i 14 anni (età minima, art. 2-quinquies Codice privacy): l'app non chiede l'età, ma un dato noto non si ignora. La stessa frase sul canale va nella registrazione e nell'informativa (ST-09).

### T1-15 · Cancellazione dell'account senza app (Google Play)

- **Origine:** revisione critica di Home e profilo (compliance). Google Play chiede, oltre all'eliminazione in app, un indirizzo web da cui chiedere la cancellazione dell'account senza reinstallare l'app.
- **Opzioni:** il profilo del sito (`/profilo`, accesso ed "Elimina l'account") · una pagina con un modulo che scrive al salone.
- **Stato:** Deciso (10/12/2026): la prima, è la stessa funzione dell'app. L'indirizzo definitivo (dominio, VPS-04) va nella scheda di Google Play (Sicurezza dei dati) e nell'informativa. **Per l'informativa (ST-09):** dopo "Scarica i miei dati" il file può restare nella cache del telefono fino al prossimo scarico o alla prossima apertura dell'app; le foto dei barbieri sono pubbliche e serve il consenso scritto di ognuno alla pubblicazione.

### T1-16 · Registro degli errori dell'app

- **Origine:** revisione critica di Home e profilo (B5). Oggi un errore nell'app (lettura fallita, salvataggio rifiutato) diventa una frase per il cliente e non lascia traccia: i guasti non si vedono.
- **Opzioni:** nessun registro · registro locale solo in sviluppo · servizio di raccolta degli errori (per esempio Sentry o EAS Insights), con solo nome e codice dell'errore, mai dati personali né contenuti.
- **Stato:** Deciso (tecnico, 28/12/2026) con un registro nostro nel database, senza fornitori esterni: vedi T6-03.

### T1-17 · Email già registrata nella registrazione

- **Origine:** revisione critica di navigazione e accesso (`handoff/tappa-1/REVISIONE-accesso.md`). Alla registrazione con un'email già iscritta l'app dice "Questa email è già registrata"; il recupero password invece non rivela se un'email ha un account.
- **Opzioni:** lasciare il messaggio chiaro · far finta di aver mandato il codice anche per un'email già iscritta.
- **Stato:** Deciso (10/12/2026, revisione): la prima. Auth con la conferma via email risponde a `signUp` con un utente senza identità quando l'email esiste già, quindi chiunque chiami l'API lo scopre comunque: nasconderlo solo nell'app lascerebbe il cliente ad aspettare un codice che non arriva, senza proteggere nessuno. I limiti per indirizzo (Cloudflare e Auth, [produzione](guida/produzione.md)) frenano chi prova molte email.

### T1-18 · Dati della registrazione rimasti nei metadati dell'account

- **Origine:** revisione critica di navigazione e accesso. La registrazione passa nome, cognome, data di nascita e consenso nei metadati dell'account; il trigger li copia nel profilo, ma la copia in `auth.users.raw_user_meta_data` resta per sempre. Se il cliente poi cambia o cancella la data di nascita, o toglie il consenso, la copia vecchia resta (GDPR art. 5: esattezza e minimizzazione) e viaggia anche dentro ogni token di accesso (`user_metadata`). Oggi esce già nello scarico dei dati (`dati_di_registrazione`).
- **Opzioni:** svuotare i metadati della registrazione appena copiati nel profilo (migrazione, con prova su Auth vero che una nuova registrazione con la stessa email non confermata e la conferma non li riportino) · lasciarli e dirlo nell'informativa.
- **Stato:** Deciso e fatto: la prima, con la PR 58 (migrazione 0024, test pgTAP 0015 e prova di carico `scripts/stress-registrazione.js`).

### T1-19 · Data di nascita e testo del consenso nella registrazione

- **Origine:** Matteo (11/12/2026) non vuole la scritta "facoltativa" sotto la data di nascita, chiede se si può renderla obbligatoria e vuole che gli auguri siano una sorpresa, senza citarli nella registrazione.
- **Opzioni:** data facoltativa senza scritte e consenso "Voglio ricevere offerte e sorprese dal salone, via email o notifica." · data obbligatoria per controllare i 14 anni (schermata in più dopo Google e Apple, rischio App Store 5.1.1) · data obbligatoria e basta (non conforme: GDPR art. 5 minimizzazione, App Store 5.1.1). La spunta del consenso non si può togliere: email e notifiche promozionali vogliono il consenso prima (art. 130 Codice privacy, App Store 4.5.4). Niente "personalizzate" nel testo: farebbe pensare alla profilazione, che vuole un consenso a parte.
- **Stato:** Deciso da Matteo (11/12/2026): la prima, nella PR 54. Data facoltativa senza scritte e con l'icona del calendario (la torta svelava la sorpresa), consenso "Voglio ricevere offerte e sorprese dal salone, via email o notifica.". L'informativa dice comunque che la data serve agli auguri (art. 13 GDPR). Da allineare nel profilo (PR 51, thread della Home): nome dell'interruttore "Auguri e sconti", aiuto della data in `/profilo/dati`, icona della torta e card del compleanno.

### T1-20 · Specialità dei barbieri

- **Origine:** revisione finale della tappa 1 (11/12/2026). La Home mostrava sotto ogni barbiere la sua specialità (colonna `barbieri.specialita`), come nelle anteprime.
- **Opzioni:** mostrarla · non mostrarla.
- **Stato:** Deciso da Matteo (11/12/2026): non si mostra. L'app non la legge più (Home, profilo, prenotazione); la colonna resta nel database, vuota, finché una migrazione non la toglie (numero dal coordinatore) e il gestionale della tappa 3 non la chiede.

### T1-21 · Dati veri del salone ricevuti

- **Origine:** Matteo (11/12/2026), dal profilo Instagram del salone, dopo che le schermate di prova mostravano un indirizzo inventato. Completa in parte F1-10.
- **Dati:** titolare Luigi Galluccio; Via Vanvitelli 2, Mercato San Severino; da martedì a sabato 8:30-20:30; telefono +39 333 8772310; solo su prenotazione; Instagram `galluccioparrucchieri`.
- **Stato:** In corso. Barbieri: Luigi Galluccio, Vincenzo Vignola, Vincenzo Iannone, Emanuele Iannone ; nell'app si mostrano con nome e iniziale del cognome, "Luigi G.", "Vincenzo V.", "Vincenzo I.", "Emanuele I." (scelta di Matteo dell'11/12/2026: corti sotto le foto anche a 320 px e i due Vincenzo si distinguono). È il testo scritto in `barbieri.nome`, quindi si cambia dal database senza toccare il codice. WhatsApp: stesso numero del telefono. Email del salone: non c'è. Mancano ancora servizi con durata e prezzo ed eventuale pausa pranzo. Entrano nel database (gestionale o script di avvio della produzione), mai nel codice; le schermate di prova (`npm run schermate`) usano già indirizzo, orari e telefono veri.

### T1-22 · Copia sul telefono dei dati del salone

- **Origine:** thread dell'apertura (12/12/2026). Matteo vuole che dopo il logo la Home non resti vuota: il logo ora aspetta i dati della Home, e dalla seconda apertura i dati devono esserci subito.
- **Opzioni:** nessuna copia (skeleton a ogni apertura finché il server risponde) · copia dei soli dati pubblici del salone · copia di tutta la cache di TanStack Query.
- **Stato:** Deciso (12/12/2026): **copia dei soli dati pubblici del salone** (impostazioni con contatti e orari, barbieri attivi con nome e foto) nel salvataggio locale di expo-sqlite, mai orari liberi, appuntamenti o dati dell'account. Si mostra subito e si rilegge sempre dal server; oltre 30 giorni non si usa; una copia rovinata o di forma diversa si ignora. Controllo GDPR: non sono dati del cliente, e i dati dei barbieri sono quelli che l'app già mostra a tutti; restano sul dispositivo e non vanno a nessuno. Non sono legati all'account, quindi né l'uscita né l'eliminazione dell'account devono toglierli; si cancellano disinstallando l'app o cancellandone i dati. Rientrano nella memoria tecnica del dispositivo (art. 122 del Codice privacy, strettamente necessaria al servizio): nessun consenso, e l'informativa non cambia. Sul sito non si usa, perché il primo disegno nel browser deve coincidere con l'HTML statico. [Guida](guida/architettura.md). **Eccezione della tappa 4 (24/12/2026):** il numero di timbri visto all'ultima visita della carta fedeltà, legato all'account, per far battere i timbri nuovi; si toglie all'uscita e l'informativa lo dice.

## Tappa 2 (prenotazione)

### T2-01 · Servizio di invio delle notifiche push

- **Origine:** specifica della tappa 2. Ogni notifica passa comunque da Apple (APNs) su iPhone e da Google (FCM) su Android; la domanda è se mettere in mezzo anche il servizio di Expo.
- **Opzioni:** Expo Push Service (un solo token per iPhone e Android, già integrato con `expo-notifications` ed EAS, un responsabile del trattamento in più, con sede negli Stati Uniti) · FCM e APNs chiamati direttamente dal postino (un responsabile in meno, ma due integrazioni da scrivere e mantenere e le chiavi di Apple e Google sul nostro server).
- **Stato:** Deciso da Matteo (10/12/2026): **Expo Push Service**. Le notifiche non portano dati delicati (promemoria, conferme, auguri, chiusure): testi minimi, senza cognome, prezzo o telefono. "Enhanced Security for Push Notifications" acceso, così serve il token d'accesso di Expo per spedire (revisione del piano, R-08). Il postino isola il servizio in un modulo: passare a FCM e APNs diretti non tocca app e database. **Per l'informativa (ST-09):** destinatari delle notifiche Expo (650 Industries, Stati Uniti: contratto di trattamento e clausole contrattuali standard da riportare), Apple (APNs) e Google (FCM); dati trasmessi: token del dispositivo e testo della notifica.

### T2-02 · Chi spedisce notifiche ed email

- **Origine:** specifica della tappa 2. Supabase gira ridotto, senza Edge Functions (ADR 0003).
- **Opzioni:** un piccolo servizio "postino" nel compose che legge una coda nel database · Edge Functions accese · `pg_net` e `pg_cron` che chiamano il servizio push da Postgres.
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: il postino, con un ruolo Postgres che può solo le sue funzioni (lotti, esiti, ricevute push, token non validi, pulizia). La coda nasce nella stessa transazione dell'appuntamento, i segreti restano fuori da Postgres, si prova con un servizio push finto. Motivi in un ADR con la PR della coda. Fatto nel database (migrazione 0023, ADR 0005): coda, trigger, ruolo `postino` `nologin` con le sue sette funzioni e nessun accesso alle tabelle. Fatto il servizio push (PR 4a): `servizi/postino/`, guida in [notifiche](guida/notifiche.md); i log non contengono email, token o testi. Fatte le email (PR 4b) e il servizio nel compose di produzione (PR 4c): segreti come file in `/etc/galluccio/secrets/`, password del ruolo data da `migrazioni.sh`, container in sola lettura senza porte ([messa in produzione](guida/produzione.md#postino-delle-notifiche)). **Da fare prima di aprire:** token d'accesso di Expo con "Enhanced Security for Push Notifications" accesa, e Expo tra i fornitori dell'informativa, con il suo accordo sul trattamento dei dati e la base del trasferimento negli USA da verificare prima di firmare. **Per l'app (PR 10):** i canali Android si chiamano `appuntamenti` e `promemoria`, la notifica porta solo `tipo` e `appuntamento_id`. **Per l'informativa (ST-09):** a Expo arrivano token del telefono, titolo e testo della notifica (servizio, nome del barbiere, giorno e ora) e l'id dell'appuntamento; la notifica scade all'inizio dell'appuntamento.

### T2-03 · Notifiche sul sito

- **Origine:** specifica della tappa 2. `expo-notifications` non supporta il web push.
- **Opzioni:** niente push sul sito, messaggi di servizio per email · web push con un service worker e chiavi VAPID.
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: la prima. Chi usa solo il sito riceve conferme, spostamenti e disdette per email (T2-11); i promemoria arrivano solo sull'app, e la schermata delle notifiche lo dice.

### T2-04 · Spostare cambiando barbiere

- **Origine:** specifica della tappa 2. I requisiti dicono "un nuovo orario per lo stesso servizio".
- **Opzioni:** stesso barbiere · barbiere libero di cambiare, servizio no.
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: la seconda: allo spostamento si torna al passo 2, dove il barbiere si sceglie comunque. Per cambiare servizio si disdice e si prenota. Fatto nel database (migrazione 0021): `sposta_appuntamento(appuntamento, nuovo_inizio, nuovo_barbiere)`, servizio fisso.

### T2-05 · Preavviso minimo per prenotare

- **Origine:** specifica della tappa 2. Oggi un cliente può prenotare un orario che inizia fra cinque minuti, e il barbiere non lo vede finché non arriva l'agenda (tappa 3).
- **Opzioni:** nessun preavviso · un numero di minuti impostabile (`impostazioni_salone.minuti_preavviso`).
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: 30 minuti, impostabile dal gestionale. Il valore lo conferma Luigi. Fatto nel database (migrazione 0020): colonna `minuti_preavviso` (0–10080, di partenza 30), hint `troppo_presto`; per cambiarla basta un `update` del proprietario.

### T2-06 · Limite contro gli abusi

- **Origine:** specifica della tappa 2, sicurezza. Un cliente (o un account rubato) che prenota e disdice in continuazione occupa orari e consuma la quota di email.
- **Opzioni:** nessun limite · un numero massimo di prenotazioni, spostamenti e disdette in 24 ore, impostabile.
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: 10 in 24 ore, impostabile (`max_modifiche_giornaliere`); oltre, prenotazioni e spostamenti si fermano e un messaggio invita a chiamare il salone. La disdetta conta ma non si blocca mai: fermarla terrebbe occupato un orario che il cliente vuole liberare (revisione del piano, R-07). Il conto si fa sugli appuntamenti creati o disdetti dal cliente nelle ultime 24 ore, senza tabelle nuove. Fatto nel database (migrazione 0021): colonna `max_modifiche_giornaliere` (1–100, di partenza 10), hint `troppe_modifiche`. Per l'informativa privacy: il conto usa solo le date di creazione e disdetta degli appuntamenti che già si conservano, nessun dato nuovo; il motivo dell'annullamento (disdetta, spostamento, salone, account eliminato) è un dato nuovo sull'appuntamento, si conserva con l'appuntamento ed entra nello scarico dei dati.

### T2-07 · Ore dei promemoria

- **Origine:** requisiti ("orari dei promemoria impostabili dal salone") e schermata 18.
- **Opzioni:** quando arriva il promemoria del giorno prima e quanto prima arriva l'ultimo.
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: alle 18:00 del giorno prima e 60 minuti prima, impostabili in `impostazioni_salone`. Un promemoria la cui ora è già passata non si crea; uno in ritardo di oltre 30 minuti non si manda. Fatto nel database (migrazione 0022): `ora_promemoria_giorno_prima` (18:00, al minuto) e `minuti_promemoria_prima` (60, da 15 a 720) in `impostazioni_salone`; preferenze del cliente `promemoria_giorno_prima` e `promemoria_ora_prima` sul profilo, accese di partenza.

### T2-08 · Conservazione dei dati delle notifiche

- **Origine:** specifica della tappa 2, GDPR (minimizzazione e limitazione della conservazione).
- **Opzioni:** quanto tenere i messaggi spediti e i token dei dispositivi.
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: messaggi spediti, falliti o annullati cancellati dopo 30 giorni (servono per capire un mancato arrivo); token cancellato all'uscita, all'eliminazione dell'account, quando il servizio push lo dichiara non valido o dopo 180 giorni senza uso; al massimo 10 dispositivi per account. L'indirizzo email non entra nella coda: il postino lo legge al momento dell'invio. **Per l'informativa (ST-09):** token del dispositivo (fino a 180 giorni senza uso), preferenze dei promemoria, registro dei messaggi (30 giorni); destinatari: servizio push (T2-01), Apple, Google, Sweego. Scheda "Sicurezza dei dati" di Google Play: identificativi del dispositivo. Fatto nel database (migrazione 0022): tabella `dispositivi_notifiche` (token, piattaforma, registrazione, ultimo uso), tetto di 10, cascata all'eliminazione dell'account, token fuori dallo scarico dei dati (che riporta piattaforma e date); la pulizia a 180 giorni arriva con la coda (0023). Fatto nel database (migrazione 0023): `private.pulisci_notifiche()` cancella i messaggi chiusi dopo 30 giorni, le ricevute push dopo 24 ore e i telefoni non registrati di nuovo da 180 giorni; i token rifiutati dal servizio push si tolgono subito; lo scarico dei dati riporta tutti i messaggi conservati (tipo, canale, stato, date). Il proprietario può tecnicamente cambiare le preferenze dei promemoria di un cliente (policy dei profili): accettato, lo fa solo su richiesta del cliente. **Per l'informativa (ST-09):** registro dei messaggi spediti con tipo, canale, stato e date, 30 giorni; ricevute push (ticket di Expo collegato al telefono) al massimo 24 ore. Fatto (PR 4c): `pulizia-registro.sh` chiama `private.pulisci_notifiche()` ogni notte alle 3:30.

### T2-09 · Aggiungi al calendario

- **Origine:** specifica della tappa 2.
- **Opzioni:** modulo di sistema pre-compilato con permesso di sola aggiunta · scrittura diretta nel calendario con il permesso completo · file `.ics` ovunque.
- **Stato:** Deciso e fatto (11/12/2026, PR 7): modulo di sistema su telefono, file `.ics` sul sito, nessun nome del cliente nell'evento, l'app non legge mai il calendario. Telefono: `createEventInCalendarAsync` di `expo-calendar/legacy`, che da iOS 17 non chiede permessi e su Android apre l'intent `ACTION_INSERT` senza permessi (i permessi del calendario sono tolti dal manifest con `blockedPermissions`). L'API a classi della versione 58, prevista dal piano, chiederebbe sempre il permesso su iPhone e quello di lettura su Android: scartata dopo la revisione della PR 7. Con iOS 16 il sistema chiede ancora il permesso del calendario. Sito: `.ics` generato nell'app ([prenotazione](guida/prenotazione.md#aggiungi-al-calendario)). **Per l'informativa (ST-09) e le schede degli store:** nessun dato del calendario raccolto né inviato; nessun permesso su Android e su iPhone da iOS 17; con iOS 16 il permesso del calendario si chiede al tocco e serve solo ad aprire il modulo; il file `.ics` del sito si genera sul dispositivo.

### T2-10 · Chi vede gli orari liberi

- **Origine:** specifica della tappa 2.
- **Opzioni:** anche i visitatori senza account · solo chi ha un account.
- **Stato:** Deciso e fatto nella tappa 2 (chiusa con la revisione finale del 12/12/2026). Scelta: solo con un account, come vuole il flusso dei requisiti (Prenota porta all'accesso). Così l'occupazione dei barbieri non si legge in massa senza un account. Fatto nel database (migrazione 0020): `orari_liberi` e `primi_posti_liberi` eseguibili solo da `authenticated`, provato nella fotografia dei permessi.

### T2-11 · Email dei messaggi di servizio

- **Origine:** revisione critica del piano della tappa 2 (R-09). I requisiti dicono che gli avvisi sull'appuntamento partono "per email se ha spento le notifiche del telefono"; la prima versione della specifica le mandava sempre. Il piano gratuito di Sweego ha 100 email al giorno, codici di accesso compresi (VPS-02).
- **Opzioni:** email solo a chi non ha un dispositivo attivo (o usa solo il sito) per le azioni del cliente, sempre per gli avvisi del salone · email sempre, oltre alla notifica (con 40–50 prenotazioni al giorno serve il piano a pagamento, circa 10 €/mese).
- **Stato:** Deciso da Matteo (10/12/2026): la prima. Conferma, spostamento e disdetta fatti dal cliente arrivano per email solo a chi non ha un dispositivo attivo (permesso spento, nessun telefono registrato o solo sito); gli avvisi decisi dal salone arrivano sempre per notifica ed email. L'app toglie il token quando trova il permesso spento, così il server sa a chi scrivere. Regola nel postino (PR 4b). Nel database (migrazione 0023) il canale si decide alla presa del lotto: `push_o_email` dà l'email solo se il cliente non ha telefoni registrati, `push_e_email` (avvisi del salone) sempre tutti e due. Anche lo spostamento deciso dal salone è un avviso del salone (telefono ed email), coerente con la scelta di Matteo. Fatto nel postino (PR 4b): email da Sweego con testo, HTML minimo con il logo e, per conferma e spostamento, l'allegato `.ics`; contatti del salone letti dal database (migrazione 0027). **Per l'informativa (ST-09):** a Sweego arrivano indirizzo email del cliente, servizio, nome del barbiere, data e ora dell'appuntamento (non il nome né il telefono del cliente, né nell'email né nel file `.ics`); nessun dato resta nel postino, e i log non contengono indirizzi. Base giuridica: esecuzione del servizio richiesto dal cliente (GDPR art. 6.1.b), quindi nessun consenso; sono messaggi di servizio, senza contenuti promozionali, e lo dicono in fondo. Quanto Sweego conserva i registri degli invii va letto nel suo DPA e scritto nell'informativa (VPS-02).

### T2-12 · Per quanto si conservano gli appuntamenti

- **Origine:** revisione critica del database della tappa 2 (regola 13, GDPR art. 5.1.e, limitazione della conservazione). Messaggi, ricevute, telefoni e registro degli accessi hanno un tempo di conservazione (T2-08, T1-10); gli appuntamenti no. Restano per sempre: quelli dei clienti con account (data, barbiere, servizio, prezzo, motivo dell'annullamento) finché l'account esiste, e quelli segnati dal salone per chi non ha l'app con **nome e telefono** (F1-16), che non spariscono mai perché non c'è un account da eliminare. Dopo l'eliminazione dell'account restano anonimi (senza cliente, nome, telefono e collegamenti).
- **Opzioni:** storico del cliente con account finché l'account esiste, nome e telefono di chi non ha l'app tolti 24 mesi dopo il suo ultimo appuntamento, appuntamenti anonimi tenuti per le statistiche del salone · come la prima, ma tutto lo storico cancellato dopo 24 mesi anche per chi ha l'account (la carta fedeltà e "Riprenota" perdono i tagli vecchi) · nessun limite (da motivare nell'informativa: difficile da sostenere per nome e telefono di chi non ha l'app).
- **Stato:** Deciso da Matteo (11/12/2026): la prima. Lo storico del cliente con account resta finché esiste l'account (dopo l'eliminazione resta solo anonimo); per chi prenota dal salone senza app, nome e telefono si cancellano 24 mesi dopo il suo ultimo appuntamento; gli appuntamenti anonimi restano per le statistiche del salone. **Per l'informativa (ST-09):** "lo storico degli appuntamenti si conserva finché hai l'account; se prenoti dal salone senza app, nome e telefono si cancellano 24 mesi dopo l'ultimo appuntamento". Fatto nella tappa 3 (migrazione 0031): nome e telefono di chi non ha l'app stanno in una scheda (`clienti_senza_app`, T3-06), che `private.pulisci_clienti_senza_app()` toglie ogni notte 24 mesi dopo la fine del suo appuntamento più lontano nel tempo (mai con un appuntamento futuro); gli appuntamenti restano anonimi. Test sui confini (il giorno esatto resta, un giorno dopo si toglie). Dalla tappa 4 (0061, revisione R1) contano anche i timbri dati a mano e i premi usati: chi viene senza prenotare perdeva scheda, carta e sconti due anni dopo la creazione, anche se era venuto il giorno prima. **Per l'informativa:** "24 mesi dopo l'ultimo appuntamento o l'ultima volta che hai usato la carta fedeltà" (fatto).

### T2-13 · Account dei clienti che non usano più l'app

- **Origine:** revisione critica di fine tappa 2 (regola 13, GDPR art. 5.1.e, limitazione della conservazione). Un account che nessuno usa più resta per sempre, con nome, email, telefono, data di nascita e storico degli appuntamenti.
- **Opzioni:** eliminazione dopo 24 mesi senza accessi né appuntamenti, con un'email di avviso 30 giorni prima · la stessa dopo 12 mesi · nessuna eliminazione automatica (da motivare nell'informativa).
- **Stato:** Deciso e fatto. Scelta: 24 mesi (Matteo, 12/12/2026). Migrazione 0029: la pulizia notturna della VPS crea l'avviso dopo quasi 24 mesi senza attività, il postino spedisce l'email, l'account si elimina dalla data scritta nell'email (almeno 30 giorni dopo l'invio) se il cliente non rientra. Si elimina solo con l'email partita, l'indirizzo rifiutato tre volte in giorni diversi o mai confermato (nessuna email, eliminazione dopo 30 giorni): un guasto nostro non elimina mai (correzione della revisione critica, report in `/mnt/project-files/handoff/tappa-3/revisione-account-inattivi.md`). Staff escluso. Con le email spente si eliminano solo gli indirizzi mai confermati. Tetto di 200 avvisi e 200 eliminazioni per notte; eliminazioni sospendibili con `ACCOUNT_INATTIVI_ELIMINA=no`; l'avviso è nello scarico dei dati. Anche l'eliminazione automatica revoca l'accesso Apple (0102). **Per l'informativa:** periodo e avviso sono nelle sezioni "Perché" e "Per quanto tempo", compresa l'eliminazione senza avviso degli indirizzi mai confermati o inesistenti; Sweego riceve anche nome e data di eliminazione. Dettagli in [privacy e store](guida/privacy-e-store.md) e [backend](guida/backend.md#account-inattivi-privateavvisi_inattivita-migrazione-0029).

## Orari per periodo (11/12/2026)

Richiesta di Matteo: orari e pause modulabili durante l'anno, anche per un solo barbiere e per un periodo ("Luigi a dicembre senza pausa"). Thread "Personalizzare orari e pause per periodo", migrazione 0026, [ADR 0006](adr/0006-periodi-di-orario.md).

### OR-01 · Come si scrivono gli orari che cambiano durante l'anno

- **Origine:** con la 0025 c'era solo una settimana tipo per barbiere, sempre valida; le chiusure toglievano ore ma non ne aggiungevano.
- **Opzioni:** periodi di orario con date di inizio e fine, per barbiere o per il salone, vince il più corto · eccezioni giorno per giorno · priorità scelta a mano · aperture straordinarie sopra l'orario base.
- **Stato:** Deciso (11/12/2026), scelta tecnica netta: la prima (motivi nell'ADR 0006). Fatto nel database (migrazione 0026); le schermate arrivano con il gestionale della tappa 3. I periodi del salone cambiano solo l'orario mostrato in Home. Da proporre nel gestionale: "ripeti l'anno prossimo" per i periodi stagionali. **Compliance:** nessun dato dei clienti nuovo. Il nome del periodo è un dato del personale e potrebbe dire il motivo di un'assenza (anche sanitario): come per le chiusure, lo legge il proprietario e ogni barbiere solo per i propri periodi e quelli del salone (revisione, M3); all'esterno escono solo date e ore. Nel gestionale, sotto il nome, l'aiuto "non scrivere il motivo dell'assenza: per le assenze ci sono le chiusure". Pulizia dei periodi finiti da più di 12 mesi nella tappa 3. Niente da aggiungere all'informativa dei clienti.

### OR-02 · Appuntamenti già presi quando cambia l'orario

- **Origine:** un periodo nuovo (o un orario base cambiato) può lasciare fuori appuntamenti già prenotati.
- **Opzioni:** restano validi e il gestionale li elenca · il cambio si blocca finché non si spostano · si annullano da soli con l'avviso al cliente.
- **Stato:** Deciso da Matteo (11/12/2026): la prima. Nel database `appuntamenti_fuori_orario` (solo staff) li elenca, con `dal_salone` per riconoscere quelli messi fuori orario di proposito. Nella tappa 3 il gestionale li mostra con sposta, annulla o tieni e avvisa prima di salvare un orario che ne lascia fuori. Fatto nel database (migrazione 0037, 13/12/2026): `salva_orario`, `salva_periodo`, `ripeti_periodo` ed `elimina_periodo` contano gli appuntamenti che il cambiamento lascia fuori (sotto il lock del barbiere, quindi il numero è esatto) e senza conferma si fermano (hint `lascia_fuori`); "Tieni" è `tieni_fuori_orario`, e i tenuti escono da `appuntamenti_fuori_orario`. Le schermate arrivano con la PR 19.

### OR-03 · Festività

- **Origine:** Matteo: "tolte le festività". Oggi una festività è una chiusura del salone, da inserire ogni anno.
- **Opzioni:** il gestionale propone ogni anno le festività nazionali (e il santo patrono) come chiusure già spuntate, il proprietario conferma o toglie quelle in cui lavora · chiusure automatiche nel database per ogni festività · solo a mano.
- **Stato:** In corso. Proposta: la prima, nella tappa 3. Le date restano dati (chiusure modificabili), niente calendario cablato nelle regole: alcune festività (8 dicembre, 24 dicembre) possono essere giorni di lavoro.

## Sito web su schermo largo (10/12/2026)

Domanda di Matteo: come si vede la piattaforma sul sito, su computer e tablet. Proposta in [`DESIGN.md`](../DESIGN.md#sito-web-e-schermi-larghi), riferimenti `design/riferimenti/sito-*.jpg` e pagina "Sito web" della tela del design.

### SW-01 · Menu del cliente su computer

- **Origine:** il menu del cliente restava in basso, in una colonna larga 560, anche su computer (proposta di T1-05, PR della navigazione): sul sito ai lati restava il vuoto e la pagina sembrava un telefono dentro il browser.
- **Opzioni:** barra in alto da 900 punti (logo e le stesse quattro voci), menu in basso sotto i 900 · barra laterale come il gestionale · menu in basso a ogni larghezza (T1-05).
- **Stato:** Deciso (10/12/2026): la prima. Matteo ha lasciato la scelta a noi chiedendo la soluzione che si usa per un sito fatto bene: su computer il menu in alto è ciò che chi visita un sito si aspetta, la barra laterale serve a chi lavora (il gestionale) e il menu in basso è un gesto del pollice, che col mouse non c'è. Le schermate del cliente usano due colonne dove servono (Home, prenotazione, carta) e una colonna di lettura di 640 dove si legge o si compila. Sostituisce la proposta di T1-05 (la voce resta del thread della navigazione).

### SW-02 · Pagina pubblica del salone

- **Origine:** sul sito nessuna pagina presentava il salone a chi lo cerca su Google o apre un link condiviso.
- **Opzioni:** la Home senza account fa da pagina pubblica (stessa rotta `/`, pagina statica, titolo, descrizione, anteprima per i social e dati strutturati `HairSalon` dal database) · sito vetrina separato con animazioni allo scroll (GSAP) e l'app su un altro indirizzo · nessuna pagina pubblica.
- **Stato:** Deciso da Matteo (10/12/2026): la prima. Un solo codice e gli stessi dati; GSAP non serve (lavora sul DOM e porterebbe una seconda libreria di animazioni accanto a Reanimated). Le pagine personali (prenota, carta, profilo, gestionale) non si indicizzano.

### SW-03 · Carta fedeltà sul sito

- **Origine:** la carta 3D è "solo in app" (istruzioni del progetto); sul sito la voce Carta c'è comunque.
- **Opzioni:** carta ferma che si gira con un clic, come con "riduci movimento", QR del premio anche sul sito · sul sito solo l'elenco dei timbri e l'invito a scaricare l'app.
- **Stato:** Deciso da Matteo (10/12/2026): carta presente anche sul sito e viva come nell'app. Col mouse si inclina verso il puntatore e il riflesso lo segue; quando il mouse esce torna dritta con la molla; un clic (o Invio, o spazio) la gira. Sul telefono nel browser segue il dito come nell'app. Con "riduci movimento" resta ferma e si gira con una dissolvenza. Il QR resta valido una volta sola e per 2 minuti anche sul sito, quindi uno screenshot non serve.

### SW-04 · Cookie, servizi esterni e piè di pagina del sito

- **Origine:** regola 13 (GDPR e store) applicata al sito.
- **Opzioni:** nessun banner, solo memoria tecnica e nessun servizio di terzi caricato dalla pagina · banner dei cookie con statistiche o servizi di terzi.
- **Stato:** In corso. Proposta: la prima. Il sito salva solo sessione, scheda a cui tornare dopo l'accesso e apertura già vista: strumenti tecnici senza consenso (linee guida del Garante sui cookie, 10/06/2021). Font serviti dal nostro sito, niente mappa di Google incorporata (T1-01), Instagram solo come collegamento. **Per l'informativa (ST-09):** sezione "Cookie e memoria del browser" con questi tre dati, dove stanno (memoria locale e di sessione del browser), quanto durano (la sessione fino all'uscita o alla scadenza del token; la scheda solo per la scheda del browser aperta; l'apertura vista finché non si cancellano i dati del sito) e che Google e Apple ricevono dati solo quando il cliente tocca il loro pulsante. Nel piè di pagina: informativa, termini, cookie, ragione sociale e partita IVA del salone (art. 35 DPR 633/1972): partita IVA da chiedere a Luigi insieme ai dati di F1-10.

## Ogni dispositivo (11/12/2026)

### OD-01 · Testo dei controlli con il testo di sistema al massimo

- **Origine:** prova su 22 dispositivi (thread "Rendere l'app perfetta su ogni dispositivo"). Con le dimensioni di accessibilità di iPhone al massimo (310%) una parola come "prenotazione" non sta più nella larghezza del telefono: usciva dal pulsante, e "Prossimi" e "Passati" finivano uno sull'altro.
- **Opzioni:** testo dei controlli senza tetto, con pulsanti che si allargano oltre lo schermo · tetto al 200% per pulsanti, pillole e segmenti (come la barra del menu, ferma al 150%), il resto del testo senza tetto · testo dei controlli spezzato a metà parola.
- **Stato:** Deciso (11/12/2026): la seconda, `scalaMassimaControlli` in `src/theme/scala-sito.ts`. Il 200% è il minimo di WCAG 1.4.4 e il massimo di Android; titoli, righe e testi continuano a crescere fino al 310%. I pulsanti non superano mai la larghezza del loro spazio e il titolo va a capo. Nessun dato personale coinvolto; nessun impatto sull'informativa.

### OD-02 · Privacy verificata su ogni schermata del sito

- **Origine:** regola 13 (GDPR) e richiesta di Matteo di controllare anche la sicurezza su ogni dispositivo.
- **Opzioni:** controllo a mano nelle revisioni · controllo automatico in CI su ogni schermata.
- **Stato:** Deciso (11/12/2026): il secondo. `npm run schermate` fallisce se una pagina chiede qualcosa a un indirizzo diverso dal sito e dal backend (font, script, immagini o statistiche di terzi), se un collegamento esterno è in chiaro o si apre senza `noopener`, o se nei file del sito c'è un segreto. Conferma per l'informativa (ST-09, SW-04): il sito non contatta servizi di terzi al caricamento delle pagine.

## Prova della 0.2.0 (13/12/2026)

Voci del thread "Organizzare le prove della 0.2" (report in `docs/prove/report/`).

### PR-01 · Posizione precisa del salone sulla mappa

- **Origine:** report di prova 0.2.0, P2. Le coordinate nei dati (`supabase/seed.sql`) sono approssimate al centro di Mercato San Severino: "Indicazioni" apriva un punto sbagliato, e su iPhone Mappe di Apple metteva il nome del salone sopra un punto a Fisciano. Matteo ha verificato che l'indirizzo, Via Vanvitelli 2, cade giusto.
- **Opzioni:** coordinate prese da Google Maps sull'ingresso del salone · nessuna coordinata, solo l'indirizzo.
- **Stato:** In corso. "Indicazioni" usa ora l'indirizzo e le coordinate solo se l'indirizzo manca. Le coordinate servono ancora ai dati strutturati per Google (`HairSalon` nella Home del sito): **prima di andare online** vanno quelle precise, chieste al salone da Matteo, inserite dal gestionale (`impostazioni_salone`) e in `supabase/seed.sql`. Nessun dato personale: niente da aggiungere all'informativa.

## Tappa 3 (agenda del salone)

### T3-01 · Listino dei servizi indicativo

- **Origine:** Matteo (12/12/2026): per la tappa 3 serve l'elenco dei servizi con durata, prezzo e chi li fa; "metti quelli indicativi, poi ti dico quelli ufficiali".
- **Opzioni:** listino indicativo nei dati di prova, sostituito da quello ufficiale quando arriva · aspettare il listino ufficiale prima di provare la tappa 3.
- **Stato:** In corso con la prima. Listino indicativo in `supabase/seed.sql` (solo locale e prova), uguale a quello delle anteprime approvate: Taglio 30 minuti 18 €, Sfumatura 40 minuti 22 €, Barba 20 minuti 12 €, Sfumatura + barba 60 minuti 28 €, Taglio bambino 20 minuti 12 €; tutti i barbieri fanno tutti i servizi. Sono dati di dominio: stanno nel database (`servizi`, `barbieri_servizi`), mai nel codice, e si cambiano dal gestionale. **Da fare quando arriva il listino ufficiale:** aggiornare `supabase/seed.sql` e `scripts/schermate.js`, e in produzione inserirlo dal gestionale. Nessun dato personale: niente da aggiungere all'informativa.

### T3-02 · Chiusura: proporre un altro barbiere

- **Origine:** requisiti (F1-13, schermata 41): alla chiusura dei giorni di un barbiere, "annulla e avvisa" oppure "proponi un altro barbiere".
- **Opzioni:** spostare subito l'appuntamento su un barbiere libero alla stessa ora, con l'avviso dello spostamento · proposta che il cliente accetta o rifiuta dall'app · solo annulla e avvisa, l'altro barbiere si sceglie a mano dall'agenda.
- **Stato:** Deciso da Matteo (13/12/2026): **solo annulla e avvisa**. Nella tappa 3 la chiusura annulla gli appuntamenti nel periodo, avvisa i clienti con l'app (notifica ed email, con "Riprenota") e il riepilogo dice chi ha riprenotato e chi è da chiamare. [Specifica](spec/tappa-3-agenda.md#chiusure-e-assenze-schermate-38-41-42). Compliance: avviso sull'appuntamento, messaggio di servizio (contratto); il motivo della chiusura non compare mai nei messaggi. Database fatto (migrazione 0035): la tabella `chiusure` non si scrive più dall'API, nemmeno dal proprietario (una chiusura inserita a mano lasciava appuntamenti dentro senza avviso); `chiusure_salone` restituisce un JSON (regola R6); feste nazionali in `private.festivita_nazionali` (dati, non regole: il proprietario sceglie quali chiudere); patrono il 29 febbraio proposto solo negli anni bisestili; tetto delle email nel database (`impostazioni_salone.email_al_giorno`, 60), condiviso tra anteprima e postino, che dalla PR 8 segna ogni email in `coda_notifiche.email_inviata_il`. **Per l'informativa:** motivo delle chiusure (anche personale del barbiere) tenuto 12 mesi dalla fine, poi cancellato dalla pulizia notturna; mai mostrato ai clienti né agli altri barbieri. Aperto: le chiusure di un barbiere non sono nel suo scarico dei dati (sono dati del salone sull'organizzazione; il motivo può riguardarlo): da valutare nella revisione finale della tappa.

### T3-03 · Agenda che si aggiorna da sola

- **Origine:** requisiti ("l'agenda si aggiorna da sola quando un cliente prenota o disdice"), specifica della tappa 3.
- **Opzioni:** Realtime "Postgres Changes" sulla tabella degli appuntamenti (porta la riga intera, con i dati del cliente, a ogni iscritto) · Broadcast dal database su un canale privato con un segnale senza dati personali (giorno e barbiere), poi l'app rilegge · solo rilettura periodica.
- **Stato:** Fatto, con la seconda, con la rilettura ogni 60 secondi e al ritorno in primo piano come ripiego. È il metodo che la documentazione di Supabase consiglia per sicurezza e scala, e nessun dato dei clienti passa da Realtime. Da provare come primo passo della PR 4 con la versione self-hosted di Realtime (2.177.1); se non va, rilettura ogni 30 secondi. Nessun dato nuovo per l'informativa. Revisione del piano (13/12): confermata; segnale per istruzione e non per riga, invio che non fa mai fallire una prenotazione, pubblicazione `supabase_realtime` senza tabelle, connessione solo con l'agenda in primo piano. **Prova fatta (13/12, PR 4, migrazione 0034):** su Realtime 2.181.0 (la 2.177.1 non si scaricava nell'ambiente di prova) il canale privato funziona: senza la policy lo staff non si iscrive, con la policy riceve i segnali del database, il cliente è rifiutato, i visitatori sui canali pubblici non li vedono, gli invii dei client non arrivano allo staff, un invio senza partizione dà solo un avviso e la prenotazione resta. Scelta la seconda opzione; il compose passa a Realtime 2.181.0, da verificare sulla VPS al primo deploy ([produzione](guida/produzione.md#aggiornamenti)). Costo misurato: da 0,1 a 0,4 ms ad appuntamento. Il permesso si controlla all'iscrizione: a un barbiere tolto arrivano segnali senza dati fino alla scadenza della sessione. Nessun dato nuovo per l'informativa. Lato app fatto (PR 15a, `src/lib/gestionale/tempo-reale.ts`): iscrizione solo dello staff con l'agenda in primo piano e l'app attiva, rilettura delle sole letture sullo schermo che contengono i giorni del segnale (al più una al secondo per giorno), ripiego ogni 60 secondi e al ritorno in primo piano, rilettura completa dopo una caduta del collegamento. Nessun dato nuovo per l'informativa: Realtime porta solo date e id dei barbieri.

### T3-04 · Come scrive lo staff sugli appuntamenti

- **Origine:** F1-07 (i barbieri inseriscono, spostano e annullano) e guida del backend (ordine dei lock: "le modifiche del proprietario dal gestionale dovranno passare da una funzione").
- **Opzioni:** policy di `insert` e `update` dirette per i barbieri · solo funzioni (`salone_*`) che controllano il ruolo, seguono l'ordine dei lock, scrivono il registro e decidono i messaggi.
- **Stato:** Fatto: solo funzioni, anche per il gestionale del proprietario (le sue policy dirette restano per Studio e interventi a mano). Una sola strada per ogni operazione: niente stalli, un messaggio per operazione, controlli uguali per tutti. Revisione del piano (13/12): confermata; il trigger riconosce le funzioni del salone da un marcatore che solo loro scrivono (`private.operazioni_salone`), così un barbiere che scrive direttamente dall'API resta un cliente; le chiusure valgono su ogni strada, anche per il proprietario. Database fatto (migrazione 0032): `salone_nuovo_appuntamento`, `salone_annulla_appuntamento`, `salone_segna_mancato`, `orari_liberi_salone`; marcatore `private.operazioni_salone`; chiusure su ogni strada dell'API, proprietario compreso; un barbiere che scrive da sé resta un cliente (provato con prezzo 0, già svolto, 12 ore, fuori orario, in una chiusura). Lo staff può segnare fino a 15 minuti nel passato (chi si siede subito al banco), non oltre. Spostamento e cambio di servizio fatti nella 0033 (`salone_modifica_appuntamento`, in place con la versione, messaggio `modificata_dal_salone` per il servizio cambiato).

### T3-05 · Cosa vede un barbiere dei clienti

- **Origine:** F1-07 e report finale della tappa 2: oggi il barbiere legge la riga intera del profilo (anche data di nascita e consenso) di chiunque abbia avuto un appuntamento con lui, per sempre.
- **Opzioni:** riga intera del profilo · solo nome, cognome, telefono e conteggi dei tagli, dalle funzioni dell'agenda e della ricerca.
- **Stato:** Fatto, con la seconda (minimizzazione, GDPR art. 5.1.c). Il proprietario continua a leggere il profilo intero. **Per l'informativa (ST-09):** i barbieri del salone vedono nome, cognome, telefono e storico dei tagli dei clienti. Revisione del piano (13/12): confermata; nei suggerimenti della ricerca solo le ultime tre cifre del telefono, intero nel dettaglio. Database fatto (migrazione 0030): tolte le policy con cui il barbiere leggeva profili e appuntamenti dei suoi clienti, e non aggiunta la policy "lo staff legge tutti gli appuntamenti" della specifica, perché avrebbe dato a ogni barbiere nome intero e telefono di tutti i clienti al banco dello storico (revisione della PR 1); il tempo reale non ne ha bisogno (segnale senza righe, T3-03); l'agenda (`agenda_salone`) dà nome e iniziale del cognome, anche per chi non ha l'app, il dettaglio (`appuntamento_salone`) nome, cognome, telefono e conteggi; mai email, data di nascita, consenso. Ricerca fatta (0031). Revisione critica R1 (13/12, migrazione 0038): nel dettaglio il barbiere vede il telefono solo per gli appuntamenti futuri o finiti da al più 30 giorni (il proprietario sempre), così dieci anni di agenda letti un appuntamento alla volta non diventano una rubrica dei clienti. **Per l'informativa (ST-09):** "i barbieri vedono il telefono dei clienti per gli appuntamenti in corso e recenti".

### T3-06 · Clienti senza app

- **Origine:** F1-16 e T2-12. Oggi nome e telefono di chi non ha l'app stanno solo sull'appuntamento: la seconda volta si riscrivono (doppioni) e la pulizia dei 24 mesi non sa chi è la stessa persona.
- **Opzioni:** restare sulle colonne dell'appuntamento · una scheda per persona (`clienti_senza_app`) cercabile dal gestionale.
- **Stato:** Fatto: la scheda, con la ricerca insieme ai clienti dell'app e la pulizia 24 mesi dopo l'appuntamento più lontano nel tempo (T2-12). **Per l'informativa (ST-09):** nome, cognome e telefono facoltativo di chi prenota al banco o al telefono, base giuridica l'esecuzione del servizio richiesto, conservati 24 mesi dall'ultimo appuntamento; informativa breve da dare in salone (cartello o a voce), perché queste persone non vedono l'app. Revisione del piano (13/12): confermata, senza indice unico sul telefono (padre e figlio possono avere lo stesso numero): "È Franco P.?" con "No, è un'altra persona". Database fatto (migrazione 0031): schede, `cerca_clienti` (solo le ultime tre cifre del telefono), `elimina_cliente_senza_app` per il proprietario, pulizia dei 24 mesi (T2-12); le schede si leggono solo dalle funzioni dello staff. App fatta (PR 11 e 16). Resta il testo breve per l'informativa al banco, con il testo definitivo (ST-09).

### T3-07 · Appuntamento fisso

- **Origine:** requisiti (schermata 28): ogni 1–4 settimane fino a una data.
- **Opzioni:** quanto avanti si può arrivare (nessun limite · 12 mesi) · quanti messaggi riceve il cliente (uno per appuntamento · uno per la serie).
- **Stato:** Fatto: fino a 12 mesi, con l'invito a rinnovare dieci giorni prima della fine; un solo messaggio per la serie (creata, cambiata, fermata) e i promemoria per ogni appuntamento. Le date in una chiusura si saltano, quelle occupate si segnalano e non si creano. **Per l'informativa (ST-09):** la serie (cadenza, ora, barbiere, servizio, fino a quando) entra nello scarico dei dati. Revisione del piano (13/12): confermata; il messaggio unico si riconosce dai dati (`serie_id`, motivo `serie`), non da una variabile di sessione. Database fatto (migrazione 0036): serie in `serie_appuntamenti` senza grant all'API; anteprima, crea, cambia ("questo e i successivi": serie vecchia chiusa al giorno prima, nuova con `sostituisce_id`) e ferma; tre messaggi (`serie_creata`, `serie_cambiata`, `serie_fermata`) senza `.ics`; date in un'ora che non esiste o è doppia (notte del cambio dell'ora) saltate con il motivo. **Per l'informativa:** serie nello scarico dei dati (`appuntamenti_fissi`); conservata fino a 24 mesi dalla fine; eliminato il cliente resta senza dati suoi e la pulizia notturna la toglie. PR 17 (15/12): la migrazione 0048 permette il fisso anche per un nome nuovo dal "Chi viene?" (la scheda nasce con la serie, stessi dati minimi di T3-06: nome, cognome, telefono facoltativo; nessun dato nuovo per l'informativa). Revisione finale della tappa 3 (migrazione 0051): il rinnovo resta collegato alla serie che continua (`rinnova_id`, uno solo per serie), fermare o cambiare la serie vecchia vale anche per il rinnovo, e "questo e i successivi" non può partire dal giorno della data precedente o da prima (prima annullava quelle date senza dirlo). **Per l'informativa:** `rinnova_id` è solo il collegamento tra due serie, nessun dato personale nuovo; scarico e conservazione non cambiano.

### T3-08 · Registro delle modifiche agli appuntamenti

- **Origine:** specifica della tappa 3: con cinque persone che cambiano la stessa agenda serve sapere chi ha spostato o annullato un appuntamento.
- **Opzioni:** nessun registro · registro di chi ha fatto cosa e quando, mostrato nel dettaglio dell'appuntamento.
- **Stato:** Fatto: il registro, conservato 24 mesi e cancellato con l'appuntamento. Non si mostra mai come elenco delle azioni di una persona: serve a capire cosa è successo a un appuntamento, non a controllare il lavoro dei barbieri (art. 4 dello Statuto dei lavoratori). **Per l'informativa (ST-09) e quella per lo staff:** registro delle modifiche, 24 mesi; registro di chi ha dato e tolto gli accessi. Revisione del piano (13/12): confermata; se i barbieri sono dipendenti il registro può rientrare tra gli strumenti di lavoro (art. 4 comma 2, senza accordo sindacale). **Deciso (30/12/2026, Matteo: niente consulenti, rispondiamo noi):** resta così, perché serve a far funzionare un'agenda condivisa, si legge solo dentro un appuntamento e lo vedono tutti i colleghi. È una lettura nostra, le fonti non la chiudono ([motivi](guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)): per questo l'informativa allo staff è obbligatoria e dice che il registro non si usa per valutazioni o sanzioni. **Mai aggiungere** elenchi, filtri o conteggi delle azioni di una persona per il proprietario; la stessa regola vale per chi ha dato timbri e sconti, che si legge solo nella scheda del cliente; ogni barbiere ritrova le proprie voci nello scarico dei dati; l'id di un cliente che elimina l'account esce dal registro. Database fatto (migrazione 0032): `private.storico_appuntamenti` scritto da trigger per ogni strada, l'account solo per lo staff (per il cliente basta "il cliente": all'eliminazione del suo account non resta niente da togliere), pulizia notturna dopo 24 mesi, voci nel dettaglio dell'appuntamento e nello scarico dei dati dello staff. **Per l'informativa per lo staff:** registro delle modifiche agli appuntamenti (chi, cosa, quando), 24 mesi, visibile allo staff solo nel dettaglio dell'appuntamento. App fatta (PR 14): sezione "Storico" del dettaglio, dal più recente, con i soli nomi dello staff e "il cliente".

### T3-09 · "Segna come non venuto" prima della fedeltà

- **Origine:** requisiti (dettaglio dell'appuntamento in agenda) e tappa 4 (conferma di fine giornata con i timbri).
- **Opzioni:** solo nella conferma di fine giornata (tappa 4) · anche dal dettaglio già nella tappa 3.
- **Stato:** Fatto: anche dal dettaglio, da un'ora prima dell'inizio (regola della 0028): scrive solo lo stato `mancato`, che nella tappa 4 non darà il timbro. Nessun messaggio al cliente. Revisione del piano (13/12): confermata; "Era venuto" non manda un'altra conferma al cliente. Database fatto (migrazione 0032): `salone_segna_mancato` con "era venuto"; nessun messaggio in tutti e due i casi, con "era venuto" tornano solo i promemoria ancora futuri. App fatta (PR 14): "Segna come non venuto" da un'ora prima dell'inizio ed "Era venuto" nel dettaglio dell'agenda, senza conferma (si torna indietro con un tocco).

### T3-10 · Posti liberi nell'agenda

- **Origine:** schermate 22 e 25 ("7 posti liberi"). Un numero di posti dipende dal servizio (un posto da 20 minuti non è un posto da 60).
- **Opzioni:** numero di posti per il servizio più breve · "libero alle 16:00" per ogni barbiere e il solo conteggio degli appuntamenti nell'occhiello.
- **Stato:** Fatto, con la seconda, con il prima e dopo a Matteo nella PR dell'agenda (regola 5). Revisione del piano (13/12): confermata. Fatta nella vista "Giorno" (PR 12c, 13/12): "7 oggi · libero alle 16:00" sotto ogni barbiere e "26 appuntamenti" nell'occhiello; prima e dopo mandati a Matteo, si chiude con la sua risposta.

### T3-11 · Notifiche ai barbieri

- **Origine:** requisiti, tabella delle notifiche ("Nuova prenotazione o disdetta di un cliente · barbiere interessato · notifica · si può spegnere").
- **Opzioni:** per ogni cambiamento · solo per le azioni del cliente dall'app (prenota, sposta, disdice).
- **Stato:** Fatto: solo le azioni del cliente, solo notifica (niente email: quota di Sweego), due interruttori nel profilo dello staff accesi di partenza, testo con nome e iniziale del cognome. **Per l'informativa (ST-09):** il nome del cliente arriva al telefono del barbiere tramite Expo, come le notifiche dei clienti (T2-01). Revisione del piano (13/12): confermata; vale anche per Luigi, proprietario collegato alla sua scheda; spostamento tra due barbieri = "Disdetto" al primo e "Nuova prenotazione" al secondo; il postino controlla all'invio che il destinatario abbia ancora l'accesso. **Fatto nel database (PR 4, migrazione 0034):** tipi `staff_nuova`, `staff_spostata`, `staff_disdetta` solo push, preferenze `avvisi_staff_prenotazioni` e `avvisi_staff_modifiche` sul profilo (accese di partenza, nello scarico dei dati), scarti all'invio `avviso spento` e `non più dello staff`, nome breve del cliente solo in questi avvisi. **Per l'informativa (ST-09):** per lo staff, le due preferenze delle notifiche sul profilo; per i clienti, nome e iniziale del cognome nella notifica al barbiere con cui prenotano, via Expo. Resta alla PR 15 dell'app: canale Android `salone`, apertura di `/agenda/<id>` al tocco, interruttori nel profilo dello staff. App fatta (PR 15b): i tre tipi nell'elenco chiuso dell'app, canale Android "Salone" creato solo sui telefoni dello staff e tolto quando lo staff esce, tocco che apre l'agenda sul giorno e sul barbiere dell'appuntamento, avviso ignorato su un telefono dove ora c'è un cliente, interruttori "Nuove prenotazioni" e "Spostamenti e disdette" in "Il mio account" (solo per chi ha una colonna in agenda). Nessun dato nuovo per l'informativa oltre a quello già annotato.

### T3-12 · Barbiere disattivato con appuntamenti futuri

- **Origine:** specifica della tappa 3. Oggi un barbiere disattivato sparisce dalla prenotazione ma i suoi appuntamenti futuri restano, e i clienti non sanno niente.
- **Opzioni:** disattivare comunque · rifiutare finché ha appuntamenti futuri e passare dalla chiusura con avviso.
- **Stato:** Fatto, con la seconda; l'app porta alla chiusura già compilata da oggi all'ultimo appuntamento. Revisione del piano (13/12): confermata; il rifiuto sta in un trigger su `barbieri`, così vale anche per l'aggiornamento diretto. Fatto nel database (migrazione 0037): trigger `controlla_disattivazione_barbiere` sotto il lock del barbiere, hint `appuntamenti_futuri` con quanti e la fine dell'ultimo nel dettaglio (per la chiusura già compilata); come le altre regole del salone, il server (Studio, script) lo salta. Schermate fatte (PR 20b).

### T3-13 · Chi dà l'accesso al gestionale

- **Origine:** requisiti ("Chi può entrare: il proprietario lo dà e lo toglie"). Fino alla tappa 3 i ruoli si davano solo con l'SQL.
- **Opzioni:** invito per email con un collegamento · ricerca per email esatta di un account già registrato.
- **Stato:** Deciso: la seconda (niente email in più, nessun collegamento da proteggere): il barbiere si registra come un cliente, Luigi scrive la sua email esatta e sceglie il ruolo. L'ultimo proprietario non si può togliere; il primo si dà ancora con l'SQL della guida. Sicurezza: la ricerca non suggerisce indirizzi e risponde solo "nessun account con questa email". Revisione del piano (13/12): confermata; solo email confermate; un account può essere proprietario e barbiere insieme (Luigi); un barbiere può eliminare il proprio account dall'app (App Store 5.1.1(v), GDPR art. 17), il ruolo si toglie da solo; resta bloccato solo l'ultimo proprietario. **Per l'informativa (ST-09):** lo staff elimina il proprio account come i clienti. Fatto nel database (migrazione 0037): `staff()`, `aggiungi_staff(email, proprietario, barbiere)` (anche per cambiare l'accesso: chiamata due volte uguale non cambia niente), `togli_staff(utente)`, sotto il lock consultivo "staff"; un'email non confermata riceve `email_non_confermata` (il proprietario sa già chi sono i suoi clienti, e così sa cosa chiedere al barbiere). Ogni aggiunta, cambio e rimozione va nel registro `private.storico_staff` (chi, a chi, prima e dopo, quando), 24 mesi. **Per l'informativa dello staff (ST-09):** registro degli accessi dati e tolti, 24 mesi, legittimo interesse del salone. Il registro è nello scarico dei dati (`esporta_miei_dati`, voce `registro_accessi_staff`: le righe su di sé e quelle fatte da sé, senza id né email di altri; art. 15). Schermate fatte con la PR 21 ("Chi può entrare" in Salone, guida del gestionale).

### T3-15 · Scheda del barbiere che elimina l'account

- **Origine:** revisione della PR 1 della tappa 3 (migrazione 0030): un barbiere che elimina il proprio account perde ruolo e collegamento, ma la sua scheda (nome, foto, specialità) resta pubblica e prenotabile.
- **Opzioni:** la scheda resta finché il proprietario non la disattiva dal gestionale · la scheda si disattiva da sola e la foto si toglie all'eliminazione dell'account.
- **Stato:** Fatto, con la prima. La scheda è un dato del salone, non dell'account: un barbiere può eliminare l'app e continuare a lavorare (base giuridica: il rapporto di lavoro, non il consenso), e disattivarla da sola toglierebbe i suoi appuntamenti dalle prenotazioni senza che il salone lo sappia. Quando un barbiere lascia il salone, il proprietario la disattiva e ne toglie la foto dal gestionale (tappa 3, PR della gestione dello staff); lo dice la guida del gestionale. **Per l'informativa dello staff (ST-09):** nome e foto del barbiere sono pubblici nell'app finché lavora nel salone.

### T3-17 · Durata per barbiere e buchi nell'agenda

- **Origine:** Matteo (13/12): tre barbieri su quattro fanno il taglio in 30 minuti, uno in 45; il prezzo resta uguale; non devono restare buchi inutilizzabili nell'agenda.
- **Opzioni:** durata solo per servizio · durata per barbiere (facoltativa) · durata e prezzo per barbiere. Per i buchi: nessun controllo · nascondere al cliente gli orari che lasciano uno spazio più corto del servizio più breve del barbiere · obbligare lo staff come il cliente.
- **Stato:** Database fatto (migrazione 0040). Durata per barbiere facoltativa in `barbieri_servizi.durata_minuti`, prezzo del servizio uguale per tutti; gli appuntamenti già presi non cambiano. Il cliente vede e prenota solo orari che lasciano prima e dopo niente o almeno il servizio più breve del barbiere (eccezioni: spazio nel passato, spazio troppo corto con il primo o l'ultimo orario prenotabile); lo staff vede l'avviso `lascia_buco` e prenota lo stesso. Revisione critica (`/mnt/project-files/handoff/tappa-3/REVISIONE-durata-barbiere.md`): corretto prima dell'unione un caso in cui uno spazio prenotabile non offriva nessun orario ("troppo corto" ora si conta sulla griglia; dove il servizio ci sta almeno un orario esce sempre, provato su più di 40.000 spazi). App del cliente fatta (PR 152): durata del barbiere nel riepilogo ("30–45 min" con "Chiunque" e durate diverse), nella cache e nel calendario; "Chiunque" prova il barbiere successivo su `lascia_buco`. Da fare nell'app: durata del barbiere nel modulo del servizio (thread delle schermate del Salone, 0041), avviso del buco nella scelta dell'orario dello staff; nella guida del gestionale, accanto al passo, che con un passo di 30 il barbiere da 45 minuti perde 15 minuti a ogni appuntamento. **Per l'informativa:** nessun dato personale nuovo. **Store:** nessun impatto.

### T3-14 · Allarmi della VPS

- **Origine:** report finale della tappa 2: postino fermo, credenziali push o SMTP sbagliate e quota di Sweego vicino al limite oggi si scoprono solo guardando a mano.
- **Opzioni:** il canale di avvisi che la VPS usa già per gli altri servizi · un servizio esterno di monitoraggio · email a Matteo con Sweego (consuma la stessa quota che deve sorvegliare).
- **Stato:** Deciso (PR 9 della tappa 3, thread "Attivare gli allarmi della VPS"): **Telegram**, il canale che la VPS usa già per i suoi avvisi (risposte della chat della VPS: "avvisi su Telegram ed email", Beszel per macchina e container), ma con un bot e una chat solo per Galluccio: il bot della VPS è di un'altra piattaforma (Matteo, 15/12). Il bot si crea con BotFather all'installazione (passi nella guida di produzione). Scartata l'email con Sweego: consuma la quota che deve sorvegliare e tace proprio quando SMTP è rotto. `infra/scripts/controlli.sh` ogni 5 minuti (timer di systemd): postino non in salute, database che non risponde, messaggio in coda da più di 15 minuti, email del giorno (postino + Auth) all'80% della quota di Sweego, disco sotto il 15%, eventi di errore del postino; un avviso per problema ripetuto al più ogni 6 ore e uno quando torna a posto. Token e chat nel file dei segreti della VPS, mai nella repo. Budget giornaliero del postino già fatto (PR 8, `email_al_giorno` 60). Il passaggio al piano a pagamento di Sweego resta una scelta di Matteo all'apertura (VPS-02). **Per l'informativa (ST-09):** niente, gli avvisi contengono solo nomi di eventi e numeri, nessun dato dei clienti arriva a Telegram.
- **Avvisi al proprietario (Matteo, 15/12, scheda "Telegram, collegato dal gestionale"):** tutto provvisorio finché non si cambia VPS, e gli avvisi vanno anche al proprietario, gestiti dalle impostazioni. Il proprietario collega la sua chat dal gestionale (Salone, Avvisi su Telegram) con un codice di 15 minuti e il pulsante Avvia del bot, e riceve con parole sue solo gli avvisi che lo riguardano (notifiche ferme o in ritardo, email quasi finite); Matteo riceve tutto. Chi riceve sta nel database (migrazione 0049) e segue backup e ripristino; sulla VPS nuova bastano token e timer. **Per l'informativa dello staff (ST-09, T3-08):** l'id della chat Telegram del proprietario che si collega è un dato personale: base giuridica il suo consenso (lo attiva lui, GDPR art. 6.1.a), revocabile in ogni momento con "Scollega" o bloccando il bot, tolto se perde il ruolo o elimina l'account, presente nello scarico dei dati. Telegram (Telegram Messenger Inc., fuori dall'UE) riceve l'id della chat e i testi degli avvisi, senza dati dei clienti: va citato come destinatario nell'informativa dello staff.
- **Revisione finale della tappa 3 (`/mnt/project-files/handoff/tappa-3/REVISIONE-finale-allarmi-telegram.md`), correzioni fatte (PR "allarmi e avvisi Telegram", migrazione 0052):**
  - **Trasferimento fuori dall'UE (art. 44 e seguenti):** per la Bot API Telegram non firma un DPA, non offre clausole contrattuali standard e il paese non ha una decisione di adeguatezza. La base del trasferimento è quindi la deroga dell'**art. 49.1.a: consenso esplicito e informato**. La schermata lo chiede prima del tocco su "Collega Telegram": "Telegram è un servizio fuori dall'Unione europea: collegando, accetti che riceva il numero della tua chat e il testo degli avvisi." Il consenso si ritira con Scollega o bloccando il bot. È adatto a un trasferimento occasionale e facoltativo come questo, non a un uso sistematico. **Per l'informativa dello staff (ST-09, T3-08):** Telegram come destinatario fuori dall'UE, base del trasferimento art. 49.1.a, cosa riceve (id della chat, testi degli avvisi senza dati dei clienti), i rischi (nessuna garanzia equivalente al GDPR), come ritirare il consenso. **Limite:** se un giorno il ruolo di proprietario andasse a un dipendente, il consenso di un dipendente verso il datore di lavoro è debole (linee guida EDPB 05/2020). Resta difendibile solo perché è davvero facoltativo, senza conseguenze per chi non collega e con Matteo che riceve comunque tutto. Se servisse un canale per i dipendenti, va scelto uno nell'UE.
  - **Store (ST-09):** l'app non raccoglie l'id della chat: lo manda Telegram al server quando il proprietario preme Avvia, e l'app mostra solo le ultime quattro cifre. Per App Store (privacy label) e Google Play (sicurezza dei dati) non è un dato raccolto dall'app e non va dichiarato. Riguarda in ogni caso solo gli account dello staff. Da ricontrollare con `app-store-compliance` prima dell'invio.
  - **Collegamento più robusto:** l'offset del collegamento in `telegram/` (il giro dei controlli lo cancellava); raffiche di messaggi al bot (offset salvato a ogni messaggio, tetto di risposte, una risposta ogni 10 minuti per chat, `curl` di 5 secondi senza nuovi tentativi, silenzio al primo 429, limite di tempo per giro); un errore del database su un messaggio non ferma più gli altri (saltato dopo 3 giri). Una chat sostituita da un nuovo collegamento riceve un messaggio e il gestionale mostra le ultime cifre della chat. Avvisi al proprietario: mai ripetuti, "a posto" dopo 15 minuti di calma, fascia di silenzio dalle 21 alle 8 nel fuso del salone, indipendenti dall'invio al tecnico. Nel gestionale: la pagina smette di rileggersi a chat collegata o a link scaduto; sul sito il link si apre con un secondo tocco (il browser blocca le finestre aperte dopo un'attesa); l'elenco non fa leggere il punto al lettore di schermo.
  - **Operativo:** `/setjoingroups` su Disable a BotFather; la lettura manuale dell'id della chat solo prima di accendere il timer del collegamento (o fermandolo); controllo dei permessi di `/opt/apps/galluccio` (solo root può scriverci). Tutto nella guida di produzione, Allarmi, e nei controlli prima dell'apertura.

### T3-16 · Posizione del salone nei contatti

- **Origine:** specifica della tappa 3, "Contatti e mappa": coordinate "con «Usa la posizione del salone» dalla mappa del telefono, facoltativo".
- **Opzioni:** pulsante che legge la posizione del telefono (permesso di localizzazione) · coordinate incollate dalla mappa.
- **Stato:** Deciso (PR 21, thread "Contatti, regole e accessi"): coordinate incollate ("40.78123, 14.63745" da Google Maps), facoltative. Le Indicazioni cercano già l'indirizzo (report di prova 0.2.0, P2): le coordinate servono solo se la mappa non lo trova. Il permesso di localizzazione andrebbe dichiarato negli store e nell'informativa, e il proprietario dovrebbe essere davanti al salone, per un dato che si scrive una volta sola. **Per l'informativa (ST-09):** niente, i contatti sono dati del salone e l'app non legge la posizione di nessuno.

### T3-20 · Servizio con appuntamenti: eliminare o nascondere

- **Origine:** schermate "Servizi e prezzi" (PR 20a, thread "Costruire le schermate del Salone"): il proprietario vuole togliere un servizio che ha già avuto appuntamenti.
- **Opzioni:** eliminarlo insieme ai suoi appuntamenti · non eliminarlo e proporre di nasconderlo ai clienti.
- **Stato:** Deciso con la seconda (migrazione 0041, `elimina_servizio` risponde `ha_appuntamenti`). Lo storico dei clienti, la carta fedeltà e i numeri del salone hanno bisogno del servizio: si elimina solo un servizio mai prenotato (uno appena aggiunto per sbaglio); gli altri si nascondono, e gli appuntamenti futuri restano in agenda (i clienti possono disdirli ma non spostarli), con una conferma che dice quanti sono. Il listino ufficiale (T3-01) si inserisce e si cambia da qui. **Per l'informativa (ST-09):** niente, servizi e prezzi sono dati del salone.

### T3-21 · Orari: cosa vede il barbiere

- **Origine:** specifica della tappa 3, "Orari, chiusure e assenze" (schermata 38): il barbiere vede gli orari in sola lettura (F1-07). La RLS gli fa leggere l'orario base di tutti (`orari_settimanali`), ma dei periodi solo i suoi e quelli del salone (`periodi_orario`).
- **Opzioni:** pillole di tutti i barbieri con il solo orario base · solo "Salone" e la sua · allargare la RLS dei periodi a tutto lo staff.
- **Stato:** Deciso nell'app (PR 19, thread "Costruire le schermate del Salone"): "Salone" e la sua, aperta sulla sua. Un orario base senza i periodi direbbe il falso (a Natale un collega lavora con un altro orario), e l'orario di lavoro di un collega al barbiere non serve: gli appuntamenti di tutti li vede già nell'agenda (minimizzazione, GDPR art. 5). **Deciso nel database (revisione critica delle schermate del Salone, migrazione 0043):** prima `orari_settimanali` era leggibile da chiunque (policy "orari: tutti leggono" della 0003, nata quando c'era solo l'orario del salone), quindi con la chiave pubblica si leggevano le fasce di ogni barbiere. Ora il visitatore e il cliente leggono solo l'orario base del salone; le fasce dei barbieri e dei periodi le legge lo staff con la regola dei periodi (il proprietario tutte, il barbiere le sue e quelle del salone). Ai clienti non manca niente: orari liberi, primi posti e orario del salone passano da funzioni security definer, e la prenotazione dal trigger security definer (provato in `0043_orari_staff_e_fuori_orario.test.sql`). Nella stessa migrazione `appuntamenti_fuori_orario` dà al barbiere solo i suoi, filtrati prima del taglio. **Per l'informativa dello staff (ST-09):** gli orari di lavoro dei barbieri li vedono solo il proprietario e il barbiere stesso; ai clienti arrivano solo gli orari liberi.

### T3-22 · Foto dei barbieri dal telefono

- **Origine:** schermate "Barbieri" (PR 20b, thread "Costruire le schermate del Salone"): il proprietario mette nome e foto di ogni barbiere, che i clienti vedono in Home e quando prenotano.
- **Opzioni:** foto scattata o scelta dal telefono del proprietario · foto caricate solo a mano dal server.
- **Stato:** Deciso con la prima. La foto si ritaglia quadrata, si ridimensiona a 1024 px e si salva in WebP sul telefono prima di caricarla (niente metadati della fotocamera); nome sempre nuovo, la vecchia si cancella dopo il salvataggio. Fotocamera chiesta solo al tocco, galleria con il selettore di sistema (nessun permesso), microfono escluso. Il salvataggio fa i passi foto, riga, foto vecchia, servizi senza transazione: se i servizi falliscono (anche per la rete) la riga resta e il modulo rimanda solo i servizi, senza un secondo barbiere. **Foto tolta = file cancellato** (revisione critica, 14/12): la vecchia si cancella appena la riga non la indica più, e i file rimasti orfani li toglie una pulizia all'apertura dell'elenco dei barbieri (più vecchi di un'ora). Su Safari, che non scrive WebP, la foto si carica in JPEG. Disattivare un barbiere con appuntamenti futuri apre per ora la sua agenda; la chiusura già compilata (T3-12) arriva con la PR delle chiusure. **Per l'informativa dello staff (ST-09):** nome e foto del barbiere sono pubblici nell'app; la foto si mette solo con il consenso del barbiere (GDPR art. 6.1.a e diritto all'immagine, art. 96 L. 633/1941) e si toglie su sua richiesta. **Consenso dei quattro barbieri** (Luigi G., Vincenzo V., Vincenzo I., Emanuele I.): riferito da Matteo il 28/12/2026; resta da conservare per iscritto in salone, perché il GDPR chiede di poterlo dimostrare (art. 7.1). Le foto vere stanno nello Storage e nella cartella del progetto, mai nella repo. **Per gli store:** App Store "Foto" e Google Play "Foto e video" come contenuto caricato per la funzionalità dell'app; permesso della fotocamera con il testo in italiano.

### T3-23 · Tetto delle email: chi conta e quando riparte

- **Origine:** PR 8 della tappa 3 (thread "Inviare gli avvisi delle chiusure"), revisione del piano B6: una chiusura grande non deve esaurire le 100 email al giorno di Sweego gratuito, condivise con i codici di Auth.
- **Opzioni:** contare solo le email partite davvero · contare ogni email provata (prenotazione prima dell'invio, sotto lock) · ripartire a mezzanotte o al mattino.
- **Stato:** Deciso (tecnico, 14/12/2026): ogni email provata si conta prima di partire (migrazione 0042, `prenota_email`), così due postini insieme non sforano e un invio dall'esito incerto non mangia la quota di Auth; oltre il tetto la push parte subito e l'email il giorno dopo alle 8 ora del salone; dopo tre giorni di attesa si rinuncia all'email. Lo stesso conteggio dell'anteprima della chiusura. Privacy: nessun dato nuovo, `email_inviata_il` è solo un'ora nella coda (righe chiuse cancellate dopo 30 giorni, T2-08); l'allegato `.ics` di annullamento contiene gli stessi dati della conferma (servizio, barbiere, data, indirizzo del salone), mai il motivo della chiusura. Revisione critica (14/12/2026, `handoff/tappa-3/REVISIONE-postino-chiusure.md`): oltre il tetto prima le email di chi non ha telefoni, poi l'appuntamento più vicino (ordine di `prendi_lotto`); nessuna email rimandata se domani alle 8 l'appuntamento è già iniziato; anteprima e riepilogo della chiusura dicono chi chiamare; il `.ics` di annullamento porta il destinatario come `ATTENDEE` (RFC 5546). Gli avvisi di inattività entrano nel tetto con la 0044 (contano insieme alle notifiche, solo nella prima metà del tetto; l'attesa per il tetto non segna `avvisi_in_ritardo` finché almeno un avviso al giorno parte). Resta aperto per la prova della tappa: il `.ics` di annullamento provato a mano su Google Calendar e Calendario Apple.

### T3-24 · Sposta dal gestionale mentre un altro cambia lo stesso appuntamento

- **Origine:** revisione critica R2 della PR 16 (nuovo appuntamento e Sposta, `/mnt/project-files/handoff/tappa-3/REVISIONE-nuovo-appuntamento-sposta.md`): lo spostamento mandava la versione dell'ultima lettura, che il tempo reale aggiorna da sola, e poteva così sovrascrivere senza dirlo il cambio fatto da un altro (per esempio rimettere il servizio di prima).
- **Opzioni:** versione dell'ultima lettura (ultimo che salva vince) · versione da cui si è partiti, con il rifiuto `appuntamento_cambiato` e poi i valori di adesso dove chi sposta non ha toccato niente · ricominciare da capo dopo ogni rifiuto.
- **Stato:** Deciso (tecnico, 14/12/2026) con la seconda: è il motivo per cui la versione esiste, e chi sposta non perde la scelta già fatta. Con la stessa revisione anche l'avviso del buco nella scelta dell'orario dello staff (T3-17): gli orari con `lascia_buco` hanno il filo tratteggiato e una riga che lo spiega. **Per l'informativa:** nessun dato personale nuovo. **Store:** nessun impatto.

### T3-25 · Chiusure: conteggi nell'elenco e "Solo alcune ore"

- **Origine:** PR 18 della tappa 3 (thread "Costruire la schermata delle chiusure"): l'elenco deve dire "9 clienti avvisati, 2 da chiamare" per ogni chiusura, e "Solo alcune ore" deve valere anche su più giorni.
- **Opzioni (conteggi):** un `riepilogo_chiusura` per riga · i conteggi dentro `chiusure_salone` per il proprietario (migrazione 0047) · nessun conteggio nell'elenco. **Opzioni (ore):** ore uguali ogni giorno · "Dalle" del primo giorno e "Alle" dell'ultimo (una chiusura sola, continua) · ore solo per un giorno.
- **Stato:** Deciso (tecnico, 14/12/2026): conteggi in `chiusure_salone` (una richiesta per tutto l'elenco, stessa regola del riepilogo), al barbiere `null` come il motivo; ore "dalle del primo giorno alle dell'ultimo", perché una chiusura è un intervallo solo nel database (ore uguali ogni giorno sarebbero più chiusure, con più riepiloghi) e il modulo lo scrive sotto l'interruttore e sopra i due campi ("Dalle, gio 10 dicembre", "Alle, ven 11 dicembre"). Le festività si chiudono una per volta, ognuna con il suo riepilogo e il nome della festa come motivo. Il testo "Cosa leggono" è quello del postino (`servizi/postino/src/testi.ts`), non quello di esempio della specifica. **Per l'informativa:** nessun dato personale nuovo (i conteggi sono numeri; nomi e telefoni dei clienti restano solo nel riepilogo del proprietario, come dalla 0035). **Store:** nessun impatto (nessun permesso nuovo; la chiamata usa `tel:`).

### T3-26 · Chiusure: festività di quest'anno e risposta persa

- **Origine:** revisione critica della PR 175 (schermata delle chiusure, `/mnt/project-files/handoff/tappa-3/REVISIONE-chiusure.md`). Le festività si proponevano solo per l'anno dopo: con l'app usata per la prima volta a metà anno quelle rimaste dell'anno in corso non si proponevano mai. E una chiusura la cui risposta si perdeva (rete, tempo massimo) diceva "niente è stato chiuso" anche se il server aveva chiuso, e un nuovo tocco creava una chiusura doppia.
- **Opzioni (festività):** solo l'anno dopo · prima quest'anno se da oggi a fine anno non c'è nessuna chiusura del salone, poi l'anno dopo. **Opzioni (risposta persa):** messaggio prudente · verifica nell'app (rilegge le chiusure e cerca quella uguale) · chiusura idempotente nel database (migrazione).
- **Stato:** Deciso (tecnico, 14/12/2026): festività di quest'anno prima, con la stessa regola dell'anno dopo; verifica nell'app, senza migrazione (una chiusura identica già presente vuol dire comunque che quei giorni sono chiusi), con `esito_incerto` quando non si riesce a guardare. **Per l'informativa:** nessun dato personale nuovo (il riepilogo mostra al proprietario il telefono che riceveva già dalla 0035). **Store:** nessun impatto.

### T3-28 · App in orizzontale e su iPad

- **Origine:** revisione critica di fine tappa 3 (`/mnt/project-files/handoff/tappa-3/REVISIONE-finale.md`). Le schermate si adattavano già a tablet e telefono girato, ma la configurazione bloccava l'app in verticale e su iPad la faceva girare come app da iPhone ingrandita: l'agenda larga si vedeva solo sul sito.
- **Opzioni:** lasciare il blocco in verticale · orizzontale e iPad veri (`orientation: 'default'`, `ios.supportsTablet`).
- **Stato:** Deciso (23/12/2026) con la seconda, per la regola di Matteo su ogni dispositivo. Le prove automatiche coprono già queste grandezze; resta la prova su un iPad e un telefono veri girati. **Per gli store:** l'App Store chiede anche le schermate dell'iPad. **Per l'informativa:** nessun dato personale.

### T3-27 · Casi del database accettati alla fine della tappa 3

- **Origine:** revisione critica di fine tappa 3 (`/mnt/project-files/handoff/tappa-3/REVISIONE-finale.md`). La migrazione 0050 corregge i problemi veri; questi restano come sono, con il motivo.
- **Opzioni:** correggerli tutti · tenere quelli rari o senza danno, scritti qui.
- **Stato:** Deciso (tecnico, 23/12/2026) con la seconda.
  - **Modifica diretta del proprietario durante una chiusura.** L'app non scrive mai direttamente sulla tabella: succede solo da Studio. Un lock preso dal trigger invertirebbe l'ordine dei lock e creerebbe stalli tra le funzioni vere.
  - **Telefono visibile al barbiere per 30 giorni.** Chi crea e annulla un appuntamento per un cliente rivede il suo telefono. È staff autorizzato e l'operazione resta nel registro delle modifiche (T3-08).
  - **Riepilogo di una chiusura.** Un cliente che ha riprenotato non compare tra quelli da chiamare, anche se l'avviso non gli è arrivato: ha già un appuntamento nuovo.
  - **Scarico dei dati dello staff.** Non elenca le schede e le serie che la persona ha creato: contengono dati di altri clienti.
  - **Elenchi oltre 1000 righe.** `annullati_salone` (un giorno) e `miei_appuntamenti` (un cliente) si fermano a 1000: numeri che il salone non raggiunge.
  - **Per l'informativa:** nessun dato personale nuovo. **Store:** nessun impatto.

### T3-29 · Altezza degli appuntamenti brevi in agenda

- **Origine:** revisione grafica e di accessibilità della 0.3.0 (0.3.0-P23): nella vista Giorno un appuntamento da 20 minuti è alto 22 punti, sotto i 24 di WCAG 2.5.8 e i nostri 44.
- **Opzioni:** più alti (quarto d'ora di 24 punti) · un po' più alti (20) · come sono (18).
- **Stato:** Deciso (Matteo, 24/12/2026) con la terza: si vedono più ore insieme. Chi ha difficoltà a toccarli usa la vista Elenco, che apre gli stessi appuntamenti con righe grandi. Per cambiare idea basta il token `agenda.quarto`.

## Home e barra del menu (24/12/2026)

### HB-01 · Barra del menu con le sole icone

- **Origine:** Matteo, prova della 0.3.0 sull'iPhone: barra di vetro come nelle app aggiornate a iOS 26, "proviamo a togliere le scritte".
- **Opzioni:** sole icone; icone e nomi; sole icone con il nome sotto la voce aperta.
- **Stato:** Unita con le sole icone, che a Matteo piacciono (24/12/2026), per il cliente e per il gestionale. Il punto debole è "Carta", la meno ovvia. Lo screen reader legge sempre il nome. **Chiuso (Matteo, 25/12/2026):** solo icone anche nel gestionale, per continuità; i nomi si aggiungono se li chiede il salone. Il vetro, visto sull'iPhone, gli va bene così.

### HB-02 · Vetro su Android

- **Origine:** il Liquid Glass esiste solo su iOS 26 e successivi.
- **Opzioni:** sfocatura su tutti gli Android; sfocatura solo da Android 12; mai.
- **Stato:** Scelta la sfocatura solo da Android 12 e sugli iPhone precedenti a iOS 26 (`expo-blur`); sugli Android più vecchi fondo pieno, perché lì sfocare è lento. Fatto (25/12/2026). **Da fare:** non è ancora stato visto su un telefono vero. Alla prima prova su Android va misurato lo scorrimento di Home e Agenda su un telefono economico con Android 12 o più recente; se scatta si torna al fondo pieno alzando `androidCheSfoca` in `src/components/vetro/index.tsx`. Nessun dato personale coinvolto: il vetro è disegnato sul telefono.

## Tappa 4 (fedeltà)

Dalla [specifica](spec/tappa-4-fedelta.md) e dal [piano](piano/tappa-4-fedelta.md) del 23/12/2026.

### T4-01 · Tagli fatti con il premio non ancora usato

- **Origine:** specifica della tappa 4. I requisiti dicono "la carta riparte da zero" ma non cosa succede a chi torna a tagliarsi i capelli con la carta già piena.
- **Opzioni:** contano per la carta successiva (consigliata: nessuno perde timbri perché ha aspettato) · si perdono finché il premio non è usato.
- **Stato:** Deciso da Matteo (24/12/2026) con la seconda: si perdono e, usato il premio, si riparte da zero. Tre conseguenze decise da noi: vale il momento della conferma e non l'ora del taglio, quindi chi usa lo sconto in salone e viene confermato la sera prende il primo timbro della carta nuova; i timbri persi restano nel registro legati al premio, così un errore si annulla per intero; il cliente lo legge prima, nella notifica, sulla carta e nei termini d'uso. **Per i termini:** a carta piena i tagli non danno timbri finché lo sconto non è usato (PR 11).

### T4-02 · Come si contano i timbri

- **Origine:** specifica della tappa 4.
- **Opzioni:** un numero solo da aumentare e diminuire · contare ogni volta gli appuntamenti svolti · registro dei movimenti più il totale.
- **Stato:** Deciso (tecnico, 23/12/2026) con la terza. Il numero solo non spiega le correzioni e si sbaglia con due conferme insieme; contare ogni volta non regge timbri a mano, premi usati e cambi del numero di timbri. Il premio è una riga a parte con lo sconto promesso, così un cambio nelle impostazioni non tocca chi l'ha già guadagnato. **Per l'informativa:** movimenti della carta (tipo, quantità, data), conservati quanto l'account o la scheda; base giuridica il contratto per chi ha l'account, il legittimo interesse del salone per chi non ha l'app, che lo legge nel testo breve in salone (T3-06). La carta entra anche nei termini d'uso (PR 11).

### T4-03 · Chi aggiunge e toglie timbri a mano

- **Origine:** i requisiti si contraddicevano: la tabella dei permessi dice barbiere e proprietario, il testo solo il proprietario.
- **Opzioni:** solo il proprietario · tutti e due, con chi l'ha fatto scritto nel registro.
- **Stato:** Deciso (23/12/2026) con la seconda, come la tabella e come il QR del premio. Vale anche per "Usa il premio senza QR", che serve a chi non ha l'app o ha il telefono scarico. **Per l'informativa dello staff:** il registro dice chi ha dato, tolto o usato, per 24 mesi (come T3-08), e ognuno ritrova le proprie operazioni nello scarico dei dati. Dalla 0061 (revisione R1) restano anche gli usi poi rimessi: prima "Rimetti il premio" cancellava chi lo aveva usato, e lo stesso sconto si poteva dare più volte senza lasciare traccia.

### T4-04 · Chi collega una scheda senza app a un account

- **Origine:** F1-16, specifica della tappa 4.
- **Opzioni:** barbiere e proprietario · solo il proprietario · automatico quando il telefono è lo stesso.
- **Stato:** Deciso (23/12/2026) con la seconda. Passa la storia di una persona a un account e non si annulla. Automatico no: il telefono scritto nel profilo non è verificato, chiunque potrebbe scrivere quello di un altro. **Per l'informativa:** gli appuntamenti segnati dal salone prima della registrazione possono passare sull'account, a cura del salone.

### T4-05 · Codice del premio

- **Origine:** ST-03, requisiti ("firmato dal server").
- **Opzioni:** gettone firmato che si verifica da solo · codice casuale tenuto nel database.
- **Stato:** Deciso (tecnico, 23/12/2026) con la seconda: "una volta sola" e "riaprire spegne quello di prima" chiedono comunque il database, quindi la firma non aggiunge niente. Otto caratteri, gli stessi nel QR e scritti sotto, 2 minuti, 5 dalla lettura per applicarlo; dentro quei 5 minuti il rinnovo sul telefono del cliente tiene lo stesso codice. **Per l'informativa:** nessun dato personale nel QR; codici cancellati dopo un giorno. **Nell'app (PR 12, 24/12/2026):** cinque rinnovi da soli, poi "Mostra di nuovo"; il tempo si conta con le due ore della risposta del server.

### T4-06 · Messaggi non legati a un appuntamento

- **Origine:** specifica della tappa 4: "premio pronto" e promemoria di fine giornata non hanno un appuntamento, e la coda lo chiede.
- **Opzioni:** una seconda coda · la stessa coda con l'appuntamento facoltativo.
- **Stato:** Deciso (tecnico, 23/12/2026) con la seconda ([ADR 0005](adr/0005-notifiche-coda-e-postino.md)): tentativi, ricevute, telefoni non validi e tetto delle email valgono già. I test di oggi della coda devono passare senza modifiche, elenchi dei permessi a parte. Il premio non si annuncia tra le 21 e le 9, e la notifica non nomina lo sconto (App Store 4.5.4). **Per l'informativa (ST-09):** Expo riceve anche che la carta fedeltà del cliente è piena (numero di timbri, mai lo sconto); è un messaggio di servizio che si spegne dal profilo (`avviso_premio`), e la scelta si conserva finché c'è l'account. Il promemoria di fine giornata va solo al proprietario (Expo e Sweego) e porta solo un numero.

### T4-07 · Leggere il QR dal sito

- **Origine:** specifica della tappa 4. Nel browser `expo-camera` scarica il lettore da una CDN esterna quando il browser non ne ha uno, contro SW-04.
- **Opzioni:** lettore ospitato da noi (circa 1 MB) · sul sito solo il codice scritto a mano.
- **Stato:** Deciso (tecnico, 23/12/2026) con la seconda: in salone il QR si legge con il telefono o l'iPad. La prima resta possibile. **Per gli store:** su Android il lettore è ML Kit, che manda a Google dati tecnici e d'uso: va in "Sicurezza dei dati" ([cosa dichiarare](guida/privacy-e-store.md#schede-degli-store)) e nell'informativa. Niente microfono nel manifest; il lettore di documenti di Google, acceso di partenza, è spento.

### T4-08 · Movimento della carta

- **Origine:** ST-02, T1-03.
- **Opzioni:** Reanimated e Gesture Handler · Skia · three.js con expo-gl.
- **Stato:** Deciso (tecnico, 23/12/2026) con la prima. Il prototipo approvato (F1-17) è fatto così, il sito non carica niente in più. Sul sito, con il processore rallentato 4 volte, tiene 60 fotogrammi al secondo ([misure](adr/0004-animazioni-dell-apertura.md#carta-fedeltà)); resta aperta la conferma sull'emulatore e su un telefono Android vero. Sotto soglia si tolgono riflesso e ombra mobile, poi Skia sui telefoni.

### T4-09 · Operazioni a premio

- **Origine:** compliance della tappa 4 (DPR 430/2001).
- **Opzioni:** sconto in percentuale su un prodotto a scelta · premi liberi (omaggi), con regolamento e cauzione.
- **Stato:** Deciso, con la prima. Tesi riletta sulle fonti ufficiali nella revisione del piano (23/12/2026) e confermata, con due appigli all'art. 6, comma 1: la lettera c) (sconti su un prodotto di genere diverso, se non servono a promuoverlo) e la c-bis) (buoni per una spesa successiva nello stesso punto vendita, limitabili solo per categorie e con ampia scelta: [FAQ 62](https://www.mimit.gov.it/images/stories/FAQ_a_gennaio_2024-2.pdf)). Per questo il prodotto lo sceglie il cliente, l'app non accosta mai lo sconto a un prodotto della vetrina (vale per la tappa 5) e ai clienti dice "sconto", non "premio". **Chiuso (30/12/2026):** FAQ rilette, resta così ([risposta](guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)). Regge finché lo sconto vale su qualunque prodotto a scelta: limitarlo a prodotti precisi lo farebbe diventare un'operazione a premio. Lo sconto di compleanno è sullo stesso genere di servizio. L'alternativa di riserva è lo sconto su un taglio, che cambierebbe F1-05 e quindi la decide Matteo.

## Tappa 5 (avvisi e contenuti)

Dalla [specifica](spec/tappa-5-avvisi-e-contenuti.md) e dal [piano](piano/tappa-5-avvisi-e-contenuti.md) del 25/12/2026.

### T5-01 · Avvisi scelti in base agli appuntamenti

- **Origine:** requisiti, "non ti vediamo da 5 settimane" e "clienti di un barbiere". Scegliere le persone da quando vengono e con chi è profilazione: il Garante vuole un consenso specifico, distinto da quello per la pubblicità ([24/2/2005](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/1103045), [linee guida 4/7/2013](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/2542348)). Il testo di oggi non lo copre, di proposito (T1-19).
- **Opzioni:** un secondo consenso facoltativo · solo avvisi uguali per tutti · un consenso unico più ampio, da richiedere a chi è già iscritto.
- **Stato:** Deciso da Matteo (25/12/2026) con la prima. Spento di partenza, solo nel profilo, sotto "Offerte e sorprese". Senza, il cliente riceve solo avvisi per tutti e auguri. **Per l'informativa (ST-09):** finalità a parte, base il consenso, dati usati (date degli appuntamenti e barbiere, al più degli ultimi 12 mesi), come si spegne. **Nell'app (PR 12):** seconda riga in Notifiche, visibile solo con la prima accesa; spegnendo la prima l'app dice che si è spenta anche la seconda. Informativa provvisoria aggiornata. Sotto i 18 anni vedi T5-15.

### T5-02 · Prova dei consensi

- **Origine:** specifica della tappa 5. Oggi il profilo tiene solo la data dell'ultimo cambio; il GDPR (art. 7.1) chiede di poter dimostrare il consenso.
- **Opzioni:** solo la data, come ora · un registro a cui si aggiunge soltanto.
- **Stato:** Deciso (tecnico, 25/12/2026) con la seconda, costruita nella PR 1 (migrazione 0080). Chi ha già scelto parte da una riga con la data che c'è. Ogni riga dice anche quale versione del testo era sullo schermo; l'email confermata con il codice lega la scelta a una persona, quindi la spunta si riscrive subito dopo il codice: resta alla PR 12, **prima che parta qualunque avviso**. **Per l'informativa (ST-09):** storia dei consensi (quale, quando, da dove, con quale testo), conservata quanto l'account. Se tenerla per un periodo anche dopo l'eliminazione, a difesa del salone, lo valutiamo noi con ST-09. **Nell'app (PR 12, fatto):** testi e versioni in `src/lib/consensi/testi.ts`, bloccati da un test; la spunta si riscrive insieme alla conferma del codice. Se quel passo non riesce decide la migrazione 0090, che va unita **prima del primo avviso**.

### T5-03 · Come si contano i due avvisi al mese

- **Origine:** requisiti, "al massimo due messaggi promozionali al mese per cliente".
- **Opzioni:** mese del calendario · 30 giorni che scorrono; auguri dentro o fuori dal conto.
- **Stato:** Deciso (25/12/2026): 30 giorni che scorrono, auguri compresi, perché portano uno sconto o invitano a tornare. Chi è al limite si salta e il proprietario lo legge prima di inviare. Gli avvisi pronti passano davanti a quelli scritti a mano.

### T5-04 · Canali degli avvisi e tetto delle email

- **Origine:** requisiti, "per notifica, email o entrambe". Sweego gratuito ha 100 email al giorno, codici di accesso compresi (VPS-02), e sospende l'account oltre lo 0,08% di segnalazioni di spam ([politica d'uso](https://www.sweego.io/?p=4529)): con i nostri numeri basta una segnalazione.
- **Opzioni:** le tre scelte dei requisiti · notifica sempre, email in più solo a chi non riceve le notifiche.
- **Stato:** Deciso (25/12/2026) con la seconda, che è la regola delle conferme (T2-11): nessuno riceve lo stesso avviso due volte. Mai a un indirizzo non confermato: chiunque può scrivere quello di un altro nella registrazione. Tetto proprio di 10 email al giorno, a zero finché sito e disiscrizione non sono raggiungibili (tappa 6), e fuori dal conto delle 60 di servizio: al massimo 70 su 100, 30 restano ai codici. Nella coda gli avvisi passano sempre dopo i messaggi di servizio. Se le email crescono, la strada è un account separato per le promozioni.

### T5-05 · Smettere di ricevere dalle email

- **Origine:** requisiti, "ogni email promozionale ha il collegamento per non riceverne più".
- **Opzioni:** il collegamento smette appena si apre · il collegamento porta a una pagina con un pulsante · bisogna accedere.
- **Stato:** Deciso (tecnico, 25/12/2026) con la seconda. I filtri antispam aprono i collegamenti da soli, e con la prima toglierebbero il consenso al posto del cliente; chiedere la password rende la revoca più difficile del consenso (GDPR art. 7.3). Spegne tutti e due i consensi, anche a chi ha l'accesso aperto sul sito. **Nell'app (PR 12, fatto):** pagina `/disiscrizione`, che non chiama il server finché non si tocca il pulsante.

### T5-06 · Sconto di compleanno

- **Origine:** requisiti, "auguri di compleanno con sconto".
- **Opzioni:** un codice che il salone legge e consuma, come il QR della carta · l'avviso mostrato in salone, con una scadenza.
- **Stato:** Deciso (25/12/2026) con la seconda: niente da imparare per lo staff e nessuna data di nascita davanti ai barbieri. Caso accettato: si può mostrare due volte entro la scadenza. Un augurio l'anno anche cambiando la data di nascita. Entra nella verifica sulle operazioni a premio (T4-09).

### T5-07 · Video dei lavori

- **Origine:** F1-15 (foto e video fino a 30 secondi). Cloudflare [vieta](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/) di servire video con i piani di base, tunnel compreso, senza un suo servizio a pagamento.
- **Opzioni:** video nella 0.5.0 solo se per allora è deciso da dove partono i file · solo foto, e i video su Instagram.
- **Stato:** In corso. Proposta: la prima. La PR dei video è l'ultima, si può togliere dalla tappa e il database è già pronto a riceverli. Da dove, si decide con la messa online (tappa 6). La strada da guardare per prima è un servizio di Cloudflare che le sue [condizioni](https://www.cloudflare.com/service-specific-terms-application-services/) ammettono per i video: R2 (archivio di file), Images o Stream. Un dominio fuori da Cloudflare vorrebbe dire aprire una porta sulla VPS, perché il tunnel ci passa sempre.

### T5-08 · Permesso di chi compare nelle foto

- **Origine:** F1-15, GDPR art. 7, legge 633/1941 art. 96.
- **Opzioni:** una spunta "è d'accordo" · una scelta obbligatoria tra "non si riconosce nessuno" e "si riconosce, ed è d'accordo".
- **Stato:** Deciso (25/12/2026) con la seconda: con una spunta sola la foto di una nuca costringerebbe a dichiarare un permesso mai chiesto. Resta scritto chi l'ha segnato e quando. Fatto nel gestionale (PR 7 della tappa 5), con la frase nell'informativa: la foto non lascia il telefono prima della scelta, si toglie su richiesta, una copia può restare 24 ore nella cache dei server e più a lungo sui telefoni che l'hanno già vista. Per i minorenni l'app chiede il sì di tutti e due i genitori (Garante, provvedimento del 29/4/2026, doc. web 10251841). **Prima della pubblicazione (ST-09):** un foglio da firmare in salone, da tutti e due i genitori per i minorenni.

### T5-09 · Prezzi in vetrina

- **Origine:** specifica della tappa 5, Codice del consumo (art. 14 e seguenti, art. 17-bis).
- **Opzioni:** solo il prezzo · quantità facoltativa · scelta obbligatoria tra quantità (con il prezzo per litro o chilo) e "si vende a pezzo".
- **Stato:** Deciso (25/12/2026) con la terza, senza prezzi barrati. L'art. 14, comma 4, lo chiede anche nella pubblicità con il prezzo, e tra le esenzioni dell'art. 16 non ci sono i negozi piccoli, ma c'è il prodotto non alimentare venduto solo a pezzo. Confermato da noi il 30/12/2026: non serve altro.

### T5-10 · Cosa contano i numeri del salone

- **Origine:** F1-09, requisiti "per giorno della settimana, per barbiere e per servizio".
- **Opzioni:** tutti i conteggi anche per barbiere · per barbiere solo quanti appuntamenti · niente per barbiere.
- **Stato:** Deciso (30/12/2026) con la terza, prima era la seconda. Contare quanto ha lavorato ognuno è un'elaborazione in più sul lavoratore: per l'art. 4 dello Statuto dei lavoratori vuole un accordo sindacale o un'autorizzazione dell'Ispettorato, e senza può essere reato ([fonti](guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)). Il database non lo calcola e non lo manda più (migrazione 0108), quindi non basta un aggiornamento dell'app per rivederlo. Per lo stesso motivo l'agenda non dice più il totale di un barbiere solo nei giorni passati e nella settimana, e in "Chi è venuto?" le pillole hanno solo il nome. Restano il conteggio di oggi e dei giorni dopo, che serve a dividersi i clienti (T3-10), e quanti clienti riceveranno un avviso scritto ai clienti di un barbiere: non misurano il lavoro. Limite noto: se un servizio lo fa uno solo, "Servizi più richiesti" conta di fatto i suoi. Si può rimettere solo se il salone ha l'accordo o l'autorizzazione. Confronto a parità di tempo trascorso; le giornate non confermate si dicono a parte.

### T5-11 · Calendari collegati: chi, cosa si vede e da dove partono

- **Origine:** F1-08 e schermata 39, che mostra il nome del cliente acceso e "aggiornato 2 minuti fa".
- **Opzioni:** solo il proprietario · ogni barbiere il suo. File servito da un servizio nuovo · dal postino · dal database, attraverso il gateway che c'è già.
- **Stato:** Deciso (25/12/2026): ogni barbiere il suo, il proprietario anche tutto il salone (la proposta di F1-08, che Luigi può restringere); nome del cliente nascosto finché non lo si accende, perché finirebbe nei server di Google o Microsoft; indirizzo mostrato una volta sola e conservato come impronta. Il file parte dal database: la memoria dei servizi accesi è già tutta impegnata. Provato nella revisione del piano sul gateway di produzione, con una rotta sua senza chiave e il gettone fuori dal log. Quando rileggere lo decide il calendario esterno, e la schermata lo dice. **Per l'informativa (clienti e staff):** orari e servizio, e il nome breve se acceso, possono arrivare al calendario scelto dal barbiere. **Confermato da Matteo (28/12/2026)**, dopo la revisione della privacy che proponeva di togliere l'interruttore del nome: resta, spento di partenza. Il rischio (nessun accordo tra il salone e il calendario personale) sta nella valutazione d'impatto, che firma Luigi. Database e rotta fatti (migrazione 0088, ADR 0008). Prima di accenderli: provare `webcal://` con un iPhone e un Outlook veri dietro Cloudflare ([produzione](guida/produzione.md)).

### T5-12 · A chi va un avviso su una chiusura scritto a mano

- **Origine:** schermata 33, "Chiusura per ferie" tra gli avvisi programmati.
- **Opzioni:** a tutti, come messaggio di servizio · solo a chi ha acceso "Offerte e sorprese".
- **Stato:** Deciso (25/12/2026) con la seconda. Chi ha un appuntamento in quei giorni è già avvisato dalla chiusura (F1-13), con o senza consenso; agli altri è una comunicazione del salone come le altre, e una casella "è di servizio" finirebbe per mandare pubblicità a chi l'ha rifiutata.

### T5-13 · Password di chi registra l'indirizzo di un altro

- **Origine:** letta costruendo la PR 12 e provata con Auth vero (2.199.0) il 26/12/2026. Un estraneo registra l'indirizzo di un altro; il titolare si registra e conferma con il codice; nell'account resta la password dell'estraneo, che può entrare e vedere appuntamenti e telefono.
- **Opzioni:** l'app risalva sempre la password dopo il codice (un'email "password cambiata" a ogni nuovo iscritto, e se la rete cade la porta resta aperta) · l'app controlla la password e la cambia solo se non è la sua (stesso buco se la rete cade) · il database la toglie alla conferma e la rimette solo a chi ha fatto quella registrazione.
- **Stato:** Fatto con la terza (migrazione 0091), la sola che regge anche se la rete cade, l'app è vecchia o qualcuno chiama l'API a mano: nel caso peggiore l'account resta senza password e si usa "Password dimenticata". **Al rilascio database e app si aggiornano insieme** ([produzione](guida/produzione.md#aggiornamenti)). Con "Password dimenticata", Google e Apple su un indirizzo registrato da altri la password era già al sicuro; può restare il nome scritto dall'estraneo, che il titolare corregge dal profilo. La revisione separata del 26/12 ha confermato la scelta e fatto correggere uno stallo con l'eliminazione dell'account e il caso della risposta persa alla conferma. Scartata anche la strada senza hash da parte (togliere la password solo se è partito più di un codice): più semplice, ma la garanzia dipenderebbe dall'app e dal testo dell'email.

### T5-14 · Come si accende un avviso pronto

- **Origine:** schermate 33 e 34, PR 13 della tappa 5. Nel disegno la levetta accende subito; ma da quel momento l'app scrive da sola a molte persone.
- **Opzioni:** accendere subito · mostrare prima il messaggio e chiedere conferma.
- **Stato:** Deciso (tecnico, 26/12/2026) con la seconda, sia dall'elenco sia salvando dal modulo; spegnere resta immediato. Natale e Pasqua sono due righe, perché hanno testo e giorno diversi. "Promemoria" non è tra gli avvisi: è un messaggio di servizio, si riceve senza consenso e non conta nei due in 30 giorni.

### T5-15 · Avvisi scelti dagli appuntamenti a chi ha meno di 18 anni

- **Origine:** revisione critica del database della tappa 5 (26/12/2026). L'app si usa dai 14 anni (T1-11), e da quell'età in Italia si può dare il consenso ai servizi online. Ma "non ti vediamo", "chi manca da" e "i clienti di un barbiere" scelgono le persone guardando le loro visite: è profilazione per pubblicità, e il considerando 38 del GDPR chiede una protezione specifica per i dati dei minori usati per il marketing e i profili.
- **Opzioni:** dai 14 anni con il secondo consenso · solo dai 18 anni.
- **Stato:** Per ora la seconda, la più prudente (migrazione 0092): sotto i 18 anni quegli avvisi non partono, nemmeno con il consenso. Il giorno del compleanno conta già come 18 anni. Auguri, feste e avvisi a tutti restano dai 14. **Deciso (28/12/2026), sulle fonti ufficiali:** 1) non si scende sotto i 18. Non è un divieto assoluto, ma le autorità europee chiedono di norma di non profilare i minori per il marketing ([fonti](guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)). 2) A chi non ha scritto la data di nascita il secondo consenso da solo non basta. **Fatto (migrazione 0104):** serve una data che dica 18 anni oppure la dichiarazione di averli, che sta nel testo dell'interruttore ("Accendendolo dichiari di avere almeno 18 anni"); senza nessuna delle due il database non sceglie e non spedisce. Una data scritta vale più della dichiarazione, e una data sotto i 18 anni la fa cadere: l'interruttore si spegne e, tolta la data, va riacceso. Chi aveva acceso l'interruttore con il testo di prima non ha dichiarato niente: non riceve questi avvisi finché non lo riaccende o scrive la data. La dichiarazione raccoglie meno dati della data. Resta un limite: un'età dichiarata non è verificata.

### T5-16 · Niente tracciamento nelle email

- **Origine:** revisione finale della tappa 5. Le [linee guida del Garante sui pixel di tracciamento](https://www.garanteprivacy.it/garante/doc.jsp?ID=10241943) (17 aprile 2026, da rispettare dal 29 ottobre 2026) chiedono un consenso a parte per sapere se un'email è stata aperta. Le nostre email non hanno pixel, ma Sweego può aggiungerli da solo, e può far passare i collegamenti dai suoi server.
- **Opzioni:** aperture e clic misurati, con un terzo consenso · nessun tracciamento.
- **Stato:** Deciso (tecnico, 26/12/2026) con la seconda: al salone non serve sapere chi apre un'email, e un terzo consenso confonderebbe. Gli interruttori di Sweego restano spenti e si controllano prima di accendere le email ([produzione](guida/produzione.md#email-sweego)). Un test del postino impedisce di aggiungere immagini remote. Le email dell'accesso, spedite da Supabase che non può allegare il logo, portano il nome del salone scritto. **Per l'informativa (ST-09):** si può scrivere che le email non dicono al salone se sono state aperte.

### T5-17 · Smettere con un tocco dal programma di posta

- **Origine:** prove della 0.5.0 (27/12/2026). Le email degli avvisi hanno `List-Unsubscribe` ma non `List-Unsubscribe-Post`: il pulsante "Annulla iscrizione" di Gmail porta alla nostra pagina invece di togliere il consenso da solo. [Google](https://support.google.com/mail/answer/14229414) lo chiede per le email promozionali a chi scrive a circa 5.000 indirizzi Gmail al giorno; il salone resta molto sotto.
- **Opzioni:** aggiungerlo subito · aggiungerlo dopo la messa online · non aggiungerlo.
- **Stato:** Deciso (tecnico, 27/12/2026) con la seconda. Serve un indirizzo del sito in HTTPS che accetti la richiesta del programma di posta senza chiave dell'API, e oggi il sito non è online. Fino ad allora si smette in un tocco dalla pagina `/disiscrizione`, senza password. Le email degli avvisi restano spente (tetto a zero) finché il sito non c'è.

---

## Tappa 6 (pubblicazione)

Dalla [specifica](spec/tappa-6-pubblicazione.md) e dal [piano](piano/tappa-6-pubblicazione.md) del 28/12/2026.

### T6-01 · Ordine della pubblicazione

- **Origine:** messaggio di Matteo del 28/12/2026.
- **Opzioni:** aprire subito gli account e lavorare in parallelo · prima l'app, poi le regole, poi gli account.
- **Stato:** Deciso da Matteo (28/12/2026) con la seconda: revisione nostra di aspetto e testi con le proposte, il suo giro, le correzioni; poi controllo di App Store, Google Play e GDPR con le informative; solo dopo Apple Developer, build e prova delle notifiche. In parallelo solo ciò che non cambia schermate e non chiede account.

### T6-02 · Immagini per gli store

- **Origine:** richiesta di Matteo del 28/12/2026.
- **Opzioni:** composte a mano · generate da un comando dalle schermate dell'app.
- **Stato:** Deciso (tecnico, 28/12/2026) con la seconda: se una schermata cambia si rifanno tutte uguali. Si fanno a schermate ferme, dopo il giro di Matteo. **Aperto:** l'impostazione grafica, che Matteo sceglie tra due; servono foto del salone con il permesso.

### T6-03 · Registro degli errori

- **Origine:** T1-16.
- **Opzioni:** servizio esterno · registro nostro nel database · solo i rapporti di Apple e Google.
- **Stato:** Deciso (tecnico, 28/12/2026) con la seconda, più la terza per i blocchi. Database (migrazione 0101) e app pronti. Solo codice, schermata, versione, sistema (il primo numero) e minuto, per 30 giorni. Alla prima pulizia notturna dopo 24 ore resta il giorno e non il minuto: il minuto vive quindi fino a due giorni, e nelle copie di sicurezza finché durano. Tetto globale e per codice, mai per telefono. Nessun fornitore in più. **Per l'informativa (ST-09):** registro tecnico per accorgersi dei guasti (legittimo interesse), 30 giorni più la durata delle copie di sicurezza; non contiene dati che dicono chi è e non lo colleghiamo a nessuno, ma non va descritto come anonimo. Negli store si dichiara come diagnostica non collegata. **Deciso (tecnico, 29/12/2026), reversibile:** l'app non manda niente da sola; parte solo quando la persona tocca "Segnala il problema". Le fonti non chiudono se l'invio automatico chieda il consenso (art. 122 del Codice privacy, [che cosa dicono](guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)), quindi si prende la strada prudente. Costo: si vedono meno guasti, e l'allarme scatta con meno segnalazioni (5 in un quarto d'ora invece di 30). Per tornare all'invio automatico basta chiamare `segnala()` dove nasce l'errore.

### T6-04 · Aggiornamenti dell'app

- **Origine:** specifica della tappa 6. Oggi non c'è modo di correggere in fretta né di obbligare ad aggiornare, e aggiunto dopo la prima pubblicazione non raggiungerebbe chi non aggiorna.
- **Opzioni:** solo gli store · versione minima dal server · versione minima e correzioni senza store (`expo-updates`).
- **Stato:** Deciso (tecnico, 29/12/2026) la terza, senza attese all'avvio: [come funziona](guida/rilascio.md). La versione minima è nel database (migrazione 0100), che ne rifiuta una più alta di quella dichiarata pubblicata, e nell'app. Gli aggiornamenti rapidi sono nel codice ma spenti finché non c'è il progetto EAS. Gratis fino a 1.000 persone al mese che ne scaricano uno; oltre serve un piano a pagamento, che decide Matteo. **Per l'informativa (ST-09):** Expo distribuisce anche gli aggiornamenti e a ogni richiesta riceve indirizzo IP, versione, sistema e un codice casuale dell'installazione.

### T6-05 · Revoca dell'accesso Apple

- **Origine:** BE-04, regola 5.1.1(v) di Apple.
- **Opzioni:** Edge Function di Supabase · il postino · solo le istruzioni al cliente.
- **Stato:** Deciso (tecnico, 28/12/2026) con la seconda, e la terza quando la chiave manca. Pronta: migrazione 0102, postino e app ([accesso](guida/accesso.md#revoca-dellaccesso-apple)). Il postino ha già rete, segreti e tentativi ripetuti, e non nasce un indirizzo pubblico in più. L'eliminazione dell'account non aspetta mai Apple. **Da provare con l'account Apple vero**, soprattutto se Auth restituisce la chiave di rinnovo da Android e dal sito. Lì si decide anche se riprovare una chiave rifiutata fino ai 30 giorni, come per gli altri errori, invece di fermarsi dopo dodici rifiuti (circa venti ore): una chiave già revocata risponde comunque bene. **Per l'informativa (ST-09):** per chi entra con Apple teniamo una chiave cifrata che serve solo a togliere il collegamento, finché c'è l'account; dopo l'eliminazione resta senza dati della persona finché Apple conferma, al massimo 30 giorni. Base giuridica: esecuzione del servizio (GDPR art. 6.1.b) e, dopo l'eliminazione, legittimo interesse a completarla (6.1.f). **Aperto, con la PR 10:** chi toglie il salone dalle impostazioni di Apple resta collegato nell'app. La [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple) chiede di riportarlo a "non entrato" quando arriva la notizia: serve un indirizzo che riceva gli avvisi di Apple, o un controllo dall'iPhone all'apertura.

### T6-06 · Dove sta il sito

- **Origine:** la guida di produzione lo mette sulla VPS, la revisione della VPS consigliava Cloudflare.
- **Opzioni:** VPS · Cloudflare, come file statici.
- **Stato:** Proposta (tecnica) la seconda: gratis, vicino ai clienti e nessun peso sul server. Cloudflare è già tra i fornitori per l'API. Le rotte con un codice le serve un piccolo Worker, non `_redirects`: provato con wrangler, quelle regole perdono il codice o coprono le rotte fisse.

### T6-07 · Account per chi rivede l'app

- **Origine:** regola 2.1(a) di Apple e requisiti di Google Play: credenziali sempre valide, anche per le parti riservate e a ogni aggiornamento, senza secondo fattore.
- **Opzioni:** un account proprietario sempre aperto in produzione · dopo l'apertura solo un cliente e un video del gestionale · un server di prova sempre acceso, a cui l'app passa con gli account di prova.
- **Stato:** Proposta la terza (revisione del piano, 28/12/2026): chi rivede vede tutto e nessun estraneo vede mai i dati dei clienti. La seconda non rispetta le regole di Google, e chiedeva eccezioni in agenda, timbri e numeri. Su quel server non ci si registra, e gli account degli store sono separati da quelli con cui prova lo staff. **Aperto, per Matteo all'inizio della fase 3:** il sì a usare mgvps come server di prova.

### T6-08 · Passaggio dalla vecchia app del salone

- **Origine:** Matteo, 9/12/2026: Luigi ha già un'app da sostituire.
- **Opzioni:** due agende insieme per un periodo · un giorno solo di passaggio.
- **Stato:** Proposta la seconda, in un giorno di chiusura: con due agende aperte due clienti possono avere la stessa ora. Si portano solo gli appuntamenti futuri, non tutti i clienti. **Aperto, per Luigi:** quale app è, quanti appuntamenti futuri ci sono, se si esportano, se di là si spengono disdette e promemoria, se c'è un contratto da disdire.

### T6-09 · Paesi ed età negli store

- **Origine:** revisione del piano della tappa 6 (28/12/2026).
- **Opzioni:** tutto il mondo · Unione europea · solo Italia.
- **Stato:** Proposta la terza alla 1.0.0: nel mondo valgono anche le regole sull'età di altri stati, inutili per un salone. Chi ha un account dello store di un altro paese usa il sito; aggiungere paesi dopo è facile. L'età dichiarata resta dai 14 anni, uguale in schede, informativa e termini.

### T6-10 · Documenti prima di aprire

- **Origine:** revisione del piano della tappa 6 (28/12/2026), GDPR artt. 28, 29, 30, 33 e 35.
- **Opzioni:** solo informativa e termini · tutti i documenti del salone, valutazione d'impatto compresa.
- **Stato:** In corso, con la seconda, come condizione per aprire. Bozze pronte dal 28/12/2026 (passo D), in `consegne/documenti/` nella cartella del progetto. Il salone non ha un consulente per la privacy (Matteo, 28/12/2026): li verifichiamo noi, con una revisione critica in due giri, e li firma Luigi come titolare. **Deciso, scegliendo la strada più prudente** ([fonti](guida/privacy-e-store.md#risposte-che-ci-siamo-dati-da-soli)): la valutazione d'impatto si fa, l'amministratore di sistema si nomina, il responsabile della protezione dei dati no, gli account dei fornitori si aprono a nome del salone. **Niente consulenti (Matteo, 30/12/2026):** alle domande su lavoro, sconti, prezzi e accessibilità rispondiamo noi, e il foglio delle domande non c'è più. I numeri per barbiere sono tolti (T5-10). Il pulsante "Non vuole la carta" per chi non ha l'app è fatto (migrazione 0106, T6-13): il testo da tenere in salone si può appendere da quando è sul server. **Aperto, prima di aprire:** il fornitore della casella email del salone. **Aperto, per Luigi:** dati dell'azienda. **Da fare prima di aprire:** registro degli accessi al server per sei mesi ([produzione](guida/produzione.md#controlli-prima-di-aprire-ai-clienti), punto 16); Cloudflare nell'informativa definitiva (ST-09). **Da ricontrollare in C1:** la modifica dell'articolo 30 del GDPR, [approvata l'11/12/2026](https://pitch.law/academy/news/2026-12-omnibus-iv-gdpr-records-exemption) e non ancora in vigore quel giorno, toglie il registro sotto 1.000 persone salvo rischio alto. Lo teniamo comunque.

### T6-11 · Pulsante delle email e app installata

- **Origine:** revisione critica della grafica (28/12/2026): il pulsante "Sposta o disdici" delle email apre il sito anche a chi ha l'app.
- **Opzioni:** restare sul sito · collegamenti universali (iOS) e App Links (Android), che aprono l'app se c'è.
- **Stato:** Aperto. Oggi il sito, che dopo l'accesso porta all'appuntamento. La seconda è meglio per chi ha l'app, ma chiede il dominio definitivo e gli identificativi degli account Apple e Google: si fa quando ci sono, prima di aprire.

### T6-12 · Secondo fattore dello staff

- **Origine:** GDPR art. 32, specifica della tappa 6: un account dello staff vede i dati di tutti i clienti.
- **Opzioni:** controllo solo nell'app · controllo ripetuto in ogni funzione · controllo nelle funzioni di ruolo del database.
- **Stato:** Deciso (tecnico, 28/12/2026) con la terza, migrazione 0103: un solo punto, e con la sola password lo staff vale quanto un cliente. Nasce spento e **si accende solo dopo che tutti lo hanno attivato** dall'app. Le schermate ci sono (PR 5 della tappa 6): nell'app si chiama "codice di accesso", si chiede a ogni accesso nuovo e non a ogni apertura, si può collegare fino a tre telefoni e l'ultimo non si toglie. Rispetto al piano, in più: accendendolo si tolgono anche i calendari collegati, che uscirebbero ancora dal salone; l'azzeramento toglie anche calendari e chat di Telegram; chi riceve o cambia ruolo riregistra il telefono. **Dalla revisione (29/12/2026):** lo attiva solo lo staff e chi esce lo perde; dieci codici sbagliati in un quarto d'ora, o trenta in un giorno, fermano la persona e avvisano il tecnico; un'email avvisa quando si attiva o si toglie; non si accende se manca a qualcuno, salvo dirlo apposta. **Dalla 0107 (29/12/2026)** il database chiede il codice a chi ha collegato un telefono anche a obbligo spento, e un azzeramento vale subito. **Limiti noti:** finché l'obbligo è spento, chi non ha ancora collegato un telefono entra con la sola password; chi ha la password può far scattare il blocco dei codici e chiudere le sessioni della persona, finché non si azzera. Dopo un azzeramento, chi controlla anche l'email può rifare la password e attivare un fattore suo: in quel caso l'account si blocca dal server ([produzione](guida/produzione.md#secondo-fattore-dello-staff)). **Per l'informativa dello staff:** il segreto del secondo fattore, finché è attivo, base art. 6.1.f.

### T6-13 · Carta fedeltà a chi non ha l'app

- **Origine:** revisione privacy della tappa 6 (28/12/2026): la carta di chi non ha l'app nasce da sola e la persona non l'ha chiesta.
- **Opzioni:** chiedere a ognuno prima di crearla · crearla e toglierla a chi non la vuole · carta solo per chi ha l'app.
- **Stato:** Deciso (tecnico, 28/12/2026) con la seconda: legittimo interesse, detto sul cartello in salone, con un no che vale subito (GDPR art. 21, migrazione 0106). La prima fermerebbe il banco a ogni cliente nuovo, la terza toglierebbe i timbri a chi li ha già. Il no cancella tutto; se la persona cambia idea si riparte da zero. Il no e il ripensamento contano come ultima visita, così la pulizia dei 24 mesi non toglie la persona la notte stessa. Non resta scritto chi del salone l'ha segnato: lo chiede il cliente, serve solo la data, e un nome in più sarebbe un dato del lavoratore senza uno scopo. Il rischio che resta è un barbiere che cancella i timbri di un cliente per sbaglio: la scheda chiede conferma, e i timbri si ridanno a mano. Nell'informativa: base giuridica e diritto di opporsi per la carta di chi non ha l'app.

### T6-14 · Registrazioni mai confermate

- **Origine:** revisione critica di tutta l'app (29/12/2026): nome, telefono ed email di chi si registra e non scrive mai il codice restavano 24 mesi, come un account usato.
- **Opzioni:** lasciarle fino ai 24 mesi (T2-13) · toglierle dopo 30 giorni · toglierle dopo un giorno.
- **Stato:** Deciso (tecnico, 29/12/2026) con la seconda, migrazione 0107: possono essere i dati di un'altra persona, scritti per sbaglio, e non servono a niente. Un giorno sarebbe poco per chi ritrova l'email più tardi. Chi chiede un codice nuovo riparte da capo. **Per l'informativa:** 30 giorni.
