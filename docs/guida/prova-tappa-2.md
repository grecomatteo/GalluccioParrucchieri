# Provare la versione 0.2.0 (tappa 2)

Come provare la prenotazione passo per passo: cosa toccare e cosa deve succedere. È scritta per Matteo, ma va bene per chiunque. La preparazione del computer e i modi per aprire l'app (sito, Expo Go) sono gli stessi della [prova della 0.1.0](prova-tappa-1.md): qui ci sono solo le differenze e le prove nuove.

Il server di produzione non è ancora acceso (VPS, dominio ed email del salone, decisioni VPS-01, VPS-02 e VPS-04). Per questo anche oggi l'app si prova **con il backend sul computer**.

## 1. Preparare il computer

Se hai già provato la 0.1.0, basta aggiornare:

```bash
cd GalluccioParrucchieri
git fetch --tags
git checkout v0.2.0      # la versione da provare
npm ci                   # installa le dipendenze nuove
npm run db:avvia         # se non è già acceso
npm run db:reset         # ricarica il database da zero con le migrazioni e i dati di prova della 0.2.0
```

Se è la prima volta, segui la [sezione 1 della prova 0.1.0](prova-tappa-1.md#1-preparare-il-computer-una-volta-sola) scrivendo `v0.2.0` al posto di `v0.1.0`, compreso il file `.env.local` con la chiave di `npm run db:stato`.

**I dati del database sul computer.** Da questa versione barbieri, indirizzo, telefono, WhatsApp, Instagram e orario sono **quelli veri del salone**: Luigi G., Vincenzo V., Vincenzo I. ed Emanuele I.; Via Vanvitelli 2 a Mercato San Severino; martedì-sabato 8:30-20:30. Niente specialità sotto i nomi (decisione T1-20) e niente foto: compaiono le iniziali finché il salone non carica le foto vere dal gestionale. I **servizi** sono ancora di prova, con "(prova)" nel nome (Taglio 30 minuti 18 €, Barba 15 minuti 10 €, Taglio e barba 45 minuti 25 €): listino, durate e prezzi veri li deve dare il salone (ST-01).

Le **regole del salone** valgono come in produzione: si prenota fino a 60 giorni avanti e almeno 30 minuti prima; si sposta o si disdice dall'app fino a 3 ore prima; al massimo 10 tra prenotazioni, spostamenti e disdette in 24 ore. Il proprietario le cambia dal gestionale (tappa 3).

## 2. Dove aprirla

Come per la 0.1.0: **sito sul computer** (`npm run web`, poi <http://localhost:8081>, con la vista da telefono del browser) oppure **Expo Go** sul telefono con il computer acceso. Due cose nuove della 0.2.0 non funzionano in Expo Go perché hanno codice nativo:

- **le notifiche sul telefono** (servono una build di sviluppo e il postino, vedi [sezione 4](#4-notifiche-ed-email));
- **"Aggiungi al calendario"** sul telefono (in Expo Go dice che non riesce ad aprire il calendario). Sul sito invece funziona: scarica un file `.ics` che si apre con il calendario del computer.

## Com'è fatta

Le schermate nuove su un telefono di 390 punti, con i nomi veri dei barbieri (giro di `npm run schermate`, che le rifà tutte a sei grandezze; nelle immagini i servizi sono quelli delle anteprime di design).

| Home con il prossimo appuntamento                      | Passo 1: il servizio                     | Passo 2: barbiere e orario                      |
| ------------------------------------------------------ | ---------------------------------------- | ----------------------------------------------- |
| ![Home del cliente](immagini/tappa-2/home-cliente.png) | ![Passo 1](immagini/tappa-2/prenota.png) | ![Passo 2](immagini/tappa-2/prenota-orario.png) |

| Passo 3: confermato                                | I tuoi appuntamenti                                | Dettaglio                                       |
| -------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- |
| ![Conferma](immagini/tappa-2/prenota-conferma.png) | ![Appuntamenti](immagini/tappa-2/appuntamenti.png) | ![Dettaglio](immagini/tappa-2/appuntamento.png) |

| Spostare                                              | Spostato                                                | Notifiche nel profilo                                |
| ----------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| ![Spostare](immagini/tappa-2/appuntamento-sposta.png) | ![Spostato](immagini/tappa-2/appuntamento-spostato.png) | ![Notifiche](immagini/tappa-2/profilo-notifiche.png) |

## 3. Le prove

Per ogni prova: cosa fare e cosa deve succedere. Se succede altro, segnalalo (vedi [sezione 6](#6-come-segnalare-un-problema)). Prima registrati o entra con un account di prova, come nella 0.1.0: le email con i codici arrivano nella casella di prova <http://127.0.0.1:54324>.

### Prenotare in tre passi

| Fai                                                              | Deve succedere                                                                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tocca Prenota                                                    | "Cosa facciamo?": i servizi con durata e prezzo, sagome grigie per un attimo mentre si caricano                                                             |
| Scegli un servizio e tocca "Continua · 18 €" due volte di fila   | Si apre un solo passo 2, con "Chiunque" già scelto                                                                                                          |
| Con "Chiunque": guarda "I primi posti liberi" e tocca "Prendilo" | In basso la barra con giorno, ora, servizio e barbiere; niente è ancora prenotato                                                                           |
| Tocca "Scegli tu giorno e ora", poi un giorno e un orario        | Gli orari del giorno divisi in mattina e pomeriggio; la barra in basso si aggiorna                                                                          |
| Scegli un barbiere preciso (per esempio Luigi G.)                | "Primo posto libero" di Luigi, la striscia dei giorni con i posti liberi, solo martedì-sabato dalle 8:30                                                    |
| Scorri la striscia dei giorni fino in fondo                      | Arrivano i giorni successivi, fino a 60 giorni da oggi                                                                                                      |
| Scegli un orario fra meno di 3 ore (se c'è)                      | Sopra la barra: "Mancano meno di 3 ore: una volta confermato, non potrai spostarlo o disdirlo dall'app."                                                    |
| Tocca Conferma due volte di fila                                 | Un solo appuntamento; si apre la conferma sul fondo oro: "Ci vediamo giovedì.", servizio, barbiere, giorno e ora, "Da pagare in salone", il limite di 3 ore |
| Tocca "Aggiungi al calendario" (sul sito)                        | Scarica `galluccio-AAAA-MM-GG.ics`; aperto, il calendario mostra l'appuntamento con l'indirizzo del salone                                                  |
| Tocca "Indicazioni per il salone"                                | Si apre la mappa su Via Vanvitelli 2                                                                                                                        |
| Tocca Fine, poi indietro                                         | Torni alla Home con la card del prossimo appuntamento; indietro non riporta mai a un orario ormai preso                                                     |
| Torna su Prenota e scegli lo stesso servizio                     | Sotto il servizio "Ne hai già uno: Gio 10 · 17:30"; toccandolo, un pannello spiega che ne hai già uno con "Vedi l'appuntamento"                             |

### Orari presi e casi strani della prenotazione

Per queste prove servono due account (per esempio il sito in una finestra normale e in una anonima).

| Fai                                                                                                   | Deve succedere                                                                                                        |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Con tutti e due scegli lo stesso barbiere, giorno e ora; conferma con uno, poi con l'altro            | Il secondo vede "Questo orario è appena stato preso", gli orari si ricaricano e resta al passo 2                      |
| Stessa prova con "Chiunque" invece di un barbiere                                                     | Il secondo viene prenotato con un altro barbiere libero a quell'ora, senza errori                                     |
| Con un account prenota un servizio, poi prova a prenotarne un altro alla stessa ora                   | Quell'ora non compare fra gli orari; se compariva prima, il rifiuto offre "Vedi l'appuntamento"                       |
| Lascia aperto il passo 2 per più di un minuto mentre l'altro account prende l'orario scelto           | L'orario sparisce e la barra in basso dice che non è più libero                                                       |
| Spegni la rete (o `npm run db:ferma`) al passo 2                                                      | "Orari non aggiornati: controlla la connessione", gli orari già letti restano; Conferma dà "Riprova"                  |
| Scrivi a mano un indirizzo sbagliato, per esempio <http://localhost:8081/prenota/orario?servizio=abc> | Torni al passo 1, mai una pagina di errore                                                                            |
| Fai più di 10 tra prenotazioni, spostamenti e disdette in un giorno                                   | All'undicesima prenotazione o spostamento: "Troppe modifiche oggi" con Chiama e WhatsApp; la disdetta funziona sempre |

### I tuoi appuntamenti, spostare e disdire

L'elenco si apre da Profilo → I tuoi appuntamenti o dalla card della Home.

| Fai                                                                            | Deve succedere                                                                                                                   |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Apri I tuoi appuntamenti                                                       | Prossimi (dal più vicino) e passati (dal più recente); sagome grigie durante il caricamento                                      |
| Apri un appuntamento prossimo                                                  | Giorno, ora, servizio, barbiere, prezzo, "Puoi spostarlo o disdirlo da qui fino alle …", Sposta, Disdici, Aggiungi al calendario |
| Sposta → scegli un altro orario → Sposta                                       | Conferma dello spostamento; nell'elenco c'è solo il nuovo, il vecchio orario torna libero per gli altri                          |
| Sposta con lo stesso barbiere                                                  | L'orario di adesso non compare fra quelli da scegliere (né fra i primi posti liberi): non sarebbe uno spostamento                |
| Disdici → conferma                                                             | L'appuntamento passa fra i passati come annullato; l'orario torna libero                                                         |
| Prenota un appuntamento fra meno di 3 ore, poi aprilo                          | Niente Sposta e Disdici: "Manca poco: da qui non si può più spostare né disdire. Per cambiarlo chiama o scrivi al salone."       |
| Apri un appuntamento passato                                                   | "Riprenota" porta al passo 2 con lo stesso servizio e barbiere                                                                   |
| Apri <http://localhost:8081/appuntamenti/00000000-0000-4000-8000-000000000000> | "Appuntamento non trovato." con il ritorno all'elenco: non si vedono mai gli appuntamenti di altri                               |

### Home e profilo

| Fai                                                       | Deve succedere                                                                                                                                                                                                                           |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apri la Home con un appuntamento prenotato                | "Ciao" con il tuo nome e la card del prossimo appuntamento (giorno, ora, servizio, barbiere, prezzo) con "Aggiungi al calendario" e Sposta                                                                                               |
| Senza appuntamenti                                        | Niente card: saluto, contatti, barbieri e "Dove siamo" come prima                                                                                                                                                                        |
| Spegni la rete e torna sulla Home **senza ricaricare**    | Il nome resta nel saluto, la card resta e sopra compare "Dati non aggiornati: controlla la connessione." (subito sul sito, entro circa 3 secondi sul telefono); mai una pagina bianca                                                    |
| Spegni la rete e **ricarica** la pagina (solo sito)       | "Ciao" senza nome e "Non riusciamo a caricare, riprova." con Riprova nelle sezioni; mai una pagina bianca. Sul sito non si tiene una copia dei dati per scelta ([architettura](architettura.md#livello-dati)); sul telefono la copia c'è |
| Apri Profilo → Notifiche                                  | Promemoria (il giorno prima alle 18:00 e un'ora prima), avvisi sul tuo appuntamento (sempre, anche per email), offerte e sorprese; gli interruttori restano dopo aver ricaricato                                                         |
| Profilo → Scarica i miei dati                             | Il file `.json` ora contiene anche appuntamenti, telefoni registrati (senza il token) e preferenze delle notifiche                                                                                                                       |
| Profilo → Elimina l'account con un appuntamento prenotato | L'account sparisce; l'appuntamento viene annullato e l'orario torna libero                                                                                                                                                               |
| Apri Informativa e Termini                                | L'informativa spiega appuntamenti, notifiche, messaggi di servizio, per quanto tempo e dove si tengono i dati; i termini le quattro regole degli appuntamenti                                                                            |

### Testo grande e schermi diversi

| Fai                                                                          | Deve succedere                                                                    |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Prova i tre passi con il modello "iPhone SE" del browser e con uno largo     | Tutto leggibile; sul telefono la barra di riepilogo resta in basso sopra il piede |
| Ingrandisci il testo del telefono al massimo (o lo zoom del browser al 200%) | Gli orari vanno a capo senza uscire dallo schermo, i pulsanti restano toccabili   |
| Ruota il telefono in orizzontale                                             | I passi restano usabili, la barra in basso non copre gli orari                    |

## 4. Notifiche ed email

Le notifiche (conferma, spostamento, disdetta, promemoria il giorno prima e un'ora prima, avviso se il salone cambia l'appuntamento) partono dal database e le spedisce il **postino**, un piccolo servizio che sulla VPS girerà accanto a Supabase ([notifiche](notifiche.md)). Sul computer:

- **Si vedono senza telefono.** Ogni azione delle prove sopra mette il messaggio nella coda del database. Chi vuole controllare: `docker exec -it supabase_db_galluccioparrucchieri psql -U postgres -c "select tipo, canale, stato, invia_dopo from private.coda_notifiche order by id desc limit 10"`.
- **"Ti avvisiamo noi".** Sul telefono, dopo il primo accesso, l'app spiega cosa arriverà e solo dopo "Attiva le notifiche" apre la richiesta del sistema; "Non ora" va avanti senza chiedere nulla. In Expo Go il telefono non viene registrato.
- **Sul telefono vero** servono una build di sviluppo (`eas build --profile development`) con il progetto Expo e Firebase del salone, e il postino acceso con il token di Expo: la procedura è in [notifiche](notifiche.md), sezione "Come si prova". Si fa quando ci sono l'account Expo e il server (vedi in fondo).
- **Email al posto del telefono.** Chi non ha un telefono che riceve le notifiche riceve conferme, spostamenti e disdette per email; i cambi fatti dal salone arrivano sempre anche per email; i promemoria solo come notifica. Sul computer le email del postino sono spente finché non c'è l'account Sweego del salone (VPS-02): i messaggi restano in coda e il postino, se acceso, li chiude con "email non configurata".

## 5. Cosa non c'è ancora (non è un errore)

- **Servizi, durate e prezzi veri**: sul computer ci sono quelli "(prova)"; il listino vero lo dà il salone (ST-01) e si inserisce dal gestionale.
- **Gestionale per il salone** (agenda, appuntamenti al banco, chiusure, orari, listino, statistiche): tappa 3.
- **Carta fedeltà**: segnaposto, arriva con la 0.4.0.
- **Google e Apple**: compaiono quando il salone avrà gli account sviluppatore.
- **Notifiche e calendario sul telefono vero**: servono la build di sviluppo e il server (sopra).
- **Pausa pranzo dei barbieri**: l'orario di prova è continuo 8:30-20:30; le pause si impostano dal gestionale.

## 6. Come segnalare un problema

Scrivi nel progetto: cosa hai fatto, cosa ti aspettavi, cosa è successo, su cosa (sito, Android, iPhone, quale browser) e, se puoi, uno screenshot. Non serve sapere perché è successo.

Per una prova completa con report, fatta in gran parte in automatico da una chat sul computer, segui [come si provano le versioni](../prove/README.md) e dai alla chat il [copione](../prove/sessione-di-prova.md). La chat lavora in una cartella a parte, `Documenti\GalluccioParrucchieri-TEST`, e si avvia con il [prompt iniziale](../prove/prompt-iniziale.md): non serve aver scaricato niente prima.

## Cosa serve per provarla sul telefono con il server vero

Gli stessi punti della [0.1.0](prova-tappa-1.md#cosa-serve-per-provarla-sul-telefono-con-il-server-vero) (server in UE, dominio, email del salone con Sweego, account Expo), più, per le notifiche, il progetto Firebase del salone per Android e l'Apple Developer Program per iPhone (ST-07).
