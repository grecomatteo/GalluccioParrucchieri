# Specifica della tappa 6: pubblicazione

La tappa che porta l'app dal computer di chi la costruisce ai telefoni dei clienti: versione **1.0.0** su App Store, Google Play e sito. Il piano è in [`../piano/tappa-6-pubblicazione.md`](../piano/tappa-6-pubblicazione.md); i requisiti generali in [`requisiti-prodotto.md`](requisiti-prodotto.md).

Stato: proposta del 28/12/2026, da rivedere in un thread separato (regola 10).

## Obiettivo

Un cliente cerca "Galluccio Parrucchieri" nello store del suo telefono, installa l'app, si registra e prenota con Luigi o uno dei barbieri. Il salone lavora solo con la nostra agenda e quella vecchia non serve più. Se qualcosa si rompe ce ne accorgiamo noi prima dei clienti, e possiamo correggere in giornata.

La tappa è riuscita se la pubblicazione non riserva sorprese: per questo l'ordine conta quanto il contenuto.

## L'ordine, deciso da Matteo il 28/12/2026

1. **L'app come la vuole Matteo.** Una revisione nostra di aspetto e testi, con le proposte; Matteo sceglie; si corregge; Matteo fa il suo giro; si corregge ancora.
   Subito dopo, a schermate ferme, si preparano le immagini per gli store.
2. **In regola.** Controllo completo di App Store, Google Play e GDPR, con informativa, termini e ogni altro testo di legge. Prima di aprire gli account.
3. **Accesa.** Account degli sviluppatori, dominio, server, sito, app da installare. Qui si provano sui telefoni veri le notifiche e tutto ciò che un computer non sa provare.
4. **Pubblicata.** Dati veri, invio agli store, passaggio del salone dalla vecchia app, apertura.

Ogni fase ha un'uscita, scritta nei [criteri](#criteri-di-accettazione): la successiva non parte finché non è rispettata. Il lavoro che non cambia le schermate e non chiede account può andare avanti in parallelo alla fase 1.

**Perché le notifiche non sono l'ultima incognita.** Dopo la fase 2 restano da provare con server e account veri anche: accesso con Google e Apple, email che arrivano davvero, calendari collegati, foto dalla fotocamera, velocità su un Android economico, ripristino di un backup. E gli store possono comunque fare domande: il controllo della fase 2 toglie i motivi di rifiuto conosciuti, non il giudizio di chi rivede l'app.

## Chi è coinvolto

| Chi                                 | Cosa fa in questa tappa                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Matteo                              | sceglie le proposte, rivede l'app, dà il sì a spese, server, invio agli store e apertura                        |
| Luigi                               | conferma i dati veri, apre gli account degli store a nome del salone (ST-07), firma i documenti, prova l'agenda |
| Barbieri                            | provano l'agenda prima dell'apertura e accendono il secondo fattore                                             |
| Consulenti (privacy, conti, lavoro) | rispondono alle poche domande che non possiamo chiudere noi ([elenco](#domande-ai-consulenti))                  |
| Chi rivede l'app per gli store      | installa, entra con un account di prova, guarda ogni parte                                                      |
| Clienti                             | dall'apertura                                                                                                   |

## Dentro e fuori

**Dentro**

- Revisione di aspetto e testi, giro di Matteo, correzioni.
- Informativa e termini definitivi, dati di legge sul sito, documenti che il salone deve avere.
- Accesso con Google e Apple, con revoca presso Apple quando si elimina l'account.
- Secondo fattore obbligatorio per lo staff.
- "Aggiorna l'app": versione minima decisa dal server, e correzioni che arrivano senza passare dallo store.
- Registro degli errori dell'app, senza dati personali.
- Server di produzione con backup provati, sito, email vere.
- Build firmate per i due store, prove su telefoni veri.
- Schede degli store, account per chi rivede, invio.
- Dati veri del salone e passaggio dalla vecchia app.

**Fuori, e perché**

| Cosa                                                | Quando                                                                                                                                               |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Video nei lavori (T5-07, migrazione 0089)           | 1.1.0. Le foto coprono il bisogno; i video pesano su spazio e traffico e si scelgono con le misure del server vero                                   |
| Carta nel wallet (ST-04)                            | dopo la 1.0.0, come già deciso: chiede certificati che esistono solo con gli account aperti                                                          |
| Annulla iscrizione con un tocco dalla posta (T5-17) | prima correzione dopo l'apertura: serve il sito online                                                                                               |
| Mappa disegnata (T1-01)                             | non si fa: su Android chiede una chiave di Google e un fornitore in più nell'informativa. Restano indirizzo e "Indicazioni", che fanno la cosa utile |
| Collegamenti del sito che aprono l'app              | 1.1.0. Oggi chi apre un link da un'email arriva sul sito, che fa le stesse cose                                                                      |
| Altre lingue                                        | non previste: solo italiano                                                                                                                          |

## Fase 1: l'app come la vuole Matteo

È il [passaggio obbligatorio](../piano/README.md#tappa-6-passaggio-obbligatorio-prima-dellinvio) chiesto il 25/12, precisato il 28/12.

1. **Test completi nostri** su `main`: regola 15 su tutte le schermate, sui 25 dispositivi dell'elenco.
2. **Revisione nostra.** Un thread separato guarda ogni schermata da professionista: gerarchia, spazi, testi, parole di troppo, tutto ciò che sembra fatto con lo stampino. Consegna solo proposte, ognuna con prima, dopo e motivo. Non cambia niente da sola.
3. **Matteo sceglie**: sì, no o "così però". Le proposte sono numerate, così basta rispondere "1 sì, 2 no".
4. **Correzioni** in PR per area.
5. **Il giro di Matteo**, schermata per schermata, con l'elenco completo delle schermate per non saltarne: cliente, gestionale, stati vuoti, errori, email e notifiche. Gli appunti si raccolgono come arrivano, anche a voce o con foto dello schermo.
6. **Correzioni** degli appunti, prova di tutto quello che hanno toccato, e Matteo riguarda le schermate cambiate.

**Regole**

- Un appunto che contraddice una regola di legge, degli store o di accessibilità non si applica in silenzio: gli si dice perché e si propone un'alternativa.
- Dopo questa fase le schermate sono ferme. Quelle nuove o cambiate nelle fasi 2 e 3 (accesso, secondo fattore, "Aggiorna l'app", testi di legge) tornano a Matteo in un ultimo giro breve prima dell'invio.
- Uscita: Matteo dice che va bene. Si chiude la **0.6.0**.

## Immagini per gli store

Richiesta di Matteo del 28/12: tutte le immagini da mettere nei due store. Si fanno quando la fase 1 è chiusa, così mostrano le schermate definitive.

Le compone un comando, come già le foto delle schermate: se poi una schermata cambia si rifanno tutte uguali, senza ritoccarle a mano. Per scegliere l'impostazione bastano le schermate del sito; la **serie finale parte dall'app vera**, su simulatore ed emulatore, perché il sito ha parole e barre un po' diverse ("in tre passi" invece di "in tre tocchi"). Misure lette il 28/12/2026 da [Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) e [Google](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en), da rileggere il giorno in cui si fanno.

| Store       | Immagine                    | Misure in pixel        | Quante                    |
| ----------- | --------------------------- | ---------------------- | ------------------------- |
| App Store   | iPhone grande               | 1320 × 2868            | 6 (ammesse fino a 10)     |
| App Store   | iPhone medio                | 1206 × 2622            | le stesse 6               |
| App Store   | iPad 13 pollici             | 2064 × 2752            | 6: l'app è anche per iPad |
| App Store   | iPhone Duo, schermo esterno | 1398 × 2034            | 6                         |
| App Store   | iPhone Duo, schermo interno | 2007 × 2853            | 6                         |
| Google Play | telefono                    | 1080 × 1920 (9:16)     | 6 (da 2 a 8)              |
| Google Play | tablet                      | 1440 × 2560 (9:16)     | 6 (almeno 4)              |
| Google Play | pieghevole                  | 1:1, 4:3 e 10:16       | 3                         |
| Google Play | immagine in evidenza        | 1024 × 500             | 1, obbligatoria           |
| Google Play | icona                       | 512 × 512, fino a 1 MB | 1                         |

L'icona dell'App Store (1024 × 1024) è già dentro l'app. Le misure dell'iPhone Duo diventano obbligatorie da aprile 2027 per le app costruite con l'SDK di iOS 27.1 o successivo: farle ora evita di tornarci.

**Cosa mostrano**, in quest'ordine, perché negli elenchi si vedono solo le prime: Home, scelta del barbiere, scelta dell'orario, appuntamento con promemoria, carta fedeltà, lavori del salone. Il gestionale non si mostra: la scheda parla ai clienti.

**Regole**

- Schermate vere dell'app, con dati finti e barra di stato pulita. Una frase breve per immagine, al massimo un quinto dello spazio.
- Niente cornici di telefoni, mani, "scarica ora", "gratis", "il migliore", prezzi o sconti: Google le sconsiglia, e la stessa serie deve valere per tutti e due.
- Solo foto del salone con il permesso scritto di chi si riconosce. Le foto di esempio usate in sviluppo non vanno negli store.
- Formato senza trasparenza (tranne l'icona di Google), fino a 8 MB. Per Google un testo alternativo di al massimo 140 caratteri per ogni immagine.
- Colori, caratteri e logo del design system. Google sconsiglia nero e grigio scuro come fondo dell'immagine in evidenza, e il nostro stile è scuro: una delle due proposte la fa su oro.
- Matteo riceve prima una proposta con due impostazioni diverse sulla stessa schermata, ne sceglie una, poi vede la serie intera.

Niente video di presentazione nella 1.0.0: è facoltativo in tutti e due gli store.

## Fase 2: in regola

### Informativa e termini

Le pagine `/informativa` e `/termini` ci sono già ma sono provvisorie. Quelle definitive:

- **Informativa** (art. 13 GDPR), in parole semplici: titolare con partita IVA e un contatto per la privacy; ogni dato, a cosa serve, su quale base e per quanto si tiene; chi lo riceve; cosa esce dall'UE e con quale garanzia; i diritti e come usarli dall'app; reclamo al Garante; età minima 14 anni; i consensi facoltativi e come si tolgono. Fonte unica dei dati: [`../guida/privacy-e-store.md`](../guida/privacy-e-store.md).
- **Termini**: chi offre il servizio, come si prenota e si disdice, il limite giornaliero che conta anche le disdette (ST-09), la carta fedeltà e lo sconto (T4-09), la vetrina come sola esposizione, quando un account può essere chiuso.
- **Data e versione** in testa. Per ogni account si conserva quale versione dei termini è stata accettata e quando, anche per chi entra con Google o Apple; l'informativa si segna come **mostrata**, mai come accettata. Se i termini cambiano in modo importante l'app li ripropone; se cambia solo la forma, avvisa. Il dato entra nello scarico e nell'informativa.
- **Piè di pagina del sito** con nome, indirizzo, partita IVA e contatti (SW-04), e una sezione sui cookie: solo memoria tecnica, quindi niente banner. Se un giorno entra una statistica di terzi, la regola cambia.
- **Eliminazione dell'account senza app**: una pagina pubblica, `/elimina-account`, con il nome dell'app come nella scheda, i passi dal sito, cosa si cancella e cosa resta, e per quanto. Non rimanda all'app: Google Play [chiede](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) che si possa fare senza averla installata.

Tutto ciò che dipende dal salone (nome legale, partita IVA, contatto) sta nel database con gli altri dati del salone, mai nel codice. Finché manca un dato obbligatorio, il controllo di rilascio fallisce: non si pubblica un'informativa con i segnaposto.

### Documenti del salone

Non stanno nell'app, ma **senza non si apre**. Li prepariamo noi come bozze; li controlla e li firma chi segue il salone. È la nostra lettura delle regole, non un parere legale.

| Documento                                                                | Perché                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Informativa per lo staff                                                 | i barbieri usano un account e il proprietario vede quanti appuntamenti ha avuto ognuno (T3-08, T5-10)                                                                                                                                                                           |
| Testo breve da tenere in salone                                          | per chi prenota a voce e finisce in agenda senza avere l'app (T3-06)                                                                                                                                                                                                            |
| Foglio di permesso per le foto                                           | lavori in cui si riconosce qualcuno; per i minorenni firmano i genitori (T5-08)                                                                                                                                                                                                 |
| Consenso scritto dei barbieri alle loro foto                             | stesso motivo. Vale solo se possono dire di no senza conseguenze: il foglio lo dice, e l'alternativa sono le iniziali                                                                                                                                                           |
| Valutazione d'impatto (DPIA), o la verifica scritta che non serve        | art. 35 GDPR: l'[elenco del Garante](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9058979) comprende i dati non occasionali di minori (qui dai 14 anni) e gli strumenti da cui può nascere un controllo a distanza dei dipendenti. Per prudenza si prepara |
| Autorizzazione e istruzioni ai barbieri                                  | art. 29 GDPR e art. 2-quaterdecies del Codice privacy: chi vede i dati deve essere autorizzato e sapere cosa può fare                                                                                                                                                           |
| Nomina dell'amministratore di sistema, o il parere scritto che non serve | se Matteo gestisce il server: nomina individuale, registro degli accessi per almeno sei mesi, verifica ogni anno ([provvedimento del 27/11/2008](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/1577499))                                                    |
| Registro dei trattamenti                                                 | art. 30 GDPR: i dati dei clienti non sono trattati in modo occasionale                                                                                                                                                                                                          |
| Accordo tra il salone e chi gestisce il server                           | art. 28 GDPR: se è Matteo a gestirlo, tratta dati per conto del salone                                                                                                                                                                                                          |
| Accordi con i fornitori                                                  | art. 28: server, backup, Cloudflare, Sweego, Expo (elenco in [`produzione.md`](../guida/produzione.md))                                                                                                                                                                         |
| Procedura in caso di violazione dei dati                                 | art. 33: il Garante va avvisato entro 72 ore, quindi si decide prima chi fa cosa                                                                                                                                                                                                |

### Domande ai consulenti

Una pagina sola, da girare così com'è. Finché non arriva la risposta resta la scelta più prudente, che è già nel codice.

1. Privacy: gli avvisi scelti dagli appuntamenti possono andare sotto i 18 anni con il consenso? E a chi non ha scritto la data di nascita? (T5-15; oggi: mai sotto i 18)
2. Privacy: informativa, termini e documenti qui sopra vanno bene?
3. Conti: lo sconto della carta resta fuori dalle operazioni a premio? (T4-09; oggi: percentuale su un prodotto scelto dal cliente)
4. Conti: i prodotti in vetrina con prezzo e quantità sono esposti nel modo giusto? (T5-09)
5. Lavoro: per l'art. 4 dello Statuto dei lavoratori i numeri per barbiere (solo il conteggio degli appuntamenti), il registro delle modifiche e quello degli accessi chiedono un accordo o un'autorizzazione, o basta l'informativa allo staff? (T3-08)
6. Privacy: serve la valutazione d'impatto, e Matteo va nominato amministratore di sistema?
7. Conti: il salone è una microimpresa? In quel caso le regole europee di accessibilità dei servizi non lo obbligano; l'app le segue comunque.
8. Privacy: quando qualcosa si rompe l'app manda da sola un codice di errore, la schermata, la versione dell'app e del sistema. Serve il consenso (art. 122 del Codice privacy) o rientra negli usi tecnici? (T6-03; oggi: senza consenso, spiegato nell'informativa)

### Regole degli store

Il controllo si fa voce per voce con la skill `mjmirza/app-store-compliance`, riletta e bloccata a una versione, sulle regole in vigore quel giorno. Queste sono quelle che cambiano il lavoro, lette il 28/12/2026.

| Regola                                                                                                                                                                                                | Cosa comporta                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Apple [4.8](https://developer.apple.com/app-store/review/guidelines/): accanto a Google serve un accesso che rispetti la privacy                                                                      | Apple si accende insieme a Google, mai Google da solo su iPhone                                             |
| Apple 5.1.1(v) e [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple): eliminare l'account e revocare l'accesso | la revoca presso Apple, oggi mancante (BE-04)                                                               |
| Apple 2.1(a) e [Google](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en): credenziali di prova sempre valide, che saltino codici e secondo fattore                      | l'[account per chi rivede](#account-per-chi-rivede-lapp)                                                    |
| Apple 4.5.4: promozioni via notifica solo con consenso esplicito e modo per smettere                                                                                                                  | già così; si verifica                                                                                       |
| Apple 5.1.1(i): informativa nella scheda e nell'app                                                                                                                                                   | indirizzo del sito vero                                                                                     |
| [Apple](https://developer.apple.com/support/upcoming-requirements/): Xcode 26 o successivo, questionario dell'età aggiornato, stato di operatore commerciale nell'UE                                  | si compila all'apertura dell'account                                                                        |
| [Google](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en): Android 16 (API 36) come obiettivo                                                                           | rispettato: Expo SDK 58 usa la 36 ([tabella](https://docs.expo.dev/versions/latest/))                       |
| [Google](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en): account personali nuovi, 12 persone in prova chiusa per 14 giorni di fila                                    | non ci riguarda se l'account di Google è dell'attività; altrimenti almeno due settimane in più              |
| [Google](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en): account per organizzazioni con numero D-U-N-S, gratuito, fino a 30 giorni                                    | si chiede appena Luigi dice che tipo di azienda è                                                           |
| Google: sicurezza dei dati, eliminazione dell'account da un indirizzo web                                                                                                                             | bozza già in [`privacy-e-store.md`](../guida/privacy-e-store.md#schede-degli-store), più `/elimina-account` |

### Accesso con Google e Apple

- I pulsanti compaiono solo quando il server dichiara acceso il provider, come oggi. Su iPhone, se Apple è spento, anche Google non si mostra.
- **Revoca Apple.** Quando il cliente elimina l'account, la revoca presso Apple parte da sola e si riprova se Apple non risponde. L'eliminazione non aspetta mai Apple: i dati spariscono comunque subito. La chiave per revocare si ottiene in due modi:
  - **su iPhone**, con la finestra di Apple, l'app riceve un codice che dura cinque minuti: lo passa al server, che lo scambia subito;
  - **su Android e sul sito** il codice di Apple lo consuma Auth e all'app non arriva mai. Si prova a leggere la chiave di rinnovo che Auth può restituire subito dopo l'accesso (`provider_refresh_token`). Se con Apple non la restituisce, vale la strada qui sotto.
- Le chiavi stanno dove nessun ruolo dell'app può leggerle, cifrate.
- Se la chiave manca (scambio fallito, giro dal browser), l'account si elimina lo stesso e l'app dice in una frase come togliere l'app dalle impostazioni Apple.
- Il server firma da sé un segreto breve per ogni chiamata ad Apple. Dura fino a sei mesi solo quello che serve ad Auth: un allarme parte 30 giorni prima della scadenza.

### Secondo fattore dello staff

- Proprietario e barbieri confermano l'accesso con il codice di un'app di autenticazione. Obbligatorio, perché un account dello staff vede i dati di tutti i clienti.
- **Lo impone il database**, non solo la schermata: con la sola password un account dello staff non legge e non scrive niente del gestionale. Può attivare il secondo fattore; per il resto vale quanto un cliente qualunque.
- Vale anche per le strade meno ovvie, che oggi guardano solo il ruolo o solo l'accesso: **calendari collegati**, **registrazione del telefono per le notifiche** (chi ha la password riceverebbe l'agenda in diretta), **scarico dei dati** ed **eliminazione dell'account**. Per chi non è dello staff queste ultime tre restano come oggi.
- Quando il secondo fattore diventa obbligatorio, i telefoni registrati prima dallo staff si tolgono: tornano al primo accesso completo.
- Si chiede a ogni nuovo accesso, non a ogni apertura dell'app.
- **Telefono perso o rubato**: il proprietario azzera il secondo fattore di un barbiere dal gestionale. Nello stesso momento si chiudono tutte le sue sessioni, si tolgono i suoi telefoni e la password va cambiata: altrimenti chi ha in mano il telefono resta dentro, o attiva il proprio. Resta scritto chi e quando. Per il proprietario lo fa chi gestisce il server, con un comando documentato. L'app consiglia un secondo telefono.
- In "Chi può entrare" il proprietario vede chi ha il secondo fattore attivo e da quando.
- Un interruttore, diverso per ogni server, lo rende obbligatorio. In produzione si accende prima di aprire, quando tutto lo staff lo ha attivato; sul server di prova resta spento, perché lì ci sono solo dati finti e chi rivede l'app non deve trovarsi davanti un codice.

### Versione minima e correzioni rapide

Vanno nella prima versione pubblicata: aggiunte dopo, chi non aggiorna non le avrebbe mai.

- **Correzioni senza store** (`expo-updates`): solo codice e testi, mai funzioni che cambiano lo scopo dell'app. L'app parte sempre con quello che ha, scarica in sottofondo e applica all'apertura dopo: l'avvio non rallenta. Un aggiornamento raggiunge solo le build con la stessa parte nativa.
- Expo riceve a ogni richiesta indirizzo IP, versione, sistema e [un codice casuale dell'installazione](https://expo.dev/privacy-explained): va nell'informativa e si valuta nelle schede degli store. Il [piano gratuito](https://expo.dev/pricing) copre 1.000 installazioni al mese: un controllo avvisa prima di arrivarci.
- **Versione minima** per iPhone e Android, letta dal database insieme ai dati della Home, senza una richiesta in più. Sotto il minimo l'app mostra "Aggiorna l'app", con il pulsante dello store.
- Senza rete o se la lettura fallisce l'app funziona: non si blocca nessuno per un dubbio. Il sito non ha versione minima.
- La versione minima si alza solo dopo che quella nuova è scaricabile in tutti e due gli store.

### Registro degli errori

Oggi un errore diventa una frase per il cliente e non lascia traccia (T1-16). Proposta: un registro nostro, nel nostro database.

- Si salva: codice dell'errore, schermata, versione, sistema, ora. **Mai** nomi, email, identificativi, nemmeno del telefono, contenuti o testi liberi.
- Valori accettati solo da elenchi chiusi. Il tetto è globale e per codice di errore, perché contare per telefono vorrebbe dire riconoscerlo; l'app da parte sua non manda lo stesso errore a raffica. Si cancella dopo 30 giorni.
- Nelle schede degli store si dichiara come diagnostica non collegata alla persona. Se il registro non risponde, l'app non se ne accorge.
- Un picco manda un allarme su Telegram, come gli altri.
- Per i blocchi veri e propri bastano i rapporti che Apple e Google danno già a chi pubblica.
- Perché non un servizio esterno: sarebbe un fornitore in più nell'informativa, un accordo in più e peso in più nell'app, per un'app con pochi errori diversi.

## Fase 3: accesa

### Server

- **Produzione su una macchina separata** da quella che ospita gli altri progetti: è gratuita, Oracle può riprendersela, e un guasto là fermerebbe il salone. Proposta: Hetzner CAX11 in Germania o Finlandia con backup su Storage Box, circa 11 € al mese più IVA (VPS-01, VPS-03). Decide Matteo quando si arriva qui.
- **Un secondo server, di prova, sempre acceso**, solo con dati inventati. Serve a chi rivede l'app per gli store ([perché](#account-per-chi-rivede-lapp)), alla prova con lo staff e a provare ogni aggiornamento prima della produzione. Basta mgvps, che per le prove va bene; installarci qualcosa chiede il sì di Matteo. I dati finti si rigenerano ogni notte, così gli appuntamenti sono sempre nei prossimi giorni, senza toccare account e sessioni: la nostra notte è pomeriggio in California.
- **Sul server di prova non ci si registra**: indirizzo e chiave pubblica sono nell'app, e qualcuno potrebbe metterci dati veri. Gli account li crea solo chi gestisce il server.
- In produzione non entrano mai dati di prova, salvo quelli dei controlli prima dell'apertura: poi il database si ricrea vuoto dalle migrazioni.
- Backup ogni notte, cifrati, su un altro fornitore o almeno un'altra macchina; un ripristino completo cronometrato prima di aprire. La chiave che cifra quelle di Apple sta solo nel gestore di password: il ripristino si prova con account che hanno il secondo fattore e con quella chiave.
- Un controllo da fuori avvisa se il server o il sito non rispondono: gli allarmi interni non partono se è spenta la macchina.
- Valgono i 16 [controlli prima di aprire](../guida/produzione.md#controlli-prima-di-aprire-ai-clienti).

### Sito

- File statici su Cloudflare, gratis e senza peso sul server. L'API resta sulla VPS.
- Una rotta con un codice (`/appuntamenti/…`) risponde 200 con la sua pagina, senza cambiare indirizzo; una rotta fissa accanto (`/appuntamenti/sposta`) resta sé stessa; un indirizzo inesistente risponde 404 con la nostra pagina.
- Intestazioni di sicurezza: politica dei contenuti senza origini in più, niente inclusione in altri siti, HTTPS obbligatorio.
- **Prima dell'apertura** il sito è online, perché serve per aprire gli account, ma con contatti veri, nessun prezzo inventato e **prenotazioni chiuse**. Dall'invio agli store ci sono anche listino e orari veri: chi rivede non deve trovare un salone vuoto.
- I motori di ricerca vedono Home, lavori, vetrina e pagine legali. Gestionale, accesso e profilo no.
- I testi delle email di Auth si servono dal sito, in italiano e con il nostro aspetto.

### App da installare

- Tre profili: sviluppo, prova, pubblicazione. Il numero di build lo conta EAS.
- **Identificativo unico** per i due store, derivato dal dominio (per esempio `it.galluccioparrucchieri.app`). Dopo la prima pubblicazione non si cambia più: si fissa solo quando il dominio è registrato.
- Chiavi e certificati nel deposito di EAS, copia della chiave di firma e degli accessi nel gestore di password. Mai in git.
- Prove con TestFlight su iPhone e la prova interna di Google Play su Android. Senza attesa di revisione solo per chi è [utente di App Store Connect](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/): per i barbieri o li si aggiunge lì, o si mette in conto la revisione della prima build di prova.

### Account degli store

Intestati al salone (deciso da Matteo il 28/12, ST-07). Come, dipende dal tipo di azienda, che Luigi deve dirci:

| Salone              | [Apple](https://developer.apple.com/help/account/membership/program-enrollment), 99 USD all'anno                        | Google, 25 USD una volta                                                                                                                                                                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ditta individuale   | Luigi si iscrive come persona: Apple non accetta altro, e negli store come venditore compare il suo nome                | account per organizzazioni con D-U-N-S, così si evitano le 12 persone in prova per 14 giorni. [Google](https://support.google.com/googleplay/android-developer/answer/13634885?hl=en) lo indica per le attività commerciali ma non nomina le ditte individuali: se non lo accetta, account personale e due settimane di prova in più |
| Società (Srl, Snc…) | iscrizione come organizzazione: D-U-N-S, sito funzionante ed email sul dominio del salone. Compare il nome dell'azienda | account per organizzazioni con lo stesso D-U-N-S                                                                                                                                                                                                                                                                                     |

- Luigi crea gli account con i suoi documenti e il suo telefono; password e codici non passano da noi.
- **Se Apple lo iscrive come persona**, invitare Matteo non basta: chi si aggiunge [non vede](https://developer.apple.com/help/account/access/roles/) certificati, identificativi e chiavi. Li crea Luigi, con una guida che li elenca uno per uno: App ID, Services ID, chiave per "Accedi con Apple", chiave delle notifiche, chiave per inviare le build, mittente registrato per l'email nascosta.
- **Google per organizzazioni** [chiede](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en) il sito dell'azienda e un'email non generica: dominio, sito e casella del salone vengono prima degli account, qualunque sia il tipo di azienda.
- **L'indirizzo diventa pubblico.** Google mostra nome e indirizzo **legali**, gli stessi del D-U-N-S. Se la sede legale è casa di Luigi, si vedrebbe quella: glielo si chiede prima di richiedere il D-U-N-S. Telefono ed email sono quelli del salone.
- Rinnovo di Apple ogni anno: se scade l'app sparisce dallo store. Promemoria a 60 e 30 giorni.

### Prove su telefoni veri

Almeno un iPhone, un Android economico e un Android recente. Ogni voce ha un esito scritto, con modello e versione.

- **Notifiche**: app aperta, in sottofondo, chiusa, telefono riavviato, permesso negato e poi ridato, tocco che apre la schermata giusta, disinstallazione, due telefoni sullo stesso account, risparmio energetico di Android, promemoria all'ora giusta. Prenotazione, spostamento, disdetta, chiusura, fine giornata, avvisi.
- **Accesso**: email, Google, Apple con email nascosta, cambio telefono, eliminazione e nuova iscrizione.
- **Email** su Gmail e iCloud: arrivano, non finiscono nello spam, si legge bene il codice, si smette in un tocco.
- **Calendari** collegati su iPhone, Google e Outlook; "Aggiungi al calendario".
- **Foto** dalla fotocamera e dalla galleria, QR del premio, "Scarica i miei dati" fino al file salvato.
- **Velocità** sull'Android economico: apertura (T1-03), scorrimento dei lavori, sfocatura (HB-02), carta. Se qualcosa scatta si alleggerisce prima di pubblicare.
- **Forme**: tablet, pieghevole, telefono girato, testo al massimo. L'iPhone pieghevole nel [simulatore](https://expo.dev/blog/supporting-iphone-duo), aperto, chiuso e ruotato.
- **Rete**: assente, lentissima, che cade a metà prenotazione.

## Fase 4: pubblicata

### Dati veri del salone

Già avuti: titolare, indirizzo, giorni e orari, telefono, Instagram, quattro barbieri. **Mancano**: listino con durate e prezzi, pausa pranzo, foto dei barbieri e dei lavori, partita IVA e nome legale, contatto per la privacy, coordinate precise. Entrano dal gestionale, e Luigi li rilegge tutti in una volta sola, con i testi degli avvisi, gli onomastici e le regole che può cambiare (ore per disdire, limite giornaliero, giorni per confermare, chi usa i calendari).

### Account per chi rivede l'app

Chi rivede deve poter vedere tutto, gestionale compreso, **a ogni aggiornamento e in qualsiasi momento**: lo chiedono [Google](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en) e la regola 2.1(a) di Apple. Ma nessun estraneo deve mai vedere i dati dei clienti.

- Gli account di prova, un cliente e un proprietario, vivono **solo sul server di prova**. Quando si entra con uno di loro, l'app passa a quel server.
- L'app decide dall'indirizzo email, prima di mandare la password. Il passaggio svuota i dati in memoria, dura fino all'uscita e mostra sempre una fascia "Ambiente di prova": nessuno può scambiarlo per il salone vero.
- Gli indirizzi degli account di prova si trovano dentro l'app, e va bene: chi li scoprisse, anche con la password, vedrebbe solo persone inventate. Nell'app non c'è nessuna password.
- Si dichiara nelle note per la revisione, perché Apple (2.3.1) non ammette funzioni nascoste.
- Entrano senza codice via email e senza secondo fattore, **e non lo possono attivare**: chi rivede dopo troverebbe un codice. Password lunga, usata solo lì.
- Chi rivede proverà anche "Elimina account" e il cambio password. Un controllo ogni pochi minuti ricrea l'account o rimette la password, e avvisa se l'accesso non riesce.
- Lo staff prova l'app con **altri account**, un proprietario e i barbieri: solo lì si impara il secondo fattore.
- Note in inglese, con i passi per vedere ogni parte. Registrarsi e accedere con Apple si può, e succede sul server vero: si chiede solo di **prenotare con l'account di prova**. Una prenotazione vera fatta per errore si annulla dall'agenda.

### Schede degli store

Nome, sottotitolo, descrizione, parole chiave, categoria, privacy, contatti e [immagini](#immagini-per-gli-store). Nessuna promessa che l'app non mantiene. Matteo approva testi e immagini prima dell'invio.

- **Paesi: solo Italia** alla 1.0.0. Pubblicare nel mondo porta anche le [regole sull'età](https://developer.apple.com/support/age-assurance/) di altri stati, inutili per un salone. Chi ha un account dello store di un altro paese usa il sito. Aggiungere paesi dopo è facile.
- **Età**: l'app è dai 14 anni. Le fasce di Google sono 13-15 e 16-17, e la prima [può contare come pubblico di minori](https://support.google.com/googleplay/android-developer/answer/9867159?hl=en) in alcuni paesi. Si dichiara il pubblico vero, 13-15 compreso, e il controllo della fase 2 verifica cosa comporta in Italia. Schede, informativa e termini dicono la stessa età.

### Invio e pubblicazione

- L'invio parte solo dopo il sì di Matteo su quella precisa build.
- L'approvazione non deve aprire l'app ai clienti: lo decidiamo noi.
  - **App Store**: rilascio manuale.
  - **Google Play**: la pubblicazione gestita [non esiste per un'app mai pubblicata](https://support.google.com/googleplay/android-developer/answer/9859654?hl=en). Quindi prima si pubblica sulla prova chiusa, poi si accende la pubblicazione gestita, poi si manda la versione per tutti. **Prima dell'invio si controlla sulla console che sia accesa.** Se la console non lo permette ancora, si apre con il sito e iPhone, e la versione Android per tutti si manda quel giorno: arriva quando Google approva, anche dopo una settimana o più.
- Il sito apre per primo: le app possono comparire nei due store in momenti diversi.
- Se arriva un rifiuto: si legge la regola citata, si corregge la causa, si risponde. Mai aggirare.

### Il passaggio dalla vecchia app

Il salone oggi usa un'altra app. Il giorno del passaggio è il più delicato: due agende aperte insieme vogliono dire due clienti alla stessa ora.

1. **Prima**: si chiede a Luigi quale app è, quanti appuntamenti futuri ci sono, se si esportano, se si possono spegnere prenotazioni, **disdette e promemoria**, e se ha contratti da disdire. Si sceglie un giorno di chiusura.
2. **Prova con lo staff**: due o tre giorni sull'agenda nuova, sul server di prova, facendo le cose di tutti i giorni. Quello che non torna si corregge.
3. **Il giorno**: si spengono le prenotazioni di là; il database di produzione si ricrea; entrano i dati veri; lo staff si registra, riceve il ruolo e attiva il secondo fattore; si accende l'obbligo; si inseriscono gli appuntamenti futuri come clienti senza app e si ricreano i fissi; due persone confrontano le due agende, una legge e una spunta.
4. **Apertura**: si pubblicano sito e app. Il salone avvisa i clienti che l'app è cambiata, con un messaggio di servizio senza offerte. La vecchia agenda resta leggibile, ma non prenotabile.
5. **Finché di là ci sono appuntamenti**: se disdette e promemoria non si possono spegnere, la vecchia agenda si guarda mattina e sera e le disdette si riportano da noi.
6. **Se va male**: finché la vecchia agenda è leggibile si può tornare indietro in giornata. Quando gli appuntamenti di là sono finiti si chiude, e si chiede al fornitore di cancellare i dati (art. 28 GDPR).

I clienti della vecchia app **non si importano**: basta portare chi ha un appuntamento futuro, con nome, telefono e orario, e portare il resto sarebbe più di quanto serve. Per chi entra in agenda così vale il testo breve del salone. Gli altri si iscrivono da soli, e lo staff può collegare la loro scheda.

### Primi giorni

- **Codici di registrazione**: con il piano gratuito di Sweego si registrano al massimo 20 persone all'ora. Se il salone avvisa i clienti non basta: prima di aprire si passa per un mese al piano da 10 € e il limite sale a 100 all'ora.
- Gli avvisi promozionali partono da zero: il tetto delle email promozionali sale a 10 al giorno solo dopo aver provato `/disiscrizione` dal sito vero.
- Per due settimane si guardano ogni giorno errori, allarmi, notifiche non consegnate, tempi delle letture, recensioni.
- Pronti a tornare indietro: aggiornamento precedente, versione precedente del server, backup della notte.

## Criteri di accettazione

**Uscita dalla fase 1**

- [ ] Ogni proposta della revisione ha una risposta di Matteo, e ogni appunto del suo giro è corretto o spiegato.
- [ ] Le schermate cambiate sono state riguardate da Matteo, che ha detto che va bene.
- [ ] Le prove automatiche passano su tutti i dispositivi dell'elenco.

**Immagini per gli store**

- [ ] Un comando produce tutte le immagini della tabella; un test ne controlla numero, misure, formato, peso e trasparenza.
- [ ] Matteo ha approvato la serie, e le foto usate hanno il permesso.

**Uscita dalla fase 2**

- [ ] Report del controllo App Store, Google Play e GDPR, voce per voce, senza problemi aperti di gravità alta o media. Ciò che dipende dagli account è elencato a parte.
- [ ] Informativa e termini completi; se manca un dato obbligatorio il controllo di rilascio fallisce.
- [ ] I documenti del salone esistono in bozza, valutazione d'impatto compresa, e le domande ai consulenti sono partite.
- [ ] Per ogni account si sa quale versione dei termini ha accettato e quando.
- [ ] Eliminare un account con la chiave di Apple mette in coda la revoca; con Apple irraggiungibile l'account sparisce lo stesso e la revoca si riprova; senza chiave l'app dice come fare a mano.
- [ ] Con il secondo fattore obbligatorio, una sessione dello staff con la sola password riceve un rifiuto da **ogni** tabella e funzione del gestionale, provato nei test del database, calendari, notifiche, scarico ed eliminazione compresi.
- [ ] Azzerare il secondo fattore chiude subito le sessioni aperte: il rinnovo fallisce.
- [ ] Con un account di prova l'app parla solo con il server di prova, e dopo l'uscita solo con quello vero.
- [ ] Sotto la versione minima compare "Aggiorna l'app"; senza rete no.
- [ ] Il registro degli errori rifiuta testi liberi e regge un abuso senza rallentare le prenotazioni.

**Uscita dalla fase 3**

- [ ] I 16 controlli di `produzione.md` sono spuntati con la prova.
- [ ] Un backup è stato ripristinato da zero su una macchina vuota, con il tempo misurato.
- [ ] Ogni voce delle prove su telefoni veri ha un esito; nessun problema alto o medio aperto.
- [ ] Una notifica arriva con l'app chiusa su iPhone e su Android.
- [ ] Il secondo controllo degli store, sulle build vere, è senza problemi aperti.
- [ ] Il server regge il doppio del sabato più pieno con le risposte entro i tempi delle tappe precedenti.

**Uscita dalla fase 4, versione 1.0.0**

- [ ] Luigi ha riletto i dati veri. In produzione non c'è nessun dato di prova.
- [ ] I documenti del salone sono firmati e le risposte dei consulenti sono entrate nell'app.
- [ ] Il secondo fattore è obbligatorio e tutto lo staff lo ha acceso.
- [ ] Tutti gli appuntamenti futuri della vecchia agenda sono nella nuova, contati e confrontati.
- [ ] App scaricabile da App Store e Google Play, sito raggiungibile sul dominio del salone.
- [ ] Un cliente vero ha prenotato, ricevuto promemoria e notifica, ed è comparso in agenda.
- [ ] `CHANGELOG.md`, guide e tabella delle versioni aggiornati.
