# Tappa 5: avvisi e contenuti

Specifica della quinta tappa. Riprende [`requisiti-prodotto.md`](requisiti-prodotto.md) (sezioni "Avvisi", "Lavori e vetrina", "Salone", "Notifiche ed email") e non la ripete: qui c'è solo ciò che serve per costruire e provare la tappa. Regole visive in [`../../DESIGN.md`](../../DESIGN.md), parole in [`../../CONTEXT.md`](../../CONTEXT.md), schermate 6–9, 18, 33, 34, 39, 43–45 e 47 in [`../../design/riferimenti/`](../../design/riferimenti/) (`cliente-home.jpg`, `cliente-appuntamenti-notifiche.jpg`, `proprietario-appuntamenti-avvisi.jpg`, `proprietario-salone-foto-numeri.jpg`, `sito-*.jpg`). Il piano con le PR è in [`../piano/tappa-5-avvisi-e-contenuti.md`](../piano/tappa-5-avvisi-e-contenuti.md).

Stato: scritta il 25/12/2026, rivista lo stesso giorno in un thread separato (regole 10 e 18, report `handoff/tappa-5/REVISIONE-piano.md`), con le correzioni già qui dentro. Migrazioni riservate: blocco **0080–0095** (0080–0088 previste qui, 0089 per i video se si fanno, 0090–0095 per le correzioni delle revisioni).

## Obiettivo

Alla fine della tappa Luigi scrive ai clienti che lo hanno chiesto, pubblica dal telefono le foto dei tagli e i prodotti in vendita, e guarda come va il salone senza un euro sullo schermo. Il cliente trova gli avvisi nella campanella della Home, sfoglia lavori e vetrina e da un lavoro va a prenotare. Ogni barbiere può vedere i suoi appuntamenti nel calendario che usa già.

## Chi è coinvolto

| Persona      | Cosa fa in questa tappa                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| Visitatore   | Guarda lavori e vetrina, tocca "Prenota" e passa dall'accesso                                                  |
| Cliente      | Sceglie quali avvisi ricevere, li legge nella campanella, smette da un'email con un tocco                      |
| Barbiere     | Collega il proprio calendario; compare come autore dei lavori                                                  |
| Proprietario | Accende gli avvisi pronti, ne scrive di suoi, pubblica lavori e prodotti, guarda i numeri, collega i calendari |
| Matteo       | Prova la tappa con tre account (proprietario, barbiere, cliente) e due dispositivi                             |

## Dentro e fuori

Dentro:

1. **Consensi**: prova di ogni scelta e seconda spunta per gli avvisi scelti in base agli appuntamenti (T5-01, T5-02).
2. **Avvisi pronti** (33): compleanno con sconto, Natale, Pasqua, onomastico, "non ti vediamo da 5 settimane".
3. **Avvisi scritti dal proprietario** (33, 34): testo, giorno e ora, a chi, anteprima.
4. **Campanella** in Home con gli avvisi ricevuti, e disiscrizione dalle email.
5. **Lavori** (8, 43, 44) e **vetrina** (9, 43, 45), con le due sezioni in Home.
6. **Numeri del salone** (47).
7. **Calendari collegati** (39).

Fuori:

| Cosa                                                    | Dove va | Perché                                                                                   |
| ------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| Quanti hanno aperto un avviso o toccato un collegamento | —       | È un tracciamento del singolo cliente: vuole un consenso a parte e al salone cambia poco |
| SMS e WhatsApp automatici                               | —       | Costo per messaggio, un fornitore e un consenso in più                                   |
| Codici sconto da leggere o contare                      | —       | Il cliente mostra l'avviso (T5-06); il QR resta della carta fedeltà                      |
| Acquisto e prenotazione dei prodotti                    | —       | La vetrina è solo da guardare                                                            |
| Incassi, valore dei prodotti, resa dei singoli barbieri | —       | F1-09 e art. 4 dello Statuto dei lavoratori (T5-10)                                      |
| Registrare un video dentro l'app                        | —       | Chiederebbe il permesso del microfono: il video si sceglie dalla galleria                |
| Appuntamenti creati o spostati dal calendario collegato | —       | Il collegamento è di sola lettura (F1-08)                                                |
| Informativa e termini definitivi, dominio, sito online  | 6       | Qui si scrivono i testi delle sezioni nuove; la pubblicazione è della tappa 6            |

## Regole di dominio

### Chi può ricevere un avviso

- Tutto ciò che parte dalla schermata Avvisi va **solo a chi ha acceso "Offerte e sorprese"**, anche quando il testo parla di ferie. Chi ha un appuntamento toccato da una chiusura è già avvisato dal flusso delle chiusure, che è un messaggio di servizio. Una regola sola non lascia al proprietario il compito di decidere che cosa è promozione.
- Gli avvisi **scelti in base agli appuntamenti** ("non ti vediamo da un po'", "clienti di un barbiere") vanno solo a chi ha acceso anche **"Avvisi in base ai tuoi appuntamenti"** (T5-01, scelta di Matteo). È una spunta facoltativa, spenta di partenza, solo nel profilo; senza la prima non si può accendere, e spegnere la prima spegne anche lei.
- **Mai a un indirizzo email non confermato.** Il profilo nasce alla registrazione, prima del codice, con il consenso già dentro: chiunque può iscrivere l'indirizzo di un altro. Il codice confermato è anche ciò che lega il consenso a una persona (linee guida del Garante del 2013, §2.6.4).
- Mai allo staff, mai a chi ha una data di nascita sotto i 14 anni (T1-14), mai a chi non ha l'app.
- Gli avvisi **scelti in base agli appuntamenti** non vanno a chi ha meno di **18 anni**, nemmeno con il consenso (T5-15, confermato il 28/12/2026). Vale per il motore, per l'anteprima dei destinatari e di nuovo subito prima di spedire. Chi non ha scritto la data di nascita li riceve; dalla tappa 6 (PR 6-bis) servirà la data o la dichiarazione di avere almeno 18 anni.
- I destinatari si calcolano **quando l'avviso parte**, non quando si scrive. Consenso, indirizzo confermato, avviso fermato e scadenza si ricontrollano subito prima di spedire.

### Quanti

- **Al massimo due avvisi in 30 giorni per cliente**, contando insieme pronti e scritti a mano. Trenta giorni che scorrono, non il mese del calendario: due il 31 e due il 1° sarebbero quattro in due giorni.
- Chi è già a due si salta, senza rimandare. Il proprietario lo legge prima nell'anteprima ("7 ne hanno già ricevuti due") e dopo nel riepilogo.
- Nello stesso giro passano prima gli avvisi pronti, poi quelli scritti a mano, dal più vecchio: un "posti liberi" non deve togliere gli auguri a chi compie gli anni quel giorno.

### Quando

- Un avviso parte tra le 9:00 e le 20:30, ora del salone. Fermo in coda oltre le 21 slitta alle 9, se non è scaduto.
- "Invia adesso" parte dopo cinque minuti: fino ad allora si annulla. Fuori orario l'app propone le 9 del giorno dopo.
- Un avviso scritto a mano si programma fino a 12 mesi avanti; al massimo 20 in attesa insieme.
- **Scade** dopo tre giorni quello scritto a mano, alle 21 dello stesso giorno quello pronto: un "Buon Natale" non deve arrivare il 27. Scaduto vuol dire che notifica ed email non partono più; nella campanella c'è già.
- Se il postino era fermo e l'avviso doveva partire da più di 24 ore, non parte e il proprietario lo legge ("Non inviato: programmalo di nuovo").

### Avvisi pronti

| Avviso         | A chi                                                                     | Giorno                                | Di partenza                                      |
| -------------- | ------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------ |
| Compleanno     | Chi ha dato la data di nascita                                            | Il compleanno; il 29/2 diventa 28/2   | Spento; 9:00, 15% sul prossimo taglio, 30 giorni |
| Natale         | Tutti                                                                     | 25 dicembre                           | Spento; 9:00                                     |
| Pasqua         | Tutti                                                                     | `private.pasqua(anno)`                | Spento; 9:00                                     |
| Onomastico     | Chi ha un nome nell'elenco                                                | Dal nome, una data sola per nome      | Spento; 9:00, solo auguri                        |
| Non ti vediamo | Chi ha acceso gli avvisi sugli appuntamenti e manca da 5 settimane (3–26) | Il giorno in cui le settimane passano | Spento; 11:00                                    |

- Nascono tutti **spenti**: i testi li rilegge Luigi prima di accenderli. Titolo, testo, ora, sconto e settimane si cambiano dal gestionale.
- **Acceso dopo l'ora di oggi, comincia domani.** Senza questa regola accendere "Compleanno" alle 18 farebbe partire subito gli auguri del mattino.
- **"Non ti vediamo" guarda una finestra di sette giorni**: l'ultima visita è tra N settimane e N settimane più 7 giorni fa. Così accenderlo il primo giorno non scrive a tutti quelli che mancano da anni, e un giorno di postino fermo non perde nessuno. Una visita, un avviso.
- È una **visita** ogni appuntamento `svolto` e anche ogni `prenotato` già iniziato: una giornata non ancora confermata non deve far dire "non ti vediamo" a chi è venuto ieri. Chi ha un appuntamento futuro è escluso. Serve almeno uno `svolto`.
- **Compleanno una volta l'anno**: la data dell'ultimo augurio resta in `private.auguri_compleanno` e ne blocca un altro per 300 giorni. Senza, chi cambia la data di nascita ogni mese ha uno sconto ogni mese.
- **Onomastico**: si guarda il nome intero, poi la prima parola ("Maria Teresa", poi "Maria"), senza accenti né maiuscole. Un nome che non c'è nell'elenco non riceve niente. L'elenco è una tabella, non codice.

### Avvisi scritti a mano

- **A chi:** tutti · chi manca da almeno N settimane (3–40) ed è venuto negli ultimi 12 mesi · i clienti di un barbiere (almeno un appuntamento svolto con lui negli ultimi 12 mesi).
- **Non si guarda più indietro di 12 mesi**: è il limite che il Garante ha fissato per i dati di dettaglio usati per la profilazione ([provvedimento del 24/2/2005](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/1103045)). Viene prima del GDPR, ma è lo stesso su cui si regge T5-01.
- **Cosa c'è dentro:** titolo (3–40 caratteri), testo (10–160), un pulsante facoltativo ("Prenota" o "Guarda la vetrina"). Unico segnaposto: `[nome]`. Un cliente senza nome lo legge senza buchi: si toglie anche la virgola o lo spazio che lo precede.
- **Stati:** programmato, in invio, inviato, annullato, non inviato. Programmato si cambia e si elimina; in invio si può solo fermare: a chi non è ancora partito si toglie anche dalla campanella e non conta nei due in 30 giorni. Chi l'ha già ricevuto o letto lo tiene.
- Dopo l'invio il proprietario vede i totali: a quanti è andato, quanti saltati per il limite dei due. Mai i nomi e mai chi l'ha letto.

### Canali

- La **notifica sul telefono** c'è sempre. L'**email** si accende in più e va **solo a chi non ha un telefono registrato** (T5-04), come le conferme (T2-11). Ogni avviso resta 90 giorni nella campanella, anche per chi non ha né l'una né l'altra.
- Le email degli avvisi hanno un tetto proprio (`email_promozionali_al_giorno`, 10) e **non tolgono posto a conferme e avvisi di servizio**, che tengono intero il loro (60). Nel giorno peggiore sono 70 delle 100 di Sweego: ne restano 30 per i codici di accesso. Oltre il tetto slittano al giorno dopo se l'avviso non è scaduto, altrimenti si rinuncia. L'anteprima dice quante arriveranno in tempo.
- **Restano spente (tetto a zero) finché il sito non è online**: ogni email promozionale porta il collegamento per smettere, e quel collegamento deve funzionare.

### Sconto di compleanno

- È una percentuale sul prossimo taglio (5–50) con una scadenza (7–90 giorni). Non ha un codice: il cliente apre l'avviso e lo mostra. Nell'app si vede fino a quando vale; scaduto, lo dice.
- **Caso accettato:** niente impedisce di mostrarlo due volte in 30 giorni. Un codice in più da leggere alla cassa costa a tutti più dello sconto dato per errore a uno.
- La notifica dice "Auguri, Marco", non la percentuale: si legge anche a schermo bloccato.

### Lavori

- Un lavoro è una foto (o un video breve, sotto) con il tipo di taglio e, se si vuole, il barbiere che l'ha fatto. Li pubblica solo il proprietario.
- **Permesso di chi compare (F1-15, T5-08).** Prima di pubblicare si sceglie tra "Non si riconosce nessuno" e "Si riconosce, ed è d'accordo". Nessuna delle due è già scelta. Con la seconda l'app ricorda che per un minorenne serve il sì di tutti e due i genitori, e resta scritto chi l'ha segnato e quando.
- Si toglie in due tocchi, subito. "Nascosto" leva il lavoro dagli elenchi ma non il file dal suo indirizzo, e l'app lo dice: se una persona chiede di non comparire più, si toglie. Il file sparisce dal server nello stesso momento; una copia può restare al massimo 24 ore nella cache di chi serve le immagini, e più a lungo sui telefoni che l'hanno già mostrata.
- **Da ogni lavoro si prenota**: con il suo barbiere già scelto, se è attivo e prende prenotazioni; altrimenti "Prenota un taglio".
- Al massimo 500 lavori.

### Video (parte separabile)

- Fino a 30 secondi, scelto dalla galleria, senza audio: l'app non lo riproduce mai e lo toglie dal file dove può. In salone si sentono voci di altri e musica con i suoi diritti.
- **Il video non può passare da Cloudflare con il piano di oggi**: le sue [condizioni](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/) vietano di servire video con i piani Free, Pro e Business, tunnel compreso, se non con un servizio a pagamento. Lo stesso vale per una quantità sproporzionata di immagini: con foto piccole il rischio è basso. Quindi la parte video è l'ultima della tappa e parte solo quando è deciso dove vive il sito (T5-07). Senza, la 0.5.0 esce con le sole foto e niente di quello che c'è va rifatto: la colonna `tipo` c'è da subito.

### Vetrina

- Un prodotto ha foto, nome, descrizione breve, prezzo, reparto, visibile o no, posto in ordine. Si sceglie sempre tra "ha una quantità" (ml o g) e "si vende a pezzo": con la prima, sotto il prezzo si legge il prezzo per litro o per chilo (T5-09).
- Nessun prezzo barrato e nessun "in offerta": un ribasso annunciato vuole il prezzo più basso degli ultimi 30 giorni accanto (Codice del consumo, art. 17-bis).
- La vetrina non nomina mai lo sconto della carta fedeltà, e la carta non nomina un prodotto (T4-09).
- Al massimo 100 prodotti. Ogni prodotto dice "Lo trovi in salone".
- Tipi di taglio e reparti sono dati: si aggiungono, si rinominano e si spengono dal gestionale. Una voce usata non si elimina, si spegne.

### Numeri

- Settimana (da lunedì), mese o anno, anche passati. Il confronto è **a parità di tempo trascorso**: mercoledì alle 15 si confronta con la settimana prima fino a mercoledì alle 15. Un periodo finito si confronta con quello prima intero.
- **Appuntamenti:** quelli già iniziati e non annullati (svolti, non venuti, da confermare). Il giorno è quello di inizio, nel fuso del salone.
- **Da confermare:** detti a parte, con il collegamento alla fine giornata. Finché ci sono, "non venuti" e "clienti nuovi" possono crescere, e la schermata lo scrive.
- **Non venuti:** mancati diviso svolti più mancati. Sotto i 20 appuntamenti si legge "2 su 14" al posto della percentuale.
- **Clienti nuovi:** persone (con o senza app) il cui primo appuntamento svolto cade nel periodo. Chi elimina l'account esce dal conto; un collegamento (F1-16) unisce le due storie. Nel primo mese di uso sono tutti nuovi: la schermata lo dice finché il salone usa l'app da meno di tre mesi.
- **Carte completate:** premi nati nel periodo e non disfatti; accanto, quanti usati.
- Per giorno della settimana (per mese, nella vista anno), per servizio (i primi 8 e "altri"), per barbiere. **Per barbiere solo il numero di appuntamenti**: mancati e clienti nuovi per persona sarebbero una misura del lavoro (T5-10).

### Calendari collegati

- Ogni persona dello staff collegata a una scheda barbiere può creare indirizzi privati dei propri appuntamenti; il proprietario anche dell'intero salone. Al massimo cinque a testa, ognuno con un nome ("Google", "iPhone").
- L'indirizzo si vede **una volta sola**, quando nasce: nel database resta solo la sua impronta. Chi lo perde ne fa un altro. "Rigenera" spegne il vecchio e ne dà uno nuovo.
- **Il nome del cliente è nascosto di partenza**: si legge "Taglio · 30 min". Accendendolo compare nome e iniziale, mai cognome intero, telefono o note. L'anteprima 39 lo mostrava acceso: lo spegniamo perché quel nome finirebbe nei server di Google o Microsoft (GDPR art. 25).
- Chi perde il ruolo o la scheda perde anche il calendario: si controlla a ogni lettura.
- **Quando si aggiorna lo decide il calendario**, non noi: può volerci anche un giorno. La schermata lo dice, e dice che per gli orari di oggi vale l'agenda dell'app. "Aggiornato 2 minuti fa" dell'anteprima 39 non si può promettere.

## Database

Valgono le regole di sempre: migrazioni nuove, RLS su ogni tabella, scritture solo dalle funzioni (`security definer`, `search_path = ''`, `revoke` a `public` e `anon`), rifiuti con `private.rifiuta(codice, messaggio)`, indici su ogni chiave esterna. Chi ridefinisce una funzione parte dalla sua ultima definizione su `main` il giorno della PR.

### 0080 · Consensi

```
profili.consenso_abitudini boolean not null default false · consenso_abitudini_il timestamptz

private.registro_consensi          (si aggiunge soltanto)
  id bigint identity · profilo_id → profili on delete cascade
  consenso ('promozioni' | 'abitudini') · valore boolean · quando timestamptz
  origine ('registrazione' | 'app' | 'link_email' | 'salone' | 'prima_del_registro')
  testo smallint null (versione del testo mostrato; null = non dichiarata)

private.disiscrizioni
  cliente_id pk → profili on delete cascade · gettone uuid unico default gen_random_uuid()
```

- **Perché il registro.** Oggi si conserva solo la data dell'ultimo cambio. Il GDPR (art. 7.1) chiede di poter dimostrare che il consenso c'era il giorno dell'invio: serve la storia.
- La scrive un trigger su `profili`, alla nascita e a ogni cambio di valore. L'origine è quella dichiarata dalla funzione che scrive (`set_config('galluccio.origine_consenso', …, true)`, vale solo in quella transazione e l'API non la può impostare); senza, inserimento → `registrazione`, `auth.uid()` uguale alla riga → `app`, altro → `salone`. Un salvataggio che non cambia il valore non scrive.
- **`cambia_consenso(quale text, valore boolean, testo smallint)`** è la strada dell'app: porta la versione del testo che la persona ha davanti, perché un'app vecchia mostra un testo vecchio. Risponde i due consensi con le loro date. Alla registrazione la versione viaggia nei metadati (`testo_consenso`). Un aggiornamento diretto di `consenso_promozioni` funziona ancora e scrive `null`; `consenso_abitudini` e `auguri_il` non hanno `grant`. I testi di ogni versione stanno in un file solo, `src/lib/consensi/testi.ts`, e non si riscrivono: si aggiunge una versione.
- **Il consenso scelto prima di confermare l'indirizzo non prova chi l'ha dato**: chi registra l'indirizzo di un altro può accendere la spunta, e quando il titolare si registra davvero Auth non aggiorna l'account, rimanda solo il codice. Quindi alla prima conferma dell'indirizzo il database lo spegne (0090: codice, "Password dimenticata"; 0080 per chi entra con Google o Apple), anche se subito dopo cade la rete. L'app, appena il codice è confermato, lo riaccende con `cambia_consenso` se la persona ha la spunta davanti (PR 12).
- Chi ha già un account riceve una riga con il valore di oggi, la sua `consenso_promozioni_il` e origine `prima_del_registro`.
- `private.profilo_prima_di_aggiornare` si estende al consenso nuovo con le stesse regole: lo accende solo il cliente, il salone lo può solo togliere. Spegnere `consenso_promozioni` spegne `consenso_abitudini`; accendere il secondo senza il primo è rifiutato (`serve_il_primo_consenso`).
- `disiscrivi(gettone uuid)` → `jsonb`, per `anon` **e `authenticated`**: chi ha l'accesso aperto sul sito deve poter smettere lo stesso. Spegne tutti e due i consensi dell'account del gettone, chiunque sia collegato, con origine `link_email`. Risponde sempre `{"fatto": true}`, anche per un gettone inventato: non dice se un account esiste. Il gettone è in chiaro perché serve al postino a ogni email, e l'unica cosa che permette è smettere di ricevere.
- `private.esporta_miei_dati_base` aggiunge `consensi` (storia) e il valore nuovo.

### 0081 · Lavori e vetrina (scritture nella 0082)

Nella 0081 le tabelle, i file e le letture di tutti; nella 0082 le funzioni del proprietario.

```
public.categorie
  id uuid pk · ambito ('lavori' | 'vetrina') · nome (2–30, unico per ambito senza maiuscole)
  ordine smallint · attiva boolean · aggiornata_il

public.lavori
  id uuid pk · tipo ('foto' | 'video') · file text unico · copertina text (solo video)
  larghezza, altezza integer · durata_secondi smallint (solo video, 1–30)
  categoria_id → categorie on delete restrict · barbiere_id → barbieri on delete set null
  persona ('nessuno' | 'consenso') · consenso_da → auth.users on delete set null · consenso_il
  visibile boolean · creato_il · aggiornato_il · richiesta uuid unica
  consenso_il pieno se e solo se persona = 'consenso'

public.prodotti
  id uuid pk · foto text unico · larghezza, altezza · nome (2–60) · descrizione (0–140)
  prezzo_centesimi integer (1–99999) · quantita numeric(8,2) null · unita ('ml' | 'g' | 'pezzo') not null
  categoria_id → categorie on delete restrict · visibile · ordine · aggiornato_il · richiesta uuid unica
  quantita piena se e solo se unita non è 'pezzo'
```

- **Chi legge:** tutti, anche senza account, ma solo le righe visibili con categoria attiva e solo le colonne da mostrare (grant per colonna): `persona`, `consenso_da`, `consenso_il` e `richiesta` li vede solo il proprietario, dalle sue funzioni.
- **File:** stesso bucket `salone-pubblico` (5 MB, JPEG, PNG, WebP) con le cartelle `lavori/` e `prodotti/` accanto a `barbieri/`: la regola del percorso diventa una funzione sola, `private.percorso_pubblico_valido(text)`, usata da policy e vincoli. Ogni foto nuova ha un nome nuovo; niente sovrascritture. `infra/supabase/config.jsonc` resta uguale.
- Il bucket dei video (`salone-video`, 50 MB) nasce con la PR dei video, non prima.

| Funzione                                                                        | Chi          | Cosa fa                                                                                                   |
| ------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------- |
| `contenuti_home()` → `jsonb`                                                    | tutti        | Ultimi 10 lavori e primi 10 prodotti visibili, in una richiesta sola                                      |
| `elenco_lavori(categoria uuid, barbiere uuid, dopo jsonb)` → `jsonb`            | tutti        | 24 per volta, dal più recente, con segnalibro (`creato_il`, `id`); le categorie e i barbieri che ne hanno |
| `elenco_vetrina()` → `jsonb`                                                    | tutti        | Reparti e prodotti visibili, in ordine                                                                    |
| `salone_lavori(dopo jsonb)`, `salone_vetrina()`, `salone_categorie()` → `jsonb` | proprietario | Anche i nascosti, con permesso e versione                                                                 |
| `salva_lavoro(...)`, `salva_prodotto(...)`, `salva_categoria(...)` → `jsonb`    | proprietario | Crea (con `richiesta`: ripetere non duplica) o cambia (con `versione`)                                    |
| `togli_lavoro(id uuid)`, `togli_prodotto(id uuid)` → `jsonb`                    | proprietario | Toglie la riga e risponde quali file cancellare                                                           |
| `togli_categoria(categoria uuid)`                                               | proprietario | Elimina una voce vuota; una usata si spegne (`categoria_usata`)                                           |
| `ordina_prodotti(ids uuid[])`, `ordina_categorie(ambito text, ids uuid[])`      | proprietario | Nuovo ordine; rifiuta se l'elenco non è quello di adesso (`elenco_cambiato`)                              |

- **La riga prima, il file dopo** nel togliere; il contrario nel pubblicare. Se la seconda metà fallisce resta un file senza riga, mai una riga senza file. I file orfani di più di un'ora si puliscono quando il proprietario apre l'elenco, come per i barbieri. Per questo una riga nuova accetta solo un file caricato da meno di 55 minuti (`file_mancante`).
- `private.blocca_appuntamenti_cliente` blocca anche le righe di `lavori` con `consenso_da` dell'account che si elimina.
- La migrazione crea le categorie dell'anteprima come dati di partenza (Sfumature, Barba, Classici, Disegni; Capelli, Barba, Cura).

### 0083, 0084 e 0085 · Avvisi: tabelle e campanella, motore, onomastici

```
public.avvisi_automatici
  tipo pk ('compleanno' | 'natale' | 'pasqua' | 'onomastico' | 'assenza')
  attivo boolean · attivo_da timestamptz · titolo · testo · azione ('prenota' | 'vetrina') null
  ora time (09:00–20:30) · email boolean
  sconto_percento smallint, sconto_giorni smallint (solo compleanno) · settimane smallint (solo assenza)
  aggiornato_il

public.avvisi
  id uuid pk · titolo · testo · azione null · email boolean
  a_chi ('tutti' | 'assenti' | 'barbiere') · settimane smallint null · barbiere_id → barbieri on delete restrict
  invia_il timestamptz · stato public.stato_avviso ('programmato', 'in_invio', 'inviato', 'annullato', 'non_inviato')
  fatti_fino_a uuid · accodati_il · inviati integer · saltati integer · concluso_il · creato_il · aggiornato_il
  richiesta uuid unica
  settimane piena se e solo se a_chi = 'assenti'; barbiere_id se e solo se a_chi = 'barbiere'

public.avvisi_ricevuti
  id uuid pk · cliente_id → profili on delete cascade
  avviso_id → avvisi on delete cascade | automatico → avvisi_automatici   (uno solo dei due)
  occorrenza date · titolo · testo (già con il nome) · azione · sconto_percento · sconto_fino_al date
  creato_il · scade_il · letto_il
  unico (avviso_id, cliente_id) · unico (automatico, cliente_id, occorrenza) · indice (cliente_id, creato_il)

private.onomastici (nome text pk, mese smallint, giorno smallint)
private.auguri_compleanno (cliente_id pk → profili on delete cascade, il date)   (la scrive solo il motore)
impostazioni_salone.avvisi_per_cliente smallint (1–2, 2) · email_promozionali_al_giorno smallint (0–30, 0)
```

- Le tre tabelle hanno RLS senza accessi diretti. `avvisi_ricevuti` è insieme la campanella, il conto dei due al mese e la garanzia che nessuno riceva due volte lo stesso avviso.
- **`occorrenza`**: il giorno della festa o del compleanno; per "non ti vediamo" il giorno dell'ultima visita, così una visita dà un avviso solo.
- **`private.accoda_avvisi(quanti integer default 500)` → integer** è il motore. Lo chiama il postino ogni cinque minuti e lo richiama finché risponde zero (al più 20 volte per giro); ogni chiamata è una transazione. Risponde quanti clienti ha lavorato, compresi i saltati di un avviso scritto a mano: contando solo quelli accodati, 500 saltati di fila fermerebbero l'invio a metà.
  1. Prende `pg_try_advisory_xact_lock`: due motori insieme non contano mai male il limite dei due. Chi non la prende risponde zero.
  2. Fuori dalle 9–21 non fa niente. Avvisi pronti per primi: quelli attivi con l'ora passata oggi e `attivo_da` precedente a quell'ora.
  3. Poi gli `avvisi` con `invia_il` passato: oltre 24 ore diventano `non_inviato`, gli altri `in_invio`, e si scorrono i clienti in ordine di id da `fatti_fino_a`.
  4. Per ogni cliente ammesso e sotto il limite: riga in `avvisi_ricevuti` e riga in coda. Gli altri contano in `saltati`.
- I profili si prendono con `for key share skip locked`: un account che si sta eliminando si salta, invece di far fallire tutto il lotto sulla chiave esterna.
- Chi si registra a invio iniziato può restare fuori: accettato.
- **Da "in invio" a "inviato"** lo porta il motore, all'inizio di ogni giro: quando i clienti sono stati scorsi tutti (`accodati_il` pieno) e l'avviso non ha più righe in coda `in_attesa` o `in_invio`. Fino ad allora resta "in invio" e si può fermare, anche per i tre giorni in cui un'email aspetta il suo turno. Se passasse a "inviato" appena accodato, dopo pochi secondi non si fermerebbe più niente.
- **Fermare un avviso partito** (`annulla_avviso`): prende la riga dell'avviso, poi le sue `avvisi_ricevuti` non lette e solo dopo le loro righe in coda `in_attesa`, `fallita` o `annullata` e senza nessun canale già arrivato (`not push_fatta and not email_fatta`: con la notifica consegnata e l'email da riprovare l'avviso è già sul telefono), sempre con `skip locked`: una già presa dal postino è partita, una presa dal cliente è letta, una di un account che si elimina va via da sola. Cancella solo quelle prese in tutte e due le tabelle, più quelle non lette che una riga in coda non l'hanno mai avuta, e ricalcola `inviati`.
- Un barbiere con un avviso a suo nome non si elimina, si spegne: in cascata sparirebbero gli avvisi ricevuti, e con loro il conto dei due in 30 giorni.

| Funzione                                                                       | Chi          | Cosa fa                                                                                                       |
| ------------------------------------------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------- |
| `salone_avvisi()` → `jsonb`                                                    | proprietario | I cinque pronti, i programmati, gli ultimi 50 conclusi                                                        |
| `salva_avviso_automatico(...)` → `jsonb`                                       | proprietario | Testo, ora, sconto, acceso o spento, con `versione`                                                           |
| `salva_avviso(...)`, `annulla_avviso(id uuid, versione timestamptz)`           | proprietario | Crea, cambia, ferma. Un avviso partito non si cambia (`avviso_partito`)                                       |
| `anteprima_avviso(a_chi text, settimane int, barbiere_id uuid, email boolean)` | proprietario | `destinatari`, `con_notifica`, `solo_email`, `email_in_tempo`, `gia_al_limite`, `senza_consenso`. Solo numeri |
| `miei_avvisi()` → `jsonb`                                                      | cliente      | Ultimi 90 giorni, al più 50, con `letto` e `adesso` del server                                                |
| `segna_avvisi_letti(ids uuid[])`                                               | cliente      | Segna letti quelli mostrati: uno arrivato mentre si guarda resta da leggere                                   |

- L'anteprima usa **la stessa funzione** che sceglie i destinatari nel motore (`private.destinatari_avviso`): due query diverse darebbero prima o poi due numeri diversi. Il conto dei 30 giorni è un raggruppamento solo, non una lettura per ogni cliente: così misurato è già al limite della soglia.
- **Scelte fatte costruendo la 0084.** Il motore riceve l'ora da fuori (`accoda_avvisi_alle`) per le prove; ancora nessuno lo chiama, e il permesso al postino arriva con la 0086. `senza_consenso` conta tutti quelli senza il consenso che serve, non solo chi rientrerebbe nella scelta: guardare i loro appuntamenti sarebbe usarli senza quel consenso. Chi è nato il 29 febbraio riceve gli auguri il 28 negli anni che non ce l'hanno.
- **Scelte fatte costruendo la 0083.** `invia_il` vuoto in `salva_avviso` vuol dire tra cinque minuti: un ripensamento non deve inseguire un invio già partito. Accendere un avviso pronto, o cambiarne l'ora, fa ripartire `attivo_da`. La `versione` è `aggiornato_il`, che il motore non tocca. Dalla revisione: l'ultimo augurio non sta sul profilo, che il proprietario legge; gli avvisi si segnano letti per id; uno con lo sconto resta nella campanella finché vale.
- Pulizia notturna: `avvisi_ricevuti` dopo 90 giorni. Gli `avvisi` non hanno dati personali e restano.
- `esporta_miei_dati` aggiunge `avvisi_ricevuti` e `ultimi_auguri_il`.
- Testi con caratteri di controllo o invisibili rifiutati, come il testo del premio (0066). Il segnaposto si sostituisce una volta sola: un cliente che si chiama "[nome]" non manda in giro niente.

### 0086 · Avvisi nella coda

- Tipo nuovo `avviso` in `private.tipo_notifica`, colonna `avviso_ricevuto_id → avvisi_ricevuti on delete cascade` in `private.coda_notifiche`, unica. Canale `push`, oppure `push_o_email` se l'avviso ha l'email accesa. Il valore nuovo dell'enum si confronta come testo nella stessa migrazione (come nella 0065).
- Si allungano i vincoli `oggetto_del_messaggio` e `solo_push_promemoria_e_staff`; i tipi di oggi restano identici.
- **`prendi_lotto`: prima i messaggi di servizio, poi gli avvisi con i posti che restano.** Oggi l'ordine è per ora: mille avvisi delle 9:00 passerebbero davanti alla conferma di chi prenota alle 9:01. L'indice `coda_notifiche_da_inviare_idx` si divide in due parziali (`avviso_ricevuto_id is null` e `is not null`: il tipo come testo non si può usare nella condizione di un indice), così la ricerca dei messaggi di servizio non scorre gli avvisi. Anche l'ordine finale del lotto mette prima quelli di servizio: il postino li lavora in quell'ordine.
- Una riga di avviso presa dopo le 21 slitta alle 9, come quelle con `premio_id`: la condizione di `prendi_lotto` va estesa.
- All'invio si scartano: consenso spento, indirizzo non confermato, secondo consenso spento per gli avvisi che lo chiedono, avviso annullato, avviso pronto spento, scaduto, già letto nella campanella. Il motivo resta in `errore`, come oggi.
- Il lotto porta in più `avviso_ricevuto_id`, `titolo`, `testo`, `scade_il`, `gettone`. Cambiare le colonne di ritorno chiede `drop` e `create`: il permesso al ruolo `postino` va ridato nella stessa migrazione.
- La riga in coda nasce solo se c'è un modo di recapito: chi non ha telefoni, con l'avviso senza email o con il tetto a zero, lo trova nella campanella e basta. Altrimenti si rimanderebbe ogni mattina per tre giorni.
- `prenota_email` oggi rinuncia subito a ogni messaggio senza appuntamento: gli avvisi hanno bisogno di un ramo loro. Per un avviso: parte se le email di avvisi di oggi sono sotto il loro tetto **e** quelle di tutti sono sotto `email_al_giorno`; altrimenti `domani` (alle 9, non alle 8: ore di silenzio; dalla 0092 dopo gli avvisi pronti accesi con email, che scadono in giornata) se è ancora valido, o `rinuncia`.
- **I messaggi di servizio non contano gli avvisi.** Oggi `private.email_inviate_il(giorno)` conta tutta la coda. Nasce `private.email_di_servizio_il(giorno)` (servizio e inattività), e la usano `prenota_email` per il servizio, `anteprima_chiusura` e `prendi_avvisi_inattivita`. `email_inviate_il` resta il conto di tutto: serve agli avvisi e a `controlli.sh`, che misura la quota di Sweego.
- `infra/scripts/controlli.sh`: "messaggio più vecchio in attesa" guarda solo quelli di servizio, più gli avvisi in ritardo di oltre due ore. Senza, ogni avviso a molti clienti farebbe suonare l'allarme. Il tetto degli avvisi pieno scrive un evento suo (`tetto_email_avvisi`), che non fa partire messaggi a Luigi: `tetto_email` resta per le conferme.

**Postino.** Chiama `accoda_avvisi` accanto al promemoria di fine giornata. Notifica: priorità normale, canale Android `novita`, `collapseId` dell'avviso, scadenza a `scade_il` e comunque alle 21 (un telefono riacceso di notte non suona); nei dati solo tipo e id. Email: oggetto uguale al titolo, testo, pulsante, "Ricevi questa email perché hai scelto offerte e sorprese dal salone", collegamento "Non riceverne più", nome e indirizzo del salone; intestazione `List-Unsubscribe` con lo stesso indirizzo. Migrazione e postino si rilasciano insieme.

### 0087 · Numeri

- `numeri_salone(periodo text, giorno date)` → `jsonb`, solo proprietario: `da`, `a`, `finito`, `totali`, `confronto`, `per_giorno` o `per_mese`, `per_barbiere`, `per_servizio`, `primo_giorno` (il primo appuntamento del salone: fin dove si va indietro).
- Una lettura sola di `appuntamenti` per i due periodi insieme, sull'indice della data; il primo appuntamento svolto di una persona si cerca solo per chi compare nel periodo.
- Settimane, mesi e confronto si calcolano sulle date locali del salone, poi si passa agli istanti: le settimane con il cambio dell'ora durano 167 o 169 ore.

### 0088 · Calendari collegati

```
private.calendari_collegati
  id uuid pk · persona_id → auth.users on delete cascade
  barbiere_id → barbieri on delete cascade, null = tutto il salone
  nome (1–30) · impronta bytea unica (sha256 del gettone) · mostra_nome boolean · creato_il
```

- `miei_calendari()`, `collega_calendario(nome text, tutto boolean, mostra_nome boolean)`, `rigenera_calendario(id uuid)`, `cambia_calendario(id uuid, nome text, mostra_nome boolean)`, `scollega_calendario(id uuid)`. Il gettone (32 byte casuali) esce solo da `collega` e `rigenera`.
- **`calendario(g text)`** risponde il file `.ics`, per `anon`, `stable`. È un indirizzo `GET` di PostgREST: con un dominio per il tipo `*/*` la funzione decide l'intestazione `Content-Type: text/calendar` ([documentazione](https://docs.postgrest.org/en/v14/references/api/media_type_handlers.html)). Nessun servizio in più da tenere acceso (T5-11).
- Gettone sbagliato, ruolo perso, scheda staccata: sempre lo stesso 404 (`PT404`), senza distinguere.
- Appuntamenti non annullati da 30 giorni fa a 12 mesi avanti, ore in UTC, `UID` uguale all'id dell'appuntamento (uno spostamento dal gestionale sposta l'evento), righe spezzate a 75 byte senza tagliare una lettera accentata, virgole e a capo protetti. `Cache-Control: no-store`.
- **Rotta sua nel gateway**, `/rest/v1/rpc/calendario`, prima di `rest-v1-protected` e senza chiave: l'indirizzo è più corto e non si spegne il giorno in cui cambia la chiave pubblica. Le altre funzioni senza chiave restano a 401. Il log del gateway per questo percorso si scrive senza indirizzo: oggi terrebbe il gettone in chiaro.
- Provato nella revisione con le immagini e la configurazione di produzione: 200 con `text/calendar`, 404 con un gettone sbagliato, gettone fuori dal log. Restano da provare il tunnel e i calendari veri.

### Ordine dei lock

Motore: serratura del motore → `avvisi` → `profili` (`key share`) → `avvisi_ricevuti` → coda. Fermare un avviso segue lo stesso ordine, `avvisi` → `avvisi_ricevuti` → coda: è anche quello dell'eliminazione dell'account, e al contrario le due si bloccherebbero a vicenda. Eliminazione dell'account: come oggi, poi `lavori.consenso_da` in ordine di id. Nessuna funzione della tappa prende righe di `appuntamenti` per scrivere.

## Schermate del cliente

### Campanella e avvisi

- In Home, in alto a destra, per chi ha fatto l'accesso: punto oro se c'è qualcosa da leggere, e il nome letto dallo screen reader dice quanti ("Avvisi, 2 da leggere"). Il visitatore non la vede.
- `/i-tuoi-avvisi`: elenco dal più recente con titolo, testo, data; `/i-tuoi-avvisi/[id]`: testo intero, pulsante dell'azione, sconto con la sua scadenza. L'indirizzo `/avvisi` è già del gestionale.
- Vuoto, con il consenso spento: "Qui trovi offerte e sorprese del salone, se vuoi riceverle" e il collegamento alle notifiche. Vuoto, con il consenso acceso: "Ancora nessun avviso".
- Un avviso cancellato o di un altro account aperto da una notifica vecchia: "Questo avviso non c'è più" e il ritorno all'elenco.

### Notifiche ed email (18)

- Sotto "Offerte e sorprese" compare la seconda riga quando la prima è accesa: **"Avvisi in base ai tuoi appuntamenti"**, con "Il salone può scriverti, via email o notifica, guardando quando vieni e da quale barbiere, per esempio se non ti vede da un po'. Facoltativo."
- Spegnere la prima dice che si spegne anche la seconda. L'effetto è immediato, tranne per un messaggio già in partenza.

### Disiscrizione

- `/disiscrizione#g=…` sul sito, senza accesso: una frase, un pulsante "Non riceverne più", poi "Fatto. Non riceverai più offerte e sorprese, nemmeno sul telefono. I messaggi sui tuoi appuntamenti continuano ad arrivare". Il gettone sta dopo `#`, quindi non arriva nei log. Aprire la pagina non fa niente: i filtri antispam aprono i collegamenti da soli.
- Senza gettone o senza rete: spiega come farlo dal profilo e offre di riprovare. La pagina non va nei motori di ricerca.

### Lavori e vetrina (6–9)

- In Home "I nostri lavori" e "In vetrina", due caroselli con "Vedi tutti". **Una sezione vuota non si mostra**, e non lascia uno spazio.
- `/lavori`: due colonne sfalsate (3 e 4 su schermi larghi), filtri per tipo e barbiere, 24 per volta scorrendo. Le misure arrivano dal database, quindi le tessere hanno il posto giusto prima della foto e niente salta. `/lavori/[id]`: foto intera, barbiere, tipo, "Prenota con Andrea".
- `/vetrina`: "In salone.", filtri per reparto, prezzo e prezzo per unità, "Lo trovi in salone". Nessun pulsante che sembri un acquisto.
- Un filtro senza risultati non può capitare: si offrono solo quelli che ne hanno.
- Senza rete resta l'ultima Home vista (`versioneCopia` passa a 2); le foto già viste escono dalla cache.

## Schermate del gestionale

### Avvisi (33, 34)

- La scheda Avvisi diventa una pila: elenco, modifica di un avviso pronto, avviso nuovo o programmato, riepilogo di uno concluso.
- Il modulo segue l'ordine dell'anteprima 34: "Come lo vede il cliente" in alto che cambia mentre si scrive, poi testo, a chi, quando, email. Sotto "a chi", i numeri veri: "Lo ricevono 212 clienti. 7 ne hanno già avuti due questo mese. 90 non hanno acceso le offerte".
- Per i gruppi scelti dagli appuntamenti la riga aggiunge "Solo chi ha accettato gli avvisi in base ai suoi appuntamenti, guardando gli ultimi 12 mesi", altrimenti un numero basso sembra un errore.
- Con zero destinatari si può programmare lo stesso, con un avviso.
- "Invia adesso" chiede conferma con il numero di persone; nei cinque minuti prima resta in cima "Parte alle 15:42 · Annulla".

### Salone → Foto dei lavori, Vetrina (43–45)

- Due righe accese in `voci-salone.ts`, un elenco a griglia per una, con la tessera "Aggiungi" per prima.
- **Dal pulsante alla pubblicazione in meno di un minuto** (criterio 13): foto scelta → **la prima domanda è quella sul permesso** → da lì parte il caricamento mentre si compila il resto → "Pubblica" aspetta solo ciò che manca. Il bucket è pubblico: prima della risposta la foto resta sul telefono. Uscire a metà toglie subito il file; se l'app si chiude di colpo lo toglie la pulizia degli orfani. Per i prodotti il caricamento parte appena scelta la foto.
- Foto ridotta a 1440 punti sul lato lungo, WebP, senza dati nascosti (posizione, telefono), come per i barbieri.
- Il proprietario può cambiare tutto tranne la foto: per una foto diversa si fa un altro lavoro. Per i prodotti la foto si cambia.
- "Tipi di taglio" e "Reparti" si gestiscono dal menu della schermata.

### Salone → Numeri (47)

- Selettore settimana, mese, anno; frecce per il periodo prima e dopo; tessere e barre della `DESIGN.md` ("Tessera numero", "Barra di confronto"). In fondo: "Solo conteggi: gli incassi non sono nell'app".
- Ogni barra ha il suo numero scritto: il colore da solo non dice niente.

### Salone → Calendari collegati (39)

- Visibile anche al barbiere, per il suo. Tre pulsanti (Google, Apple, Outlook) che creano l'indirizzo e aprono il calendario giusto; "Copia l'indirizzo" per gli altri. L'elenco di quelli attivi con nome, "Rigenera" e "Scollega".
- "Promemoria del calendario" dell'anteprima 39 non c'è: ogni calendario tratta a modo suo i promemoria di un indirizzo esterno, e l'app avvisa già il barbiere.

## Prestazioni (regola 16)

Soglie sul database locale con 30.000 appuntamenti, 8.000 clienti, 500 lavori, 100 prodotti e 50.000 avvisi ricevuti; in CI il doppio. Le larghezze delle miniature sono fisse perché ogni misura nuova è un'immagine nuova da fare per `imgproxy`, che ha mezza CPU: chiedere i pixel esatti di ogni telefono, come oggi per quattro barbieri, vanificherebbe la cache.

| Cosa                                                    | Soglia                                                                                                                                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contenuti_home`, `elenco_vetrina`, `miei_avvisi`       | 10 ms                                                                                                                                                                                         |
| `elenco_lavori`, prima e ventesima pagina, con filtro   | 15 ms                                                                                                                                                                                         |
| `accoda_avvisi` quando non c'è niente                   | 5 ms con gli avvisi pronti spenti; 100 ms il giorno di una festa, dopo l'invio, con clienti che non possono riceverlo (misurati da 24 a 45; gira ogni 5 minuti, nessuna schermata lo aspetta) |
| `accoda_avvisi` con tutti i pronti accesi, dopo l'invio | 250 ms nel giorno peggiore, con 1.000 onomastici (misurato 180 ms su 8.000 clienti)                                                                                                           |
| `accoda_avvisi`, un lotto da 500                        | 400 ms (misurato 55–130 con gli auguri, 26 con un avviso scritto a mano)                                                                                                                      |
| `anteprima_avviso`                                      | 100 ms (prototipo: 107 ms con una lettura per cliente, da qui il raggruppamento)                                                                                                              |
| `prendi_lotto` con 8.000 avvisi in attesa               | invariato: la misura di oggi, con i messaggi di servizio nel primo lotto                                                                                                                      |
| Conferma di una prenotazione durante un invio a tutti   | parte nel giro dopo, come oggi                                                                                                                                                                |
| `numeri_salone` settimana, anno                         | 40 ms, 150 ms                                                                                                                                                                                 |
| `calendario`, un barbiere, 12 mesi                      | 80 ms                                                                                                                                                                                         |
| Home, primo contenuto                                   | invariato: lavori e vetrina arrivano dopo e sotto la prima schermata                                                                                                                          |
| Griglia dei lavori, processore rallentato 4 volte       | 55 fotogrammi al secondo di media scorrendo 200 foto                                                                                                                                          |
| Miniature                                               | cinque larghezze fisse (240, 360, 480, 720, 1080), la prima sopra la misura della tessera; al più 40 kB fino a 480                                                                            |
| Peso del sito                                           | non più di 20 kB compressi in più, video escluso                                                                                                                                              |

## Dispositivi (regola 17)

Tutte le schermate nuove entrano in `npm run schermate` su ogni voce di `scripts/dispositivi.js`, con: elenco pieno, vuoto, caricamento, errore; titolo e testo al massimo della lunghezza; nome del cliente lunghissimo; foto altissima e larghissima; prezzo a cinque cifre; testo al 200%; tastiera aperta nei moduli; numeri con zero appuntamenti e con dodici mesi pieni.

## Compliance

- **Offerte e sorprese.** Consenso (GDPR art. 6.1.a; art. 130 Codice privacy), separato, facoltativo, revocabile come si è dato. Ogni email ha il modo per smettere (art. 130, comma 5), ogni notifica si spegne dal profilo: è quello che chiede la [linea guida 4.5.4](https://developer.apple.com/app-store/review/guidelines/#push-notifications) di App Store.
- **Avvisi in base agli appuntamenti.** Scegliere le persone da quando vengono e con chi è profilazione: il Garante chiede un consenso specifico e distinto da quello per la pubblicità ([provvedimento del 24/2/2005](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/1103045), [linee guida del 4/7/2013](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/2542348)). Nessuna decisione automatica con effetti sulla persona (art. 22).
- **Minimizzazione.** Il proprietario vede quanti, mai chi. Nessuna misura delle letture. La data di nascita non compare a nessuno dello staff. L'informativa dice che la data serve agli auguri di compleanno, il nome a quelli di onomastico, e che per scegliere si guardano al più 12 mesi di appuntamenti.
- **Fornitori.** Expo, Apple e Google ricevono il testo degli avvisi; Sweego ricevimento e testo delle email. La [politica d'uso di Sweego](https://www.sweego.io/?p=4529) ammette le email di marketing con consenso e disiscrizione, e chiede reclami sotto lo 0,08%: con i nostri numeri **una sola segnalazione come spam supera la soglia**, e l'account è lo stesso che manda i codici di accesso. Da qui email spente di partenza, tetto basso, solo a chi non ha notifiche e ha confermato l'indirizzo (T5-04).
- **Sconto di compleanno.** Uno sconto in percentuale sul servizio stesso: per noi non è un'operazione a premio, come T4-09. Entra nella stessa verifica prima della pubblicazione.
- **Foto delle persone.** Consenso alla pubblicazione (GDPR art. 6.1.a, art. 7; legge 633/1941, art. 96), con revoca. La spunta dell'app dice quando, non prova chi: al salone serve un foglio da firmare, con tutti e due i genitori per i minorenni. Il testo va scritto con l'informativa (T5-08, ST-09).
- **Prezzi in vetrina.** Il prezzo per unità di misura va scritto anche dove si pubblicizza un prodotto con il suo prezzo (Codice del consumo, art. 14, comma 4). Tra le esenzioni dell'art. 16 c'è il prodotto non alimentare venduto solo a pezzo, non il negozio piccolo; l'art. 17 prevede sanzioni. Per questo la scelta nel modulo è obbligatoria (T5-09).
- **Numeri per barbiere.** Solo quanti appuntamenti. Vanno comunque nell'informativa dello staff e nella verifica con il consulente del lavoro (T3-08).
- **Calendari.** Scegliendo Google, Apple o Outlook lo staff porta fuori dal nostro server orario e servizio, e il nome breve se lo accende: la schermata lo dice prima.
- **Permessi.** Galleria e fotocamera dicono anche "le foto dei lavori e dei prodotti". Niente microfono, niente accesso a tutta la galleria.
- **Contenuti caricati.** Li pubblica solo il proprietario: non sono contenuti degli utenti ai sensi della linea guida 1.2.
- **Conservazione.** Avvisi ricevuti 90 giorni, coda 30, storia dei consensi quanto l'account, calendari finché si scollegano.

## Prove

| Area        | Cosa si prova                                                                                                                                                                                                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consensi    | Ogni origine scritta giusta; salvataggio senza cambi; il salone non accende; il secondo senza il primo; gettone falso, di un altro, usato due volte; disiscrizione con l'accesso aperto, dello stesso account e di un altro; versione del testo assente; account eliminato              |
| Destinatari | 13 anni e 364 giorni, 14 anni oggi; 18 anni oggi e domani per gli avvisi scelti dagli appuntamenti; staff; indirizzo mai confermato; senza consenso; solo il primo consenso; appuntamento futuro; visita di ieri non confermata; 34, 35, 42 e 43 giorni; nessuna visita                 |
| Limite      | Terzo avviso in 30 giorni; 30 giorni esatti; due avvisi alla stessa ora con un posto solo; pronto e scritto a mano insieme                                                                                                                                                              |
| Tempo       | 29 febbraio; Pasqua di dieci anni; acceso alle 8:59 e alle 9:01; notte del cambio dell'ora; postino fermo un'ora, un giorno, tre giorni; invio alle 20:30                                                                                                                               |
| Testi       | `[nome]` in testa, in coda, due volte, senza nome; nome di 100 caratteri, con emoji, con accenti; caratteri invisibili; 160 caratteri esatti                                                                                                                                            |
| Coda        | Conferma in mezzo a 8.000 avvisi; consenso tolto tra accodamento e invio; avviso fermato a metà (via anche dalla campanella e dal conto dei due); tetto degli avvisi pieno e generale no; tutti e due pieni; i test di oggi passano senza modifiche                                     |
| Corse       | Due motori insieme; motore contro eliminazione dell'account; annulla contro partenza, contro il postino che prende il lotto e contro l'eliminazione di un account che ha ricevuto l'avviso; due proprietari sullo stesso avviso; consenso spento e acceso di continuo                   |
| Contenuti   | Cliente e barbiere che provano a scrivere; percorso con `../`; file di un'altra cartella; categoria usata che si elimina; due richieste uguali; riordino con un prodotto appena aggiunto; colonne del permesso lette da `anon`                                                          |
| Numeri      | Periodo vuoto; settimana del cambio dell'ora; 31 marzo contro febbraio; anno bisestile; cliente collegato a metà periodo; premio disfatto; nessuna giornata confermata                                                                                                                  |
| Calendari   | Gettone rigenerato, ruolo tolto, scheda staccata; nome con virgola, punto e virgola, a capo, emoji; riga lunga con accenti; rotta senza chiave e le altre ancora a 401; lettura del file con un vero lettore iCalendar; `POST` e `HEAD`; il gettone che non compare nei log             |
| Schermate   | Doppio tocco su Pubblica e su Invia; rete persa a metà caricamento; foto da 48 megapixel e da 10 pixel; foto HEIC; uscita con modifiche; notifica di un avviso aperta da un altro account; anteprima lenta che arriva dopo un'altra scelta; notifica su un'app senza il canale `novita` |

Lo stress nuovo sta in `scripts/stress-avvisi-clienti.js` (`stress-avvisi.js` prova gli avvisi Telegram al proprietario). Invarianti: nessun cliente oltre due avvisi in 30 giorni, nessuno senza consenso, nessun doppione, ogni avviso concluso ha `inviati` uguale alle sue righe se nessun account è stato eliminato, altrimenti maggiore.

## Criteri di accettazione

1. Con "Offerte e sorprese" spento un cliente non riceve nessun avviso, né in notifica né per email né nella campanella, ma riceve l'annullamento del suo appuntamento.
2. "Non ti vediamo da 5 settimane" arriva solo a chi ha acceso anche la seconda spunta, una volta per assenza, e mai a chi è venuto ieri ma non è ancora stato confermato.
3. Un cliente con due avvisi negli ultimi 30 giorni non ne riceve un terzo; il proprietario lo legge prima di inviare.
4. Mentre parte un avviso a 8.000 clienti, chi prenota riceve la conferma nei tempi di sempre.
5. Il proprietario ferma un avviso programmato, anche nei cinque minuti dopo "Invia adesso", e nessuno lo riceve.
6. Dall'email si smette con un tocco, senza password; aprire il collegamento senza toccare non cambia niente.
7. Il proprietario pubblica una foto e un prodotto dal telefono in meno di un minuto ciascuno; senza scegliere sul permesso la foto non si pubblica.
8. Un lavoro tolto sparisce subito da app e sito, e dopo 24 ore nemmeno il suo indirizzo diretto risponde.
9. Un visitatore apre lavori e vetrina, tocca "Prenota con Andrea", accede e si trova Andrea già scelto.
10. I numeri della settimana corrispondono a un conteggio fatto a mano sull'agenda, anche nella settimana del cambio dell'ora. Un barbiere non li può leggere.
11. Un barbiere vede i suoi appuntamenti in Google Calendar e Calendario Apple; tolto il suo accesso, l'indirizzo smette di rispondere.
12. Tipi di taglio, reparti, testi e orari degli avvisi cambiano dal gestionale senza aggiornare l'app.

## Decisioni

Voci T5-01 – T5-12 in [`../decisioni-aperte.md`](../decisioni-aperte.md#tappa-5-avvisi-e-contenuti).
