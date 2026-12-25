# Provare la versione 0.3.0 (tappa 3)

Come provare il gestionale passo per passo: cosa toccare e cosa deve succedere. È scritta per Matteo e per Luigi, ma va bene per chiunque. La preparazione del computer e i modi per aprire l'app sono gli stessi della [prova della 0.1.0](prova-tappa-1.md) e della [0.2.0](prova-tappa-2.md): qui ci sono le differenze e le prove nuove.

Il server di produzione non è ancora acceso (decisioni VPS-01, VPS-02 e VPS-04): l'app si prova **con il backend sul computer**. Le prove che hanno bisogno di un telefono vero sono raccolte nella [sezione 5](#5-da-provare-su-un-telefono-vero).

## 1. Preparare il computer

```bash
cd GalluccioParrucchieri
git fetch --tags
git checkout v0.3.0      # la versione da provare
npm ci                   # installa le dipendenze nuove
npm run db:avvia         # se non è già acceso
npm run db:reset         # ricarica il database con le migrazioni e i dati di prova della 0.3.0
npm run web              # poi http://localhost:8081
```

Se è la prima volta, segui la [sezione 1 della prova 0.1.0](prova-tappa-1.md#1-preparare-il-computer-una-volta-sola) scrivendo `v0.3.0` al posto di `v0.1.0`.

**Tre account.** Servono un cliente, un barbiere e il proprietario. Registrali dall'app come tre clienti (i codici arrivano nella casella di prova <http://127.0.0.1:54324>), poi dai il ruolo al proprietario con questo comando, che si usa solo sul computer:

```bash
npm run db:staff -- luigi@example.com proprietario "Luigi G."
```

Il barbiere si aggiunge dall'app (prova "Chi può entrare"). Per vedere due account insieme apri il sito in una finestra normale e in una anonima.

**I dati.** Barbieri, contatti e orario sono quelli veri del salone. Il **listino è indicativo** (Taglio 30 minuti 18 €, Sfumatura 40 minuti 22 €, Barba 20 minuti 12 €, Sfumatura + barba 60 minuti 28 €, Taglio bambino 20 minuti 12 €): quello ufficiale si scrive da Salone, Servizi e prezzi (T3-01).

## 2. Com'è fatta

Le schermate del gestionale su un telefono di 390 punti (giro di `npm run schermate`, dati finti).

| Agenda, un giorno                                 | Dettaglio                                           | Elenco                                        |
| ------------------------------------------------- | --------------------------------------------------- | --------------------------------------------- |
| ![Agenda, un giorno](immagini/tappa-3/agenda.png) | ![Dettaglio](immagini/tappa-3/agenda-dettaglio.png) | ![Elenco](immagini/tappa-3/agenda-elenco.png) |

| Nuovo appuntamento                                          | Giorno e ora                                    | Appuntamento fisso                                      |
| ----------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------- |
| ![Nuovo appuntamento](immagini/tappa-3/nuovo-compilato.png) | ![Giorno e ora](immagini/tappa-3/nuovo-ora.png) | ![Appuntamento fisso](immagini/tappa-3/nuovo-fisso.png) |

| Nuova chiusura                                         | Chi è avvisato e chi è da chiamare                                             | Salone                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------- |
| ![Nuova chiusura](immagini/tappa-3/chiusura-nuova.png) | ![Chi è avvisato e chi è da chiamare](immagini/tappa-3/chiusura-riepilogo.png) | ![Salone](immagini/tappa-3/salone.png) |

| Servizi e prezzi                                  | Un barbiere                                   | Orari                                |
| ------------------------------------------------- | --------------------------------------------- | ------------------------------------ |
| ![Servizi e prezzi](immagini/tappa-3/servizi.png) | ![Un barbiere](immagini/tappa-3/barbiere.png) | ![Orari](immagini/tappa-3/orari.png) |

Su un iPad girato: l'agenda del giorno con tutti i barbieri e la settimana di uno.

| Giorno                                              | Settimana                                                        |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| ![Agenda su iPad](immagini/tappa-3/ipad-agenda.png) | ![Settimana su iPad](immagini/tappa-3/ipad-agenda-settimana.png) |

## 3. Le prove del gestionale

Per ogni prova: cosa fare e cosa deve succedere. Se succede altro, segnalalo (vedi [sezione 7](#7-come-segnalare-un-problema)).

### Entrare e vedere il menu giusto

| Fai                                                                            | Deve succedere                                                                          |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Entra con l'account del proprietario                                           | Si apre l'agenda di oggi; menu Agenda, Clienti, Avvisi, Salone                          |
| Entra con l'account del cliente e scrivi a mano <http://localhost:8081/agenda> | Torni alla Home: il gestionale non si vede                                              |
| Allarga la finestra oltre i 900 punti                                          | Il menu passa a sinistra, con il calendario del mese; toccando un giorno l'agenda va lì |
| Apri Clienti e Avvisi                                                          | "Arriva con la prossima versione": sono delle tappe 4 e 5                               |

### Agenda

| Fai                                                                   | Deve succedere                                                                                                                                   |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Guarda "Giorno"                                                       | Una colonna per barbiere (sul telefono una alla volta, con le pillole in alto), pause tratteggiate, linea dell'ora, "libero alle …" sotto i nomi |
| Sul telefono, scorri di lato la griglia                               | Passa al giorno prima o dopo, subito                                                                                                             |
| Da tablet o computer, tocca "Settimana"                               | La settimana di un barbiere; toccando il nome di un giorno si apre quel giorno                                                                   |
| Tocca "Elenco", poi "Annullati"                                       | Gli appuntamenti in ordine di ora; gli annullati dicono perché ("Disdetto dal cliente", "Annullato per una chiusura"…)                           |
| Lascia aperta l'agenda e, dall'altra finestra, prenota con il cliente | L'appuntamento compare da solo in pochi secondi, senza ricaricare                                                                                |
| Lascia aperta l'agenda oltre un minuto                                | La linea dell'ora avanza da sola                                                                                                                 |
| Spegni la rete                                                        | L'agenda resta con "Dati non aggiornati"; i pulsanti che scrivono si spengono e niente parte più tardi da solo                                   |

### Nuovo appuntamento e Sposta

| Fai                                                                                              | Deve succedere                                                                                                     |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Tocca uno spazio vuoto della griglia                                                             | "Nuovo appuntamento" con barbiere, giorno e ora già scelti                                                         |
| Tocca il "+" e in "Chi viene?" scrivi due lettere del cliente                                    | Lo trova; del telefono si vedono solo le ultime tre cifre                                                          |
| Scrivi un nome che non c'è e tocca "Usa «…» come nome nuovo"                                     | Chiede nome, cognome e telefono facoltativi; sotto, "Senza l'app non riceve avvisi"                                |
| Fallo di nuovo con un altro nome e lo stesso telefono                                            | "Questo telefono c'è già": "Sì, è …" oppure "No, è un'altra persona"                                               |
| Guarda gli orari: qualcuno ha il bordo tratteggiato                                              | Lascerebbe un buco troppo corto per un altro cliente; lo staff può prenotarlo lo stesso, il cliente non lo vede    |
| In "Un'altra ora" scrivi `19.35`, `1935` o `19,35`                                               | Capisce sempre 19:35; `19:33` no: si va di 5 minuti in 5                                                           |
| Scegli un'ora fuori dall'orario del barbiere e salva                                             | "È fuori dall'orario di … Lo segno lo stesso?"                                                                     |
| Dai alla stessa persona senza app un secondo appuntamento alla stessa ora, con un altro barbiere | "… ha già un appuntamento a quell'ora". Per due persone (padre e figlio) si fanno due nomi                         |
| Apri un appuntamento e tocca Sposta                                                              | Il pannello si chiude, poi si apre "Dove lo sposti?" con i valori di adesso; salvato, l'agenda va sul giorno nuovo |
| Apri Sposta e intanto disdici lo stesso appuntamento dal cliente                                 | "Qualcuno ha appena cambiato questo appuntamento" oppure "Non si sposta più": mai una modifica sopra l'altra       |

### Dettaglio di un appuntamento

| Fai                                                            | Deve succedere                                                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Tocca un appuntamento                                          | Cliente, quando, servizio, barbiere, telefono, Chiama, WhatsApp, Sposta, Annulla e lo storico di chi l'ha cambiato |
| Annulla quello di un cliente dell'app                          | Dice che lo avvisiamo con notifica ed email; confermato, sparisce dalla griglia e va tra gli annullati             |
| Annulla quello di chi non ha l'app                             | Dice di avvisarlo a voce                                                                                           |
| Apri un appuntamento che comincia entro un'ora (o già passato) | "Segna come non venuto"; poi "Era venuto" lo riporta com'era                                                       |
| Con l'account del barbiere apri un appuntamento di due mesi fa | Il telefono del cliente non c'è: al barbiere resta solo per gli appuntamenti futuri e dell'ultimo mese             |

### Appuntamenti fissi

| Fai                                                      | Deve succedere                                                                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Nel nuovo appuntamento, "Si ripete" → "Ogni 2 settimane" | "Fino al" proposto a 6 mesi (al massimo 12) e "Le prossime date" con l'esito di ognuna: libero, chiuso, occupato |
| Salva                                                    | Il pulsante dice quanti ne crea; il cliente riceve **un** messaggio, non uno per data                            |
| Apri una data e tocca Sposta                             | "Solo questo" oppure "Questo e i successivi"                                                                     |
| Tocca "Ferma l'appuntamento fisso"                       | Dice quanti ne annulla; quelli passati restano                                                                   |

### Chiusure e assenze

| Fai                                                                                             | Deve succedere                                                                                                 |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Salone → Orari, chiusure e assenze → Aggiungi, scegli un barbiere e due giorni con appuntamenti | "… da annullare", "Vedi chi sono" e "Cosa leggono": il testo che arriva ai clienti, senza il motivo            |
| Chiudi                                                                                          | Il riepilogo dice chi è avvisato e chi è da chiamare, con il telefono; quei giorni in agenda sono tratteggiati |
| Con il cliente apri l'appuntamento annullato e riprenota                                        | Nel riepilogo diventa "Ha riprenotato"                                                                         |
| Attiva "Solo alcune ore"                                                                        | "Dalle" vale per il primo giorno, "Alle" per l'ultimo                                                          |
| Guarda "Festività" e chiudine una                                                               | Una chiusura con il nome della festa; se avevi prenotazioni, i clienti sono avvisati                           |
| Riapri una chiusura futura                                                                      | Gli orari tornano prenotabili; gli annullati restano annullati                                                 |

### Il resto di Salone

| Fai                                                           | Deve succedere                                                                                      |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Servizi e prezzi: cambia un prezzo e riordina l'elenco        | Il cliente vede subito prezzo e ordine nuovi; gli appuntamenti già presi tengono il prezzo di prima |
| In un servizio dai a un barbiere 45 minuti invece di 30       | Il cliente vede la durata del barbiere scelto                                                       |
| Barbieri: aggiungi una foto                                   | Si ritaglia quadrata e compare nella Home del cliente; "Togli la foto" riporta le iniziali          |
| Disattiva un barbiere con appuntamenti futuri                 | Non si può: propone "Chiudi i suoi giorni", già compilato                                           |
| Orari: togli un pomeriggio in cui c'è un appuntamento         | Dice quanti restano fuori orario; salvando, compaiono in cima con "Tieni"                           |
| Orari: aggiungi il periodo "Natale" con orari diversi         | Vale solo in quei giorni; "Ripeti l'anno prossimo" ne fa una copia                                  |
| Regole delle prenotazioni e Contatti: cambia un valore        | Il cliente lo vede alla prossima lettura; i valori assurdi sono rifiutati sotto il campo            |
| Chi può entrare: aggiungi il barbiere con la sua email esatta | Alla prossima apertura vede l'agenda; non vede Servizi, Barbieri, Regole né Avvisi                  |
| Togli l'accesso al barbiere mentre ha l'app aperta            | Torna al menu del cliente; prova a togliere l'ultimo proprietario: non si può                       |
| Avvisi su Telegram                                            | Sul computer dice che gli avvisi non sono ancora attivi: si collega quando c'è la VPS               |

### Schermi e testo grande

| Fai                                                                                                                                   | Deve succedere                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Prova agenda, nuovo appuntamento e chiusure su un telefono piccolo, girato in orizzontale, su un tablet in verticale e in orizzontale | Niente esce dallo schermo e tutto si tocca; su schermo largo i pannelli diventano finestre al centro |
| Ingrandisci il testo al massimo (o lo zoom del browser al 200%)                                                                       | Le scritte vanno a capo, i pulsanti restano toccabili; nel menu in basso restano le icone            |
| Sul computer, con la tastiera: Tab fino a un appuntamento, Invio, poi Esc                                                             | Il dettaglio si apre e si chiude, e il riquadro del fuoco torna su quell'appuntamento                |
| Con lo screen reader acceso apri l'agenda sul telefono                                                                                | Si apre sull'elenco, che si legge riga per riga                                                      |

## 4. Le prove del cliente da rifare

Il gestionale cambia quello che vede il cliente. Rifai almeno: prenotare con "Chiunque" e con un barbiere preciso, spostare, disdire (dalla [prova della 0.2.0](prova-tappa-2.md#3-le-prove)), poi:

| Fai                                                | Deve succedere                                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Prenota un servizio appena aggiunto dal gestionale | Compare in fondo all'elenco, con la durata giusta                                             |
| Apri un giorno chiuso dal gestionale               | Nessun orario                                                                                 |
| Apri Profilo → Scarica i miei dati                 | Nel file ci sono anche gli appuntamenti fissi; per lo staff, le modifiche fatte e gli accessi |
| Apri l'Informativa                                 | Dice chi nel salone vede i dati e cosa passa dalle notifiche                                  |

## 5. Da provare su un telefono vero

Queste cose il computer non le può provare. Pannello, tastiera, caratteri, agenda e fotocamera si provano con Expo Go, come nella [prova della 0.1.0](prova-tappa-1.md); per la rotazione e l'iPad serve l'app installata, per le notifiche e Telegram anche il server.

| Cosa                                                              | Dove                                                   | Cosa guardare                                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Il pannello del dettaglio che si chiude prima di Sposta           | iPhone e Android                                       | Il pannello scende, poi si apre la pagina; mai uno schermo bloccato o due pannelli insieme                                   |
| Titoli di Home, accesso, agenda e Salone                          | iPhone e Android, testo normale e al massimo           | Le lettere sono intere, anche in alto sulla prima riga e negli accenti (È)                                                   |
| Pause e zone chiuse dell'agenda                                   | iPhone e Android                                       | Righe oblique sottili, non un blocco nero                                                                                    |
| Cambiare giorno in "Giorno e ora"                                 | iPhone e Android, rete lenta                           | Il pannello e il calendario restano fermi, con le sagome grigie al posto degli orari; anche passando a un giorno senza orari |
| La tastiera di "Un'altra ora" e degli altri pannelli con un campo | Android in italiano, iPhone, anche con il testo grande | Il campo e "Usa quest'ora" restano visibili sopra la tastiera; la virgola vale come i due punti                              |
| Cambiare giorno, vista e filtro in agenda                         | iPhone e Android                                       | Si riparte dall'alto, con titolo e giorni in vista; chiudendo un appuntamento si resta dove si era                           |
| Trascinare la fila dei giorni                                     | iPhone e Android                                       | Scorre come le date di Prenota, anche oltre la settimana; il giorno cambia solo toccandolo                                   |
| Scrivere in un campo (email, nome, minuti)                        | iPhone                                                 | Testo, cursore e icona sulla stessa linea, al centro                                                                         |
| I caratteri veri                                                  | iPhone e Android                                       | Titoli e testi con i font del marchio, niente parole tagliate                                                                |
| L'agenda piena su un Android economico                            | un telefono da 100 – 150 €                             | Scorrere la griglia e passare da un giorno all'altro senza scatti                                                            |
| La fotocamera per la foto di un barbiere                          | iPhone, Android 10 e successivi                        | Chiede il permesso solo al tocco, poi il ritaglio; su Android 9 e precedenti c'è solo la galleria                            |
| iPad e telefono girato                                            | iPad, telefono                                         | L'app gira con il dispositivo e resta usabile                                                                                |
| Gli avvisi al barbiere                                            | telefono del barbiere                                  | "Nuova prenotazione" quando un cliente prenota; il tocco apre l'agenda su quell'appuntamento                                 |
| La disdetta nel calendario                                        | Google Calendar, Calendario di iPhone                  | Dopo un annullamento per chiusura l'allegato dell'email toglie l'evento                                                      |
| Il collegamento a Telegram                                        | telefono di Luigi, con la VPS accesa                   | "Collega Telegram", Avvia, e la pagina dice "Collegato" con le ultime cifre della chat                                       |

## 6. Cosa non c'è ancora (non è un errore)

- **Listino ufficiale**: quello sul computer è indicativo (T3-01).
- **Scheda cliente, fine giornata e carta fedeltà**: tappa 4.
- **Avvisi ai clienti, lavori, vetrina, numeri del salone**: tappa 5.
- **Google e Apple** per entrare: quando ci sono gli account sviluppatore del salone.
- **Informativa definitiva** per i clienti, per chi non ha l'app e per lo staff: la scrive chi assiste il salone prima della pubblicazione (ST-09).

## 7. Come segnalare un problema

Scrivi nel progetto: cosa hai fatto, cosa ti aspettavi, cosa è successo, su cosa (sito, Android, iPhone, quale browser) e, se puoi, uno screenshot. Non serve sapere perché è successo.
