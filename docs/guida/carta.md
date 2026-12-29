# Carta fedeltà

Come funziona la carta fedeltà nell'app del cliente e sul sito: il disegno, il movimento, dove mettere le mani. Le regole visive sono in [`DESIGN.md`](../../DESIGN.md#carta-fedeltà-il-disegno), le regole dei timbri nella [specifica della tappa 4](../spec/tappa-4-fedelta.md).

## La schermata

La scheda "Carta" (`src/app/(cliente)/carta.tsx`, componenti in `src/components/carta/`) ha la carta viva, la frase con quanto manca, "I tuoi tagli" (gli appuntamenti `svolto`, dal più recente) con "Riprenota".

- **Disposizione** (`disposizione-carta.tsx`). Fino a 900 punti è un solo elenco virtualizzato con la carta come testata; la carta è larga quanto lo spazio, al massimo 420. Da 900 punti la carta sta a sinistra (420 × 283), ferma, e l'elenco a destra scorre da solo.
- **Due letture indipendenti.** `useMiaCarta()` (`mia_carta()`) e `useMieiAppuntamenti()`: se una fallisce ha il suo "Riprova" e l'altra resta. Il nome viene dal profilo; se non si legge la carta c'è, senza nome. Se fallisce una rilettura resta l'ultima carta con "Dati non aggiornati"; se resta appesa, l'avviso arriva dopo 5 secondi e la rotella si ferma ([architettura](architettura.md#livello-dati)).
- **Una carta illeggibile è un errore.** `leggiCarta()` (`src/lib/carta/lettura.ts`) controlla ogni campo del json: un numero assurdo o uno sconto pronto rovinato danno "Riprova", mai una carta con numeri inventati.
- **Carta piena.** Con uno sconto pronto il database dà zero timbri: `timbriMostrati()` disegna la carta piena, `scontoMostrato()` lo sconto promesso allora, e sotto c'è scritto che i nuovi tagli non danno timbri finché non lo si usa (T4-01). Il pulsante oro "Mostra il codice" la gira, come il tocco sulla carta; sul retro la frase dello sconto si legge solo se gli sconti sono più di uno, perché quello mostrato è già scritto sulla carta.
- **Timbri nuovi.** `useCartaInVista()` confronta `timbri_ricevuti`, che cresce anche quando la carta si riempie, con il numero dell'ultima visita ([dove si salva](architettura.md#livello-dati)). La carta mostrata cambia solo con la scheda in vista: un timbro arrivato mentre il cliente è altrove batte quando torna, una volta sola: finita la battuta `nuovi` torna a zero, così girare il tablet (la carta si rimonta) non la ripete. Alla prima visita su un dispositivo non batte niente.
- **Quando si rilegge.** A ogni ritorno sulla scheda, trascinando in giù, al ritorno in primo piano dopo 5 minuti. Nessuna rilettura a tempo, tranne mentre si mostra il [codice dello sconto](#il-codice-dello-sconto).
- **"Riprenota"** usa `comeRiprenotare()` e `rottaRiprenota()`, le stesse del dettaglio di un appuntamento: passo 2 con servizio e barbiere, o passo 1 se il servizio non c'è più o ce n'è già uno in programma.

Le stesse letture servono altrove: la riga nella [conferma della prenotazione](prenotazione.md) e la sezione "Carta fedeltà" dei termini d'uso, che prende numero di timbri e sconto da `impostazioni_salone` (`useRegoleCarta()`). Se non si leggono, i termini rimandano alla carta.

## Il codice dello sconto

A carta piena il cliente gira la carta e mostra il QR in salone. Le regole del database sono in [Backend](backend.md); qui c'è cosa fa l'app.

| File                              | Cosa fa                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `src/lib/carta/codice.ts`         | Legge `mio_codice_premio()`, testo del QR, codice a gruppi e lettera per lettera  |
| `src/lib/carta/codice-premio.ts`  | `useCodicePremio(premio, rileggiCarta)`: quando chiedere, rinnovare e smettere    |
| `src/components/carta/qr.tsx`     | Il QR sulla carta; il disegno è `src/components/qr/`, comune al codice di accesso |
| `src/components/carta/codice.tsx` | Sotto la carta: codice, tempo che resta, "Riprova", "Mostra di nuovo"             |

- **Si chiede solo con la carta girata e la scheda in vista**, non all'apertura. Ogni giro chiede un codice nuovo, che spegne quello di prima. Non si salva da nessuna parte (T1-22). Rigirandola in fretta vale la richiesta già partita: due insieme potrebbero arrivare al server in ordine inverso e lasciare a schermo un codice spento.
- **Il tempo che resta** è `scade_il` meno `adesso`, tutte e due del server, contato da quando parte la richiesta. L'ora del telefono può essere sbagliata di un giorno; se viene corretta a codice aperto, al ritorno nell'app se ne prende uno nuovo. Con la rete lenta il codice sparisce un po' prima di scadere, mai dopo. Non si usa `src/lib/orologio.ts` perché sul sito non vede l'ora del server.
- **Allo scadere** se ne prende uno nuovo, cinque volte; poi "Il codice è scaduto" e "Mostra di nuovo". Finché arriva quello nuovo al posto del QR c'è la sagoma: chiederlo prima della scadenza spegnerebbe quello che in salone stanno inquadrando. Con l'app nello sfondo non si chiede niente; al ritorno un codice ancora buono resta quello.
- **Usato in salone.** Con il codice in vista, e per i 5 minuti dopo in cui il salone può ancora applicarlo, la carta si rilegge ogni 4 secondi. Se lo sconto non c'è più e `ultimo_uso` è cambiato, la carta torna sul fronte, vuota (o piena, se c'è un secondo sconto), e dice "Sconto usato" finché non la si gira, si cambia scheda o la carta cambia ancora. Se l'ha tolto una correzione del salone, `ultimo_uso` non cambia e il messaggio non c'è (`scontoAppenaUsato()`).
- **Senza rete** il quadrato del QR sparisce e sotto la carta c'è "Serve la rete per mostrare il codice" con "Riprova". Sul sito riprova da solo quando la rete torna. Un codice già in vista resta: in salone vale ancora.
- **Il QR** è nero su bianco con 4 quadratini di margine, correzione "Q" (regge un quarto del disegno coperto) e quadratini su pixel interi. "Inverti colori" di iPhone non lo tocca. Dove non sta sulla carta va sotto.
- **Ogni secondo si ridisegna solo la riga del tempo**, non la carta né il QR.

## I due componenti

| Componente     | File                                          | Quando si usa                                                                   |
| -------------- | --------------------------------------------- | ------------------------------------------------------------------------------- |
| `CartaFedelta` | `src/components/carta-fedelta/index.tsx`      | Carta ferma, un lato alla volta: anteprima delle impostazioni del salone        |
| `CartaViva`    | `src/components/carta-fedelta/carta-viva.tsx` | Carta che segue il dito, si gira e riceve i timbri nuovi: schermata del cliente |

`CartaViva` ha le proprietà di `CartaFedelta` più due:

- `onGira(lato)`: il cliente ha girato la carta. Il lato lo tiene chi la usa (`lato`), così la schermata sa quando chiedere il codice dello sconto e può riportare la carta sul fronte.
- `nuovi`: quanti timbri sono arrivati dall'ultima visita. Gli ultimi, al più tre, battono uno dopo l'altro; gli altri sono già lì.

Con uno sconto pronto chi la usa passa `timbri` uguale a `totale`: la carta è piena, anche se il cliente ha già timbri per la prossima.

## Dove sta il codice

| File (`src/components/carta-fedelta/`)  | Cosa fa                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| `disposizione.ts`                       | Misure per ogni larghezza, righe dei timbri, lato del QR. Funzioni pure                   |
| `movimento.ts`                          | Freno, inclinazione, lato visibile, luce, ombra, battito del timbro, molle. Funzioni pure |
| `testi.ts`                              | Le parole, al singolare e al plurale, anche per lo screen reader                          |
| `fronte.tsx`, `retro.tsx`, `timbro.tsx` | Le due facce e i timbri                                                                   |
| `riflesso.tsx`                          | La luce: una sfumatura già pronta che si sposta                                           |
| `strato.ts`                             | Dice al browser che una View si muove. Sul telefono non serve                             |
| `disegni.tsx`, `disegni.web.tsx`        | Logo e forbici: PNG sul telefono (`node scripts/carta-png.js`), SVG sul sito              |

## Come si muove

- **Tutto sul thread dell'interfaccia.** Il dito cambia quattro valori condivisi (spostamento e inclinazione), il giro un quinto. React ridisegna solo quando cambia il lato: un test conta i ridisegni durante il trascinamento e ne vuole zero.
- **Solo trasformazioni e opacità di `View`** ([ADR 0004](../adr/0004-animazioni-dell-apertura.md)): facce, luce e ombra sono disegni fermi che si spostano.
- **Sul sito facce e luce sono strati a sé** (`strato.ts`, `will-change`): il browser le sposta senza ridisegnarle. Senza, con il processore rallentato saltava qualche fotogramma.
- **Due facce con la stessa rotazione.** Il retro è girato di 180° e a metà giro l'opacità passa dall'una all'altra. `backfaceVisibility` da solo su Android non basta.
- **Scorrere resta possibile.** Il trascinamento parte dopo 8 punti in orizzontale; se il dito va prima in verticale vince lo scorrimento. Sul browser del telefono lo garantisce `touch-action: pan-y`. Appena il dito si posa la carta si inclina già verso di lui, e torna dritta se poi si scorre.
- **Che cosa è un tocco.** La carta si gira solo se il dito si alza a meno di 8 punti da dove si è posato: chi prova a scorrere su una pagina che non scorre non la gira per sbaglio. Il clic che il browser manda dopo un trascinamento (entro 80 ms) non conta. Invio, spazio e screen reader non hanno un punto e valgono sempre.
- **Facce in una View loro** (`collapsable={false}`): su iPhone i fratelli con prospettiva si ordinano in profondità e l'ombra coprirebbe metà carta.
- **Timbri nuovi.** Un solo orologio parte 400 ms dopo la comparsa. Ogni timbro calcola da lì il suo stato, e quando tocca la carta le dà un contraccolpo. Se `timbri` o `nuovi` cambiano a carta aperta il fronte si rimonta con un orologio da zero: chi la usa non deve fare niente.
- **Due trappole di Reanimated**, già costate un errore: uno stile si aggiorna solo per i valori letti dentro di lui, non per quelli letti da una funzione che chiama; una molla che parte già sull'arrivo si chiude subito anche se ha una velocità.
- **"Riduci movimento".** Gesti spenti, dissolvenza al posto del giro, timbri già posati.

## Accessibilità

Sopra le facce c'è un pulsante trasparente, l'unica cosa che lo screen reader trova: dice timbri e cosa manca sul fronte, lo sconto sul retro, e ha l'azione "Gira la carta". Invio e spazio la girano. Il disegno è nascosto allo screen reader; il QR no, ma si legge solo con il retro in vista. Il codice sotto la carta si legge lettera per lettera e si annuncia quando cambia (`useAnnuncioCodice()`), come il motivo quando non c'è; il tempo che resta non si annuncia.

## Come si prova

- Test in `src/__tests__/carta/`: misure, movimento (valori attesi presi dal prototipo), gesti, giro, riduci movimento; lettura, frasi e schermata; codice (scadenze, rinnovi, sfondo, rete, QR decodificato con `jsqr`).
- `npm run schermate -- --nomi carta`: vuota, a metà, 4 e 12 timbri, piena davanti e dietro, due sconti, senza rete, codice senza rete, sconto usato, caricamento, errore, riaperta con il token scaduto e il server fermo, su ogni dispositivo. Il QR di `carta-piena-retro` si decodifica dall'immagine della pagina: se non dà il codice, la prova fallisce.
- A mano: `npx expo start --web`, poi `/catalogo`, sezione "Carta fedeltà".
- Fluidità: `node scripts/fluidita-carta.js` misura mouse, trascinamento e giro su `/prova-carta`, la carta da sola, con il processore rallentato 4 volte. Vale solo con il codice di produzione (`npx expo start --web --no-dev --minify --port 8099`): in sviluppo salta fotogrammi anche la pagina ferma. In produzione `/prova-carta` rimanda alla Home, quindi per la misura si toglie a mano il rimando in `src/app/(sviluppo)/_layout.tsx`, e poi lo si rimette. Chi tocca il movimento rifà la misura; soglie e risultati sono nell'[ADR 0004](../adr/0004-animazioni-dell-apertura.md#carta-fedeltà).

## Cosa cambiare e dove

- **Limiti, molle, durata del timbro:** `design/tokens.json`, `movimento.carta`.
- **Misure, luce, QR:** `design/tokens.json`, `carta-fedelta`.
- **Logo:** `design/logo/`, poi `npm run logo` e `node scripts/carta-png.js`.
- **Quanti timbri, sconto e testo:** nel database, mai nel codice.
