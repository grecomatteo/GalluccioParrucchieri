# Tappa 4: fedeltà

Specifica della quarta tappa. Riprende [`requisiti-prodotto.md`](requisiti-prodotto.md) (sezioni "Carta fedeltà", "Conferma di fine giornata", "Clienti", "Lettura del QR", "Notifiche ed email") e non la ripete: qui c'è solo ciò che serve per costruire e provare la tappa. Regole visive in [`../../DESIGN.md`](../../DESIGN.md), parole in [`../../CONTEXT.md`](../../CONTEXT.md), schermate 19, 20, 29–32 in [`../../design/riferimenti/`](../../design/riferimenti/) (`cliente-carta-profilo.jpg`, `sito-cliente-carta.jpg`, `proprietario-chiusure-fine-giornata.jpg`, `proprietario-appuntamenti-avvisi.jpg`, `sito-gestionale-clienti.jpg`), movimento in [`../../design/prototipi/movimento/`](../../design/prototipi/movimento/). Il piano con le PR è in [`../piano/tappa-4-fedelta.md`](../piano/tappa-4-fedelta.md).

Stato: proposta del 23/12/2026, da rivedere in un thread separato prima dello sviluppo (regole 10 e 18). Migrazioni riservate: blocco **0053–0069** (0053–0060 previste qui, il resto per le correzioni delle revisioni). Le correzioni che arrivano dalla prova della 0.3.0 usano numeri dal **0070**, assegnati dal coordinatore.

## Obiettivo

Alla fine della tappa il salone chiude la giornata con un tocco, ogni taglio fatto diventa un timbro sulla carta del cliente e, a carta piena, il cliente mostra un QR e ha il suo sconto. Luigi e i barbieri hanno la scheda di ogni cliente, anche di chi non ha l'app, e quando quella persona si registra Luigi le passa tagli e timbri sull'account.

## Chi è coinvolto

| Persona      | Cosa fa in questa tappa                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cliente      | Guarda e gira la carta, vede quanti timbri mancano, mostra il QR, riprenota un taglio dallo storico                                                      |
| Barbiere     | Conferma i propri appuntamenti, apre elenco e schede dei clienti, legge il QR e applica il premio, aggiunge o toglie timbri                              |
| Proprietario | Tutto questo per tutti i barbieri e anche oltre il limite dei giorni; collega un cliente senza app al suo account; decide timbri, sconto, testo e limite |
| Matteo       | Prova la tappa con tre account (proprietario, barbiere, cliente) e due dispositivi                                                                       |

## Dentro e fuori

Dentro:

1. **Conferma di fine giornata** (schermata 29), anche nei giorni seguenti, con promemoria al proprietario.
2. **Carta fedeltà** (19, 20) in app e sul sito, con il movimento approvato (F1-17, SW-03).
3. **Premio e QR** (20, 32): codice che dura 2 minuti e vale una volta, lettura dal gestionale.
4. **Clienti** (30, 31): elenco con ricerca e filtri, scheda, timbri a mano, collegamento a un account (F1-16).
5. **Salone → Carta fedeltà**: numero di timbri, sconto, testo, giorni per confermare, ora del promemoria.
6. **Notifiche**: "Premio pronto" al cliente, promemoria di fine giornata al proprietario.
7. **Debiti della tappa 3**: colonne `nome_cliente` e `telefono_cliente` tolte, riga della carta nel dettaglio dell'appuntamento, card "Fine giornata" nella barra laterale.

Fuori:

| Cosa                                                            | Dove va | Perché                                                                                                  |
| --------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------- |
| Carta nel Wallet di Apple e Google                              | ST-04   | Tappa successiva alla pubblicazione                                                                     |
| Importi, valore dello sconto applicato, scontrini               | —       | Niente incassi nell'app (F1-09)                                                                         |
| Premi diversi dallo sconto (prodotto in omaggio, taglio gratis) | —       | Un omaggio può essere un'operazione a premio con regolamento e cauzione: vedi [Compliance](#compliance) |
| Scadenza dei timbri o del premio                                | —       | Nessuno l'ha chiesta; i timbri vivono quanto l'account (T2-13) o la scheda (T2-12)                      |
| Auguri di compleanno, avvisi, numeri del salone                 | 5       | La data di nascita non compare nella scheda cliente: non serve a niente di questa tappa                 |
| Lettura del QR con la fotocamera dal browser                    | —       | Sul sito il gestionale legge il codice scritto a mano (T4-07); la fotocamera è nell'app                 |
| Blocco di chi non si presenta                                   | —       | Nessun blocco (F1-06): la scheda dice quante volte è mancato                                            |

## Regole di dominio

### Timbri

- **Un appuntamento svolto, un timbro**, qualunque servizio. Lo assegna la conferma, mai la prenotazione. Chi è segnato "non venuto" non lo prende.
- Un appuntamento non dà mai due timbri: lo garantisce un indice unico, non solo il codice.
- Un appuntamento senza cliente (account eliminato, scheda tolta) si conferma lo stesso e non dà timbri.
- **Anche i clienti senza app hanno una carta**, che vede solo il salone: è ciò che passa sull'account al momento del collegamento.
- **Carta piena.** Al timbro numero N (oggi 10) nasce un **premio pronto** con lo sconto e il testo di quel momento, e la carta riparte da zero per i timbri dopo. Se lo sconto cambia, chi ha già il premio pronto tiene quello promesso.
- **Tagli fatti con il premio pronto e non ancora usato** (T4-01, scelta di Matteo in arrivo): contano per la carta successiva. Così si costruisce; se Matteo sceglie l'altra strada, cambia solo la condizione dentro `private.muovi_carta` e un testo.
- Ci possono essere più premi pronti insieme: si usa prima il più vecchio, uno per QR.
- **Cambio del numero di timbri.** Vale da subito per tutti. Se si abbassa, chi ha già abbastanza timbri riceve il premio nella stessa operazione, e il gestionale dice prima a quanti succede. Se si alza, nessuno perde un premio già pronto.

### Conferma

- Un appuntamento è **da confermare** se è `prenotato` e il suo orario di fine è passato. Un giorno è da confermare se ne contiene almeno uno.
- Nella schermata entrano tutti gli appuntamenti del giorno già iniziati, non annullati: i `prenotato` spuntati come venuti, i `mancato` già segnati come non venuti.
- Il giorno è quello di inizio, nel fuso del salone.
- Il barbiere conferma i propri, il proprietario quelli di tutti (F1-14).
- **Limite:** si conferma il giorno stesso e nei `giorni_conferma` successivi (7, impostabile da 1 a 30). L'ultimo giorno utile è compreso.
- Oltre il limite l'appuntamento resta `prenotato`, senza timbro. Lo sistema solo il proprietario, uno alla volta, dalla scheda del cliente.

### Correzioni

- Dopo la conferma si può cambiare idea su un singolo appuntamento, con le stesse regole di persona e di limite.
- **Da venuto a non venuto** toglie il timbro. Se con quel timbro la carta si era riempita e il premio non è ancora stato usato, il premio torna indietro. Se il premio è già stato usato e sulla carta non resta niente da togliere, lo stato cambia ma il timbro resta consumato: la carta non va mai sotto zero e il cliente non ha debiti.
- **Da non venuto a venuto** dà il timbro, a meno che quell'appuntamento ne abbia già uno consumato.
- **A mano**: barbiere e proprietario aggiungono o tolgono timbri dalla scheda (da 1 a 12 per volta, utile per chi porta la vecchia carta di carta). I requisiti si contraddicevano: la tabella dei permessi lo dava anche al barbiere, il testo solo al proprietario. Vale la tabella (T4-03); resta scritto chi l'ha fatto e quando.

### Premio

- **Con l'app o dal sito** il cliente gira la carta e mostra il QR. Il codice cambia a ogni apertura, vale 2 minuti e una volta sola; aprirne uno nuovo spegne quello di prima, anche su un altro telefono.
- **Senza QR** (cliente senza app, telefono scarico) lo staff usa il premio dalla scheda, con una conferma. Resta scritto che è stato usato a mano e da chi.
- **Applicato per sbaglio**: "Rimetti il premio" dallo storico della scheda, il barbiere entro il limite dei giorni, il proprietario sempre.

## Database

Tutto in migrazioni nuove, RLS su ogni tabella, scritture solo dalle funzioni (`security definer`, `search_path = ''`, `revoke` a `public` e `anon`), rifiuti con `private.rifiuta(codice, messaggio)`. Chi ridefinisce una funzione parte dalla sua ultima definizione su `main` al momento della PR, non da quella citata qui.

### 0053 · Carta e timbri

```
public.carte
  id uuid pk · numero bigint identity, unico
  cliente_id uuid unico → profili on delete cascade
  cliente_senza_app_id uuid unico → clienti_senza_app on delete cascade
  timbri smallint ≥ 0 · creata_il · aggiornata_il
  esattamente uno tra cliente_id e cliente_senza_app_id

public.premi
  id uuid pk · carta_id → carte on delete cascade
  sconto_percento smallint · testo text · timbri_spesi smallint
  stato public.stato_premio ('pronto', 'usato', 'tolto')
  pronto_il · usato_il · modo ('qr' | 'a_mano') · usato_da → auth.users on delete set null
  usato_il e modo pieni se e solo se lo stato è 'usato'

private.movimenti_carta            (si aggiunge soltanto)
  id bigint identity · carta_id → carte on delete cascade
  tipo ('taglio', 'taglio_tolto', 'a_mano', 'carta_piena', 'premio_tolto')
  quantita smallint ≠ 0 · appuntamento_id → appuntamenti on delete set null
  premio_id → premi on delete cascade · richiesta uuid unica
  fatto_da → auth.users on delete set null · creato_il · annullato_il
```

- **Perché un registro e un totale.** Il registro spiega ogni numero e regge le correzioni; il totale in `carte.timbri` serve a elenchi e filtri senza sommare. Invariante, controllata dallo stress: `carte.timbri` = somma di `quantita`, e sempre `0 ≤ timbri < N`.
- **Un timbro per appuntamento:** indice unico parziale su `appuntamento_id` dove `tipo = 'taglio' and annullato_il is null`. La correzione scrive `taglio_tolto` e segna `annullato_il` sulla riga di prima: è l'unica colonna del registro che cambia.
- **Una strada sola:** `private.muovi_carta(carta uuid, tipo text, quantita integer, appuntamento uuid, richiesta uuid)` blocca la carta, scrive il movimento, aggiorna il totale e poi mette in regola i premi: finché `timbri ≥ N` crea un premio (`carta_piena`, −N); se il totale scende sotto zero e c'è un premio pronto toglie il più recente (`premio_tolto`, + i suoi `timbri_spesi`); se non c'è, non scrive niente e lo dice a chi chiama.
- **Trigger su `appuntamenti`** (`private.timbra_appuntamento`, dopo inserimento e dopo il cambio di `stato`): entra in `svolto` → `taglio` +1; esce da `svolto` → `taglio_tolto` −1. Sta nel trigger e non nella funzione di conferma perché così vale per ogni strada, anche una correzione da SQL. Il cambio di cliente non lo fa scattare: del collegamento si occupa la 0057.
- La carta nasce con il profilo e con la scheda senza app (trigger dopo inserimento) e, nella migrazione, per chi c'è già. Gli appuntamenti già `svolto` ricevono il loro timbro.
- **Impostazioni** nuove in `impostazioni_salone`: `carta_timbri` (4–12, 10), `carta_sconto_percento` (5–50, 20), `carta_premio_testo` (3–80 caratteri, "su un prodotto a scelta del salone"), `giorni_conferma` (1–30, 7), `ora_promemoria_conferma` (`time`, 19:30). Nessun grant di scrittura diretta: le cambia la 0059.
- `mia_carta()` → `jsonb`: `numero`, `timbri`, `timbri_totali`, `sconto_percento`, `premio_testo`, `premi_pronti` (id, sconto, testo, pronto_il, dal più vecchio), `ultimo_uso` (quando e quale sconto) e `adesso` del server.
- `esporta_miei_dati` aggiunge la chiave `carta` (numero, timbri, movimenti con tipo, quantità e data, premi). Non dice chi dello staff l'ha fatto. La versione dello scarico resta 3: si aggiunge soltanto.

### 0054 · Conferma di fine giornata

- `appuntamenti.confermato_il timestamptz`, pieno solo con stato `svolto` o `mancato`; per gli `svolto` che ci sono già vale `aggiornato_il`. Chi ha confermato lo dice il registro delle modifiche (T3-08): nessuna colonna nuova verso un account.
- Indice parziale su `appuntamenti` per i `prenotato` ordinati per fine: serve a trovare i giorni da confermare senza leggere l'agenda.

| Funzione                                                                                         | Cosa fa                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `giornate_da_confermare()` → `jsonb`                                                             | `giornate` (giorno, da_confermare, giorni_rimasti), dal più vecchio; per il proprietario anche `oltre_limite`, al più 50 (appuntamento, cliente, nome breve, inizio). Il barbiere vede solo i suoi                      |
| `fine_giornata(giorno date)` → `jsonb`                                                           | `appuntamenti` già iniziati (id, inizio, fine, barbiere_id, barbiere, cliente con nome breve, servizio, stato, confermato, prende_timbro), `non_iniziati` (quanti), `si_puo` (falso oltre il limite) e `giorni_rimasti` |
| `conferma_giornata(giorno date, venuti uuid[], non_venuti uuid[])` → `jsonb`                     | Conferma in una transazione. Risponde `venuti`, `non_venuti`, `timbri`, `premi`, `restano`, `saltati` (id e motivo)                                                                                                     |
| `salone_correggi_presenza(appuntamento_id uuid, venuto boolean, versione timestamptz)` → `jsonb` | Cambia un appuntamento solo, confermato o no. Risponde `timbro` (`dato`, `tolto`, `consumato`, `nessuno`)                                                                                                               |

- **`conferma_giornata` tocca solo ciò che l'app ha mostrato.** Un appuntamento del giorno che non è in nessuna delle due liste resta com'è e finisce in `restano`: qualcuno aggiunto mentre la schermata era aperta non viene confermato di nascosto.
- **Si salta senza fermare gli altri** chi nel frattempo è stato annullato, spostato a un altro giorno (`cambiato`) o confermato da un altro (`gia_confermato`). Ripetere la stessa chiamata dopo una risposta persa non cambia niente.
- **Si rifiuta tutto** se una lista contiene un appuntamento di un altro barbiere (`non_tuo`), uno non iniziato (`non_ancora_iniziato`), lo stesso id due volte o più di 300 (`parametri_non_validi`), o se il giorno è futuro o oltre il limite (`oltre_limite`), anche per il proprietario.
- Lo stato cambia con un `update` solo: un segnale solo del tempo reale (T3-03).
- `salone_segna_mancato` (ultima definizione nella 0032) resta per il "non venuto" durante il giorno, ma rifiuta un appuntamento confermato (`gia_confermato`, l'app usa la correzione) e "Era venuto" oltre il limite.

### 0055 · Premio e codici

```
private.codici_premio
  premio_id uuid pk → premi on delete cascade
  codice text unico (8 caratteri) · creato_il · scade_il · letto_da · letto_il
```

- **Il codice** sono 8 caratteri casuali (`extensions.gen_random_bytes`) da un alfabeto di 32 senza 0, O, 1, I: 40 bit, validi 2 minuti e provabili solo da un account dello staff. È lo stesso nel QR (`galluccio:XXXXXXXX`) e scritto sotto. Nessun dato personale. Una riga per premio: riaprire la carta la sovrascrive, quindi la tabella non cresce. Sta in chiaro perché vive 2 minuti in uno schema che l'API non legge.

| Funzione                                                                      | Chi     | Cosa fa                                                                                                                                                                        |
| ----------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mio_codice_premio()` → `jsonb`                                               | cliente | Codice nuovo per il premio pronto più vecchio: `codice`, `scade_il`, `adesso`, `premio_id`. Senza premi: `premio_non_pronto`                                                   |
| `salone_leggi_codice(codice text)` → `jsonb`                                  | staff   | `premio_id`, sconto, testo, nome breve, numero della carta. Dalla lettura chi l'ha letto ha 5 minuti per applicarlo, così un codice letto all'ultimo secondo non scade in mano |
| `salone_usa_codice(codice text)` → `jsonb`                                    | staff   | Usa il premio. `usato_il`, `ripetuta`                                                                                                                                          |
| `salone_usa_premio(premio_id uuid)` → `jsonb`                                 | staff   | Lo stesso dalla scheda, `modo = 'a_mano'`                                                                                                                                      |
| `salone_rimetti_premio(premio_id uuid)`                                       | staff   | Da `usato` a `pronto`; il barbiere entro `giorni_conferma`                                                                                                                     |
| `salone_muovi_timbri(cliente uuid, quanti integer, richiesta uuid)` → `jsonb` | staff   | Da −12 a 12, mai 0. `timbri`, `premi_pronti`. `nessun_timbro` se si toglie più di quanto c'è, premi pronti compresi                                                            |

- **Tre rifiuti diversi per il codice**, perché chi è in salone deve sapere cosa dire: `premio_gia_usato` (con l'ora), `codice_scaduto`, `codice_non_valido` (mai esistito o sostituito da uno più nuovo).
- **Risposta persa.** Se la stessa persona ripete `salone_usa_codice` entro 5 minuti dall'uso, riceve l'esito di prima con `ripetuta: true`, non un errore. `richiesta` fa lo stesso per i timbri a mano: due tocchi con lo stesso uuid contano una volta, e lo stesso uuid su un altro cliente è rifiutato.
- Maiuscole, spazi, trattini e prefisso del QR si puliscono nel database; tutto il resto che non sono 8 caratteri dell'alfabeto è `codice_non_valido`.
- La pulizia notturna (`private.pulisci_fedelta()`) toglie i codici scaduti da un giorno e vuota `fatto_da` e `usato_da` dopo 24 mesi, come il registro delle modifiche (T3-08).

### 0056 · Elenco e scheda dei clienti

- `elenco_clienti(testo text, filtro text, dopo jsonb, quanti integer default 50)` → `jsonb`: `clienti` (id, tipo, nome, cognome, ultime tre cifre, tagli, timbri, premi_pronti, mancati, prossimo) e `dopo` per la pagina seguente; `totale` solo nella prima. `filtro`: `tutti`, `premio_pronto`, `senza_app`. Ordine per nome normalizzato e id, pagine per chiave e non per scarto. `testo` con le stesse regole di `cerca_clienti`; vuoto vuol dire tutti. I conteggi si fanno solo sulle righe della pagina.
- `scheda_cliente(cliente uuid)` → `jsonb`: tipo, nome, cognome, telefono, cliente_dal, tagli, mancati, numero della carta, timbri, timbri_totali, premi pronti, prossimo appuntamento e, per il proprietario, `candidati` se la scheda è senza app (account con lo stesso telefono: id, nome, cognome, ultime tre cifre).
- `storico_cliente(cliente uuid, prima_di timestamptz, quanti integer default 30)` → `jsonb`: appuntamenti (con stato, confermato, timbro), timbri a mano, premi pronti, usati e tolti, in un ordine solo, con chi l'ha fatto (nome e iniziale) per le azioni dello staff.
- **Telefono al barbiere** con la regola di T3-05: intero solo se il cliente ha un appuntamento futuro o finito da al più 30 giorni, altrimenti le ultime tre cifre. Mai email, data di nascita o consenso, neanche al proprietario: la scheda non ne ha bisogno.
- `appuntamento_salone` aggiunge `carta` (timbri, totale, premi pronti) e `confermato_il`. `agenda_salone` **non cambia**: di un giorno ha poco margine sulla soglia di 30 ms.

### 0057 · Collegare un cliente senza app

`salone_collega_cliente(scheda uuid, cliente uuid)` → `jsonb` (`appuntamenti`, `timbri`, `premi`, `staccati`), solo il proprietario: sposta dati personali su un altro account e non si annulla (T4-04).

1. Appuntamenti e serie passano all'account, con il marcatore delle operazioni del salone.
2. Se due appuntamenti **futuri** si sovrappongono si ferma tutto (`appuntamenti_sovrapposti`, con l'elenco): il proprietario ne sposta uno. Se si sovrappongono nel **passato** quello della scheda resta senza cliente e conta in `staccati`: non si può più spostare e bloccherebbe il collegamento per sempre. Il suo timbro passa comunque.
3. Movimenti e premi della scheda cambiano carta e il totale dell'account diventa la somma dei due: nessun movimento nuovo, altrimenti i timbri conterebbero due volte. Se la somma riempie la carta, nasce il premio.
4. La scheda si cancella, con la sua carta.
5. Nessuna "Prenotazione confermata" per appuntamenti che la persona ha già: il trigger della coda riconosce il passaggio e crea solo i promemoria ancora futuri.
6. Il registro delle modifiche scrive `collegato` su ogni appuntamento passato di mano.

Il telefono scritto in un profilo non è verificato: lo stesso numero è un suggerimento, non una prova. L'app lo dice prima della conferma: chi collega deve avere davanti la persona.

### 0058 · Notifiche della fedeltà

- Tipi nuovi `premio_pronto` e `fine_giornata`. Sono i primi messaggi **non legati a un appuntamento**: in `private.coda_notifiche` `appuntamento_id` e `periodo_previsto` diventano facoltativi, con `premio_id` e `giornata` al loro posto e un vincolo che dice per ogni tipo quale c'è. Una coda sola, come nell'[ADR 0005](../adr/0005-notifiche-coda-e-postino.md): tentativi, ricevute, telefoni non validi e tetto delle email valgono già. Una seconda coda copierebbe tutto questo. Serve anche agli avvisi della tappa 5.
- Si ridefiniscono `prendi_lotto` (0042) e le funzioni che leggono l'appuntamento del messaggio (`chiudi_ricevuta`, `togli_token`, `rimanda` e quelle che la PR trova): ogni `join` su `appuntamenti` diventa facoltativo e ogni regola sul periodo vale solo per i tipi che ce l'hanno.
- **`premio_pronto`**: nasce con il premio, solo per chi ha un account, solo notifica. Parte dopo 10 minuti, così una conferma corretta subito non manda un messaggio falso, e mai tra le 21 e le 9 (ora del salone): slitta alle 9. All'invio si scarta se il premio non è più pronto o la preferenza `avviso_premio` è spenta. I premi nati prima di questa migrazione non si annunciano.
- **`fine_giornata`**: `private.accoda_promemoria_conferma()`, chiamata dal postino ogni 5 minuti. Per oggi, dopo il più tardi tra `ora_promemoria_conferma` e la fine dell'ultimo appuntamento, se c'è qualcosa da confermare, una riga per ogni proprietario con `avvisi_staff_fine_giornata` accesa. Notifica ed email. Un solo messaggio per persona e giorno (indice unico). All'invio si scarta se il giorno è già confermato, se la persona non è più proprietario o dopo 3 ore di ritardo. Con il tetto delle email pieno si rinuncia all'email invece di spostarla a domani. I giorni dimenticati li ricorda l'avviso nell'agenda, non altre email.
- Un messaggio senza appuntamento porta all'app `tipo` e, per la fine giornata, `giornata`. Le app 0.3 ignorano un tipo che non conoscono: il tocco apre l'app e basta.

| Tipo            | Titolo             | Testo                                                                                            |
| --------------- | ------------------ | ------------------------------------------------------------------------------------------------ |
| `premio_pronto` | La carta è piena   | Hai il 20% su un prodotto a scelta del salone. In salone gira la carta e mostra il QR.           |
| `fine_giornata` | Chi è venuto oggi? | Hai 12 appuntamenti da confermare. (email: "Da confermare: martedì 12 gennaio 2027", senza nomi) |

### 0059 · Impostazioni della carta

- `salva_carta_fedelta(timbri, sconto_percento, premio_testo, giorni_conferma, ora_promemoria, versione)` → `jsonb`, solo proprietario. Se il numero di timbri scende, nella stessa transazione nascono i premi di chi ci arriva. Con una versione vecchia rifiuta (`impostazioni_cambiate`): due proprietari non si sovrascrivono.
- `anteprima_carta_fedelta(timbri)` → quanti clienti avrebbero subito un premio, con e senza app.

### 0060 · Colonne vecchie

Toglie `appuntamenti.nome_cliente`, `telefono_cliente` e il vincolo `senza_nomi_scritti`. Prima si ferma con un errore se una riga ha ancora un valore. Ridefinisce `cancella_account` ed `esporta_miei_dati`, aggiorna seed, script, tipi e fotografia dei permessi.

### Ordine dei lock

Profili dei clienti coinvolti (`for key share`, in ordine di id) → lock consultivo del cliente → `blocca_staff` → telefono → lock dei barbieri → scheda senza app → appuntamenti (`for update`, in ordine di id) → **carte (in ordine di id) → premi → codici** → coda.

- `conferma_giornata` prende **tutte** le carte prima di cambiare gli stati. Se le prendesse il trigger, riga per riga, due barbieri con gli stessi clienti in ordine diverso andrebbero in stallo.
- I profili vanno presi prima delle righe perché la coda dei premi li tocca con la chiave esterna, e l'eliminazione dell'account parte da lì.
- L'eliminazione di un account dello staff vuota da sé `fatto_da` e `usato_da`, dopo `blocca_appuntamenti_cliente`, in ordine di id.

## Schermate del cliente

### La carta (19, 20)

- `src/app/(cliente)/carta.tsx`. Titolo "La tua carta.", la carta, la frase con quanti timbri mancano, poi "I tuoi tagli" (appuntamenti `svolto`, dal più recente) con "Riprenota", che apre il passo 2 con servizio e barbiere come nel dettaglio. L'elenco è virtualizzato e la carta è la sua testata. Da 900 punti carta a sinistra (420 × 283) ed elenco a destra.
- **Fronte:** logo, nome, "N° 0482", timbri, numero grande in trasparenza. **Retro**, nero con filo oro: quanti timbri mancano e il premio; con un premio pronto, sconto e QR.
- **Il QR sta sul retro della carta** (requisiti e `DESIGN.md`), non in una card sotto come nella schermata 20. Modulo nero su fondo bianco con il suo margine, almeno 132 punti di lato. **Sotto** la carta, fuori dal disegno e quindi libere di crescere con il testo ingrandito: il premio, il codice a gruppi di quattro, il tempo che resta.
- **Numero di timbri dal database** (4–12): una riga fino a 5, due righe da 6 in su, la prima mai più corta. Il timbro è di 40 punti sulla carta da 350 e scala con lei; sulla carta più stretta (240, pieghevole chiuso) resta riconoscibile. Il token `carta-fedelta.timbri` si toglie: il 10 non deve stare nel codice.
- **Con un premio pronto** la carta è piena. Se ci sono già timbri per la prossima, sotto c'è "2 timbri già sulla prossima carta". Con più premi: "2 premi pronti".
- **Parole:** "timbro" ovunque, mai "punto"; "premio" e poi lo sconto. Le anteprime usavano tutti e due.

### Il codice

- Si chiede quando il retro è in vista, non all'apertura della schermata. Allo scadere, se la carta è ancora girata e l'app è davanti, se ne prende uno nuovo; dopo 5 rinnovi (10 minuti) compare "Mostra di nuovo".
- Il tempo che resta si calcola con l'ora del server (`src/lib/orologio.ts`): un telefono con l'ora sbagliata mostra il conto giusto.
- Con il QR in vista l'app rilegge la carta ogni 4 secondi. Quando il premio risulta usato la carta si gira sul fronte, mostra i timbri rimasti e dice "Premio usato". Fuori da quel momento nessuna rilettura a tempo.
- **Senza rete:** la carta mostra l'ultima lettura in memoria con l'avviso di sempre; al posto del QR "Serve la rete per mostrare il codice" con "Riprova". Nessuna copia sul telefono (T1-22).

### Movimento

- Prototipo approvato (F1-17): tempi, molle e limiti dai token `movimento.carta`. **Reanimated 4 e Gesture Handler 3, solo trasformazioni e opacità di `View`** (ADR 0004): chiude ST-02 senza un motore 3D.
- Trascinare o inclinare non fa ridisegnare niente a React: tutto sul thread dell'interfaccia.
- **Fronte e retro** sono due strati con la stessa rotazione; a 90° l'opacità passa dall'uno all'altro. `backfaceVisibility` da solo su Android non basta.
- Il logo e le forbici dei timbri sono immagini già pronte sul telefono, SVG fermi sul sito (come l'apertura).
- **Scorrere resta possibile.** Il trascinamento comincia dopo 8 punti in orizzontale; se il dito parte in verticale vince lo scorrimento. Una volta preso, la carta segue in tutte e due le direzioni. Senza questa regola, con il telefono girato la carta riempie lo schermo e non si scorre più.
- **Timbro nuovo:** se dall'ultima visita i timbri sono aumentati, i nuovi battono uno dopo l'altro (al più 3, gli altri sono già lì). L'ultimo numero visto resta sul telefono sotto la chiave dell'account e si toglie all'uscita.
- **Riduci movimento:** carta ferma, dissolvenza al posto del giro, timbri già posati.
- **Accessibilità:** la carta è un pulsante ("Carta fedeltà, 8 timbri su 10. Mancano 2 timbri al premio", azione "Gira la carta"). Il lato nascosto non si legge. Il QR ha un'etichetta e il codice si legge lettera per lettera; il conto alla rovescia non si annuncia ogni secondo, solo quando cambia il codice.

### Altrove

- **Conferma della prenotazione:** una riga con i timbri che mancano ("Ancora 2 timbri al premio") o il premio pronto. Se la carta non si legge, la riga non c'è: la conferma non aspetta.
- **Profilo → Notifiche:** interruttore "Premio pronto" accanto ai promemoria.

## Schermate del gestionale

### Fine giornata (29)

- `/agenda/fine-giornata?giorno=AAAA-MM-GG`. Ci si arriva dalla card della barra laterale, dall'avviso in cima all'agenda, dalla notifica. L'avviso compare quando c'è un giorno passato da confermare, o oggi quando tutti gli appuntamenti sono finiti: "Mercoledì 9: 2 da confermare · Apri", e con più giorni "3 giorni da confermare". Dice i giorni che restano solo quando sono 2 o meno.
- "Chi è venuto?" · giorno con le frecce tra quelli da confermare · per il proprietario le pillole Tutti e i barbieri · una riga per appuntamento (ora, cliente, servizio, barbiere) con un interruttore a due stati, venuto e non venuto · barra ferma in basso con "25 timbri · 1 non venuto" e "Conferma la giornata".
- Il filtro cambia cosa si vede e cosa si conferma: con "Luigi" scelto il pulsante dice "Conferma Luigi" e manda solo i suoi.
- Dopo la conferma: quanti timbri, quanti premi, chi è rimasto fuori e perché, con "Rivedi". Le righe confermate restano in vista con "Correggi".
- Con l'agenda cambiata mentre la schermata è aperta (tempo reale) si rilegge; le scelte fatte restano, le righe nuove arrivano spuntate e segnate "nuovo".
- Senza rete si guarda e non si conferma.
- `Oltre il limite` (proprietario): elenco con il collegamento alla scheda di ogni cliente.

### Clienti (30, 31)

- `/clienti`: titolo con il totale, ricerca (gli stessi 300 ms e la stessa pulizia di "Chi viene?"), filtri Tutti, Premio pronto, Senza app, "Leggi QR". I filtri "Oggi", "Fissi" e "Mancati" dell'anteprima non sono nei requisiti e non si fanno. Elenco virtualizzato, pagina dopo quando mancano 10 righe.
- `/clienti/[id]`: sotto 900 punti una schermata; da 900 elenco a sinistra e scheda a destra, con il cliente scelto nell'indirizzo.
- **Scheda:** nome, "Cliente dal 2023" o "Senza app"; Chiama e WhatsApp se il telefono c'è; tre riquadri (prossimo, timbri, non venuto); la carta in piccolo e ferma; storico; "Prenota per Marco", che apre il nuovo appuntamento con il cliente già scelto.
- **Azioni:** "Aggiungi o togli timbri" (regolatore da 1 a 12, conferma che dice il risultato), "Usa il premio senza QR", "Collega a un account" (proprietario, scheda senza app), "Rimetti il premio" e "Correggi" sulle righe dello storico.
- **Collegamento:** candidati con lo stesso telefono per primi, poi la ricerca tra i soli clienti con l'app. La conferma mostra i due nomi uno accanto all'altro e cosa passa: "3 appuntamenti e 2 timbri passano sulla carta di Franco Pace. Non si può annullare. Fallo solo con la persona davanti."
- Dal dettaglio dell'appuntamento, la riga "Carta fedeltà" dice "8 di 10" e apre la scheda; un appuntamento confermato mostra "Correggi" al posto di "Segna come non venuto".

### Leggere il QR (32)

- `/clienti/leggi-qr`, dall'elenco e dalla scheda. Nell'app `expo-camera` (`CameraView`, solo codici `qr`), smontata quando la schermata non è in vista. Il permesso si chiede al tocco su "Leggi QR", dopo una riga che dice a cosa serve; se è negato, "Apri le impostazioni" e il campo del codice.
- **"Scrivi il codice"** c'è sempre, sotto l'inquadratura; sul sito c'è solo quello. Il motivo: `expo-camera` nel browser scarica il lettore (circa 1 MB) da una CDN esterna quando il browser non ne ha uno suo, e il sito non usa servizi esterni (SW-04).
- Un QR che non è nostro si ignora con "Non è una carta del salone", senza chiamare il server. Dopo una lettura l'inquadratura si ferma: lo stesso codice non parte trenta volte al secondo.
- Valido: nome, "20% su un prodotto a scelta del salone", "Applica il premio". Scaduto o sostituito: "Il codice è scaduto. Fai girare di nuovo la carta al cliente." Già usato: "Premio già usato oggi alle 17:32."
- Se l'esito si perde (rete), l'app riprova da sola la stessa chiamata: l'esito è quello vero grazie a `ripetuta`.

### Salone → Carta fedeltà

- `/salone/carta`, solo proprietario: anteprima della carta che cambia mentre si scrive, timbri, sconto, testo, giorni per confermare, ora del promemoria.
- Abbassando i timbri: "14 clienti hanno già abbastanza timbri e ricevono subito il premio."
- Sotto il testo: "Scrivi 'a scelta': uno sconto su un prodotto solo segue altre regole." (vedi [Compliance](#compliance)).
- Nel profilo dello staff proprietario l'interruttore "Promemoria di fine giornata".

## Prestazioni (regola 16)

Soglie sul database locale con 21.000 appuntamenti, 5.000 clienti con l'app e 3.000 senza, 80.000 movimenti; in CI il doppio, come oggi (`scripts/stress-tempi.js`).

| Cosa                                                 | Soglia                                                                                          |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `mia_carta`, `mio_codice_premio`                     | 10 ms                                                                                           |
| `salone_leggi_codice`, `salone_usa_codice`           | 15 ms                                                                                           |
| `giornate_da_confermare`, `fine_giornata` (60 righe) | 15 ms, 25 ms                                                                                    |
| `conferma_giornata` 60 e 200 appuntamenti            | 150 ms, 500 ms                                                                                  |
| `elenco_clienti` prima pagina, pagina 50, con filtro | 30 ms ciascuna                                                                                  |
| `scheda_cliente`, `storico_cliente`                  | 20 ms, 25 ms                                                                                    |
| `salone_collega_cliente` con 200 appuntamenti        | 300 ms                                                                                          |
| `accoda_promemoria_conferma` quando non c'è niente   | 5 ms (gira ogni 5 minuti)                                                                       |
| `agenda_salone` di un giorno                         | invariata: 30 ms, misurata di nuovo dopo l'indice e la colonna nuovi                            |
| Carta sul sito, processore rallentato 4 volte        | 55 fotogrammi al secondo di media, nessuno oltre 32 ms, durante trascinamento e giro            |
| Carta sull'emulatore Android con GPU                 | almeno il 90% della misura di base, versioni alternate nella stessa sessione (metodo ADR 0004)  |
| Ridisegni di React durante il trascinamento          | zero (test con un contatore)                                                                    |
| Peso del sito                                        | non più di 25 kB compressi in più; `expo-camera` non entra nel pacchetto del sito (controllato) |

Se la carta resta sotto soglia su un telefono vero si tolgono nell'ordine riflesso e ombra mobile; solo dopo si valuta Skia, come per l'apertura.

## Dispositivi (regola 17)

Tutte le schermate nuove entrano in `npm run schermate` su ogni voce di `scripts/dispositivi.js`: carta (vuota, a metà, con 4 e con 12 timbri, piena davanti, piena dietro, due premi, senza rete, caricamento), fine giornata (da confermare, confermata, vuota, 60 righe), elenco e scheda (con l'app, senza app, senza telefono, nome lunghissimo), leggi QR (permesso negato, codice a mano con la tastiera aperta, valido, scaduto), collegamento, impostazioni. Più due controlli propri: il QR disegnato si legge davvero (si decodifica dallo screenshot) su ogni dispositivo e a ogni scala, e il pulsante "Conferma la giornata" resta raggiungibile con il testo al massimo e il telefono girato.

## Compliance

- **Base giuridica.** La carta è parte del servizio chiesto dal cliente: esecuzione del contratto (GDPR art. 6.1.b), senza consenso. Il Garante lo dice per la fidelizzazione "in senso stretto" ([provvedimento del 24/2/2005](https://www.garanteprivacy.it/home/docweb/-/docweb-display/print/1103045)). Il consenso servirebbe per profilare o fare pubblicità con questi dati: **non si fa**. I filtri dell'elenco servono al banco, non a scegliere a chi mandare offerte; la tappa 5 non può usarli senza il consenso F1-12.
- **Minimizzazione.** Nessun importo, nessun prodotto scelto con lo sconto. QR senza dati personali. Email e notifiche al proprietario senza nomi di clienti.
- **Conservazione.** Carta, timbri e premi quanto l'account o la scheda, poi via insieme. Codici: un giorno. Chi dello staff ha fatto un'operazione: 24 mesi. I messaggi in coda: 30 giorni.
- **Diritti.** Carta e movimenti nello scarico; tutto si cancella con l'account; il salone corregge i timbri sbagliati.
- **Collegamento.** Dà a un account la storia di una scheda: solo il proprietario, con la persona davanti, mai in automatico per uguaglianza del telefono.
- **Operazioni a premio (DPR 430/2001).** L'art. 6 esclude gli sconti, anche su un prodotto diverso da quello comprato purché lo sconto non serva a promuovere proprio quel prodotto; il ministero considera invece operazione a premio la parte di un buono valido solo per prodotti specifici di altro genere ([FAQ 62](https://www.mimit.gov.it/images/stories/FAQ_a_gennaio_2024-2.pdf)). Per questo il premio è **sempre uno sconto in percentuale, su un prodotto a scelta**, l'app non permette omaggi e il testo proposto dice "a scelta". È la nostra lettura, non un parere: prima della pubblicazione (tappa 6) la conferma chi segue la contabilità del salone (T4-09).
- **App Store.** Lo sconto è su un prodotto fisico venduto in salone: niente acquisti in app. Testo del permesso della fotocamera che dice tutti e due gli usi: "Serve per leggere il QR del premio di un cliente e per scattare la foto di un barbiere." "La carta è piena" informa sullo stato della propria carta, non promuove, e si spegne (linea guida 4.5.4).
- **Google Play.** Su Android il lettore è ML Kit, che manda a Google dati tecnici del dispositivo e d'uso ([dichiarazione](https://developers.google.com/ml-kit/android-data-disclosure)): va nella scheda "Sicurezza dei dati" e nell'informativa. L'immagine resta sul telefono. `RECORD_AUDIO` non deve comparire: `recordAudioAndroid: false` e un test sul manifest generato.
- **Per l'informativa:** sezione "Carta fedeltà" (cosa, perché, quanto, chi lo vede), ML Kit per lo staff, notifica del premio, promemoria al proprietario.

## Prove

**pgTAP**, un file per migrazione. Oltre alle strade normali:

- **Carta:** appuntamento che diventa `svolto` due volte; `svolto` → `mancato` → `svolto` con il premio pronto, usato, assente; carta che si riempie con un timbro a mano; 12 timbri aggiunti con 9 sulla carta; numero di timbri abbassato e rialzato; premio tolto quando il numero nel frattempo è cambiato; cliente senza carta impossibile; cliente che prova a leggere o scrivere carte, premi e movimenti altrui dall'API.
- **Conferma:** le due domeniche del cambio dell'ora; appuntamento a cavallo della mezzanotte; ultimo giorno utile e primo oltre; barbiere con un id altrui in lista; id inesistente, doppio, annullato, spostato, di domani; liste vuote; giorno senza appuntamenti; barbiere disattivato o scollegato; cliente eliminato; fuso del salone diverso da Roma.
- **Codici:** al limite esatto dei 2 minuti; sostituito; letto a 1:59 e applicato a 2:30; applicato due volte dalla stessa persona e da due; premio tolto da una correzione tra lettura e uso; testo sporco, vuoto, lunghissimo, con caratteri Unicode simili.
- **Collegamento:** sovrapposti nel futuro e nel passato, serie attiva, entrambi con premio pronto, scheda già collegata da un altro, account dello staff, cliente uguale, somma che riempie la carta, coda senza conferme false.
- **Coda:** ogni tipo vecchio si comporta come prima (i test di oggi passano senza modifiche), ricevuta non valida su un messaggio senza appuntamento, tetto delle email pieno, promemoria a cavallo della mezzanotte.

**Stress** (`scripts/stress-fedelta.js`, `stress-collegamento.js`): proprietario e quattro barbieri che confermano insieme lo stesso giorno; conferma contro correzione, contro annullamento, contro spostamento, contro eliminazione dell'account del cliente e del barbiere; lo stesso codice da 20 sessioni (un solo uso); codice nuovo mentre si applica quello vecchio; timbri a mano contro conferma sulla stessa carta; collegamento contro nuovo appuntamento sulla scheda; cambio del numero di timbri contro conferma. Invarianti: totale = somma dei movimenti, `0 ≤ timbri < N`, al più un timbro vivo per appuntamento, uno `svolto` con cliente ha sempre il suo timbro, un premio usato una volta, mai `40P01`.

**App:** test dei moduli puri (disposizione dei timbri da 4 a 12, testi al singolare e al plurale, conto alla rovescia con l'ora del telefono sbagliata, codice nel QR letto e scritto), RNTL sulle schermate, prova con il backend vero dall'inizio alla fine (prenota → svolto → timbro → carta piena → QR → usato → zero).

## Criteri di accettazione

1. Il proprietario conferma una giornata di 26 appuntamenti con un tocco dopo averne tolto uno: 25 clienti hanno un timbro in più, uno no.
2. Lo stesso vale due giorni dopo; l'ottavo giorno la conferma è rifiutata e il proprietario sistema l'appuntamento dalla scheda.
3. Un barbiere vede e conferma solo i suoi appuntamenti; i due che confermano insieme non si bloccano e nessun timbro è doppio.
4. Al decimo timbro il cliente riceve la notifica, gira la carta e mostra il QR; il salone lo legge una volta e la carta riparte dai timbri fatti dopo il decimo.
5. Uno screenshot del QR è rifiutato dopo 2 minuti, o prima se la carta è stata riaperta o il premio usato.
6. Una conferma sbagliata si corregge e la carta torna giusta, anche se si era già riempita.
7. Un cliente senza app con 3 tagli si registra; il proprietario lo collega e lui vede 3 timbri e 3 tagli, senza ricevere messaggi falsi.
8. Timbri, sconto, testo, limite e ora del promemoria cambiano dal gestionale senza aggiornare l'app.
9. La carta segue il dito senza scatti su un Android economico, si usa con lo screen reader, con la sola tastiera e con "riduci movimento".
10. Il barbiere non vede il telefono intero di un cliente che non viene da più di 30 giorni; un cliente non vede niente di un altro.

## Decisioni

| Codice | Punto                                      | Stato                                                        |
| ------ | ------------------------------------------ | ------------------------------------------------------------ |
| T4-01  | Tagli fatti con il premio non ancora usato | Scelta di Matteo in arrivo; si costruisce "contano"          |
| T4-02  | Registro dei timbri e premi a parte        | Deciso (tecnico)                                             |
| T4-03  | Chi aggiunge e toglie timbri a mano        | Deciso: barbiere e proprietario, con il nome nel registro    |
| T4-04  | Chi collega una scheda a un account        | Deciso: solo il proprietario                                 |
| T4-05  | Codice del premio                          | Deciso (tecnico)                                             |
| T4-06  | Messaggi non legati a un appuntamento      | Deciso (tecnico): la stessa coda                             |
| T4-07  | Fotocamera sul sito                        | Deciso (tecnico): solo codice a mano                         |
| T4-08  | Movimento della carta                      | Deciso (tecnico), chiude ST-02; conferma su un telefono vero |
| T4-09  | Operazioni a premio                        | Lettura nostra; da confermare prima della pubblicazione      |

Dettagli e motivi in [`../decisioni-aperte.md`](../decisioni-aperte.md).
