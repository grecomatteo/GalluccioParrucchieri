# Il giro di tutta l'app (versione 0.5.2)

Il giro di Matteo prima della pubblicazione: si passa da ogni schermata, nell'ordine in cui la incontra chi usa l'app. Per ogni passo c'è cosa fare e cosa deve succedere. Le prove dettagliate delle parti più vecchie restano nelle guide della [0.2.0](prova-tappa-2.md), [0.3.0](prova-tappa-3.md), [0.4.0](prova-tappa-4.md) e [0.5.1](prova-tappa-5.md).

**Come usarla.** Un'ora circa: mezz'ora per il cliente, mezz'ora per il salone. Se qualcosa non ti piace o non torna, scrivi il numero della riga e due parole: basta quello. Gli appunti finiscono in `handoff/tappa-6/appunti-matteo.md`, nella cartella del progetto, con cosa ne abbiamo fatto.

**Cosa è già provato da solo.** `npm run giro` fa le righe 1-36 in un browser, con un database separato, e scrive l'esito riga per riga in `prove-locali/giro/esito.md` ([come funziona](controlli-automatici.md#il-giro-della-guida)). Controlla che le cose succedano, non che siano belle o comode: quello lo vede solo una persona. Restano da fare con il telefono in mano le righe 37-39.

## 1. Preparare il computer

Se il computer lo prepara Claude Code, salta questa parte.

```bash
cd GalluccioParrucchieri
git fetch --tags
git checkout v0.5.2          # la versione da provare
npm ci                       # installa le dipendenze nuove
npm run db:avvia             # se non è già acceso
npm run db:reset             # ricarica il database con le migrazioni e i dati di prova
npm run db:foto -- <cartella con le quattro foto dei barbieri>
npm run web                  # poi http://localhost:8081
```

`npm run db:reset` cancella gli account di prova: vanno registrati di nuovo. Le foto dei barbieri non stanno nella repo: come si chiamano i file è scritto nel [backend](backend.md#foto-dei-barbieri-storage-migrazione-0013).

**Tre account.** Registra dall'app il cliente (`cliente@example.com`), un barbiere e il proprietario; i codici arrivano nella casella di prova <http://127.0.0.1:54324>. Poi:

```bash
npm run db:staff -- luigi@example.com proprietario "Luigi G."
npm run db:staff -- barbiere@example.com barbiere "Vincenzo V."
```

Sul telefono si apre con Expo Go, come nella [prova della 0.1.0](prova-tappa-1.md).

## 2. Da cliente

### Primo avvio e registrazione

| N.  | Fai                                                                               | Deve succedere                                                                      |
| --- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1   | Apri l'app senza account                                                          | Si vede il benvenuto; "Dai prima un'occhiata" porta alla Home                       |
| 2   | Continua con l'email, "Crea un account", scrivi una data di nascita di 13 anni fa | L'app non crea l'account e dice che puoi prenotare in salone, anche con un genitore |
| 3   | Metti la data giusta e premi avanti senza accettare i termini                     | Il campo da correggere si vede subito, con scritto cosa manca                       |
| 4   | Completa e scrivi il codice arrivato per email                                    | Sei dentro. "Offerte e sorprese" è spento, se non hai messo tu la spunta            |
| 5   | Esci, sbaglia la password, poi scrivi quella giusta                               | L'avviso rosso sta subito sopra "Accedi". Con quella giusta entri                   |
| 6   | Esci e tocca "Password dimenticata?"                                              | Arriva un codice; con quello scegli la password nuova ed entri                      |

### Home e prenotazione

| N.  | Fai                                                                 | Deve succedere                                                                                   |
| --- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 7   | Scorri la Home                                                      | I quattro barbieri con le foto vere, i lavori, la vetrina, "Dove siamo" con Indicazioni e Chiama |
| 8   | Tocca Prenota, scegli un servizio, poi barbiere e ora               | Due passi e la conferma                                                                          |
| 9   | Esci, prenota da visitatore e accedi quando lo chiede               | Dopo l'accesso torni a prenotare, non alla Home                                                  |
| 10  | Nella Home e in Appuntamenti guarda la prenotazione                 | C'è in tutti e due, con giorno, ora e barbiere                                                   |
| 11  | Aprila, tocca "Sposta" e scegli un'altra ora                        | L'orario vecchio si libera, quello nuovo è confermato                                            |
| 12  | Disdici                                                             | Chiede conferma; poi l'orario torna libero                                                       |
| 13  | Nella casella di prova apri l'email di conferma e tocca il pulsante | Si apre proprio quell'appuntamento, anche se prima devi accedere                                 |

L'email parte solo con il postino acceso: se la casella resta vuota, salta la riga 13.

### Carta, lavori, vetrina, avvisi, profilo

| N.  | Fai                                               | Deve succedere                                                                                                                       |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 14  | Apri la Carta e girala                            | Davanti i timbri, dietro come funziona. Quando è piena, dietro c'è il codice per lo sconto                                           |
| 15  | Dalla Home apri "I nostri lavori" e una foto      | La foto si ingrandisce e si può prenotare con chi ha fatto il taglio                                                                 |
| 16  | Apri la vetrina                                   | Prodotti e prezzi; non si compra, si guarda                                                                                          |
| 17  | Tocca la campanella                               | "Novità dal salone": quello che scrive il salone, oppure cosa ci troverai                                                            |
| 18  | Profilo → Notifiche, accendi "Offerte e sorprese" | Sotto compare "Avvisi in base ai tuoi appuntamenti". Chi ha meno di 18 anni lo vede, ma non riesce ad accenderlo e l'app dice perché |
| 19  | Profilo → "Scarica i miei dati"                   | Si salva un file con tutti i tuoi dati                                                                                               |
| 20  | Con un account da buttare: elimina l'account      | Chiede conferma e ti riporta fuori. Con quella email non si entra più                                                                |

## 3. Da salone

Entra con il proprietario. Poi entra con il barbiere e rifai le righe 21 e 26: in Salone non deve trovare avvisi, numeri e "Chi può entrare".

Per la riga 25 serve una giornata passata: la crea il comando "Una giornata da confermare" della [prova della 0.4.0](prova-tappa-4.md#1-preparare-il-computer).

| N.  | Fai                                                                                                                              | Deve succedere                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 21  | Guarda l'agenda: giorno, settimana, elenco                                                                                       | Il titolo è il giorno; ci sono gli appuntamenti presi dal cliente                                                     |
| 22  | Tocca "+" e prenota per uno che non ha l'app, con nome e telefono                                                                | L'appuntamento compare in agenda e la persona in Clienti                                                              |
| 23  | Prenota di nuovo con un altro nome ma lo **stesso telefono**                                                                     | Un pannello dice che quel telefono c'è già e propone la persona giusta                                                |
| 24  | Prova un appuntamento fisso, ogni settimana                                                                                      | Dice le date e quali sono già occupate                                                                                |
| 25  | Apri Fine giornata e segna chi non è venuto                                                                                      | Chi è venuto riceve il timbro; si può correggere                                                                      |
| 26  | Clienti: cerca una persona e apri la scheda                                                                                      | Appuntamenti, carta e telefono                                                                                        |
| 27  | Nella scheda di chi non ha l'app tocca "Non vuole la carta"                                                                      | Il pannello dice cosa si cancella; poi al posto della carta c'è "Ridai la carta"                                      |
| 28  | Salone → Avvisi: apri un avviso pronto e scrivine uno                                                                            | L'anteprima cambia mentre scrivi, e prima di partire chiede conferma                                                  |
| 29  | Salone → servizi, barbieri, orari, chiusure, regole: cambia una cosa                                                             | Il cliente la vede cambiata. Con una chiusura, l'app dice quali appuntamenti saltano                                  |
| 30  | Salone → foto dei lavori, vetrina, numeri, calendari                                                                             | Tutto si apre e si capisce senza spiegazioni                                                                          |
| 31  | Salone → "Chi può entrare"                                                                                                       | L'elenco di chi lavora in salone e cosa può fare                                                                      |
| 32  | Salone → "Il mio account" → "Codice di accesso" e collega un telefono                                                            | Si collega con l'app Password dell'iPhone (o Google Authenticator). Esci e rientra: dopo la password chiede sei cifre |
| 33  | Collega il codice anche al barbiere, poi dal proprietario apri la sua scheda in "Chi può entrare" e tocca "Ha perso il telefono" | Il barbiere esce da tutti i dispositivi e rientra solo da "Password dimenticata"; poi può collegare il telefono nuovo |

Il codice di accesso per ora è una scelta: diventa obbligatorio per tutto lo staff quando il server è acceso.

## 4. Quando qualcosa non va

| N.  | Fai                                              | Deve succedere                                                                              |
| --- | ------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 34  | Spegni la rete e aggiorna la Home                | "Dati non aggiornati: controlla la connessione." entro 5 secondi, e i dati di prima restano |
| 35  | Riaccendi la rete e aggiorna di nuovo            | La scritta sparisce e i dati sono quelli nuovi                                              |
| 36  | Se ti capita un errore con "Segnala il problema" | Toccalo: al salone arriva cosa non ha funzionato e dove, niente su di te                    |

## 5. Sull'iPhone

Queste due erano rimaste dalla prova della 0.5.1: sono corrette, vanno solo riguardate con il telefono in mano.

| N.  | Fai                                                                          | Deve succedere                                                                                  |
| --- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 37  | Accedi con la password sbagliata, poi tocca di nuovo il campo della password | Con la tastiera aperta l'avviso "Email o password non corrette." si legge tutto, sopra "Accedi" |
| 38  | Apri la Carta, metti la modalità aereo e tira giù per aggiornare             | La rotella si ferma entro 5 secondi e compare "Dati non aggiornati: controlla la connessione."  |
| 39  | Impostazioni dell'iPhone → testo al massimo, poi rifai Home, Prenota e Carta | Tutto si legge, niente parole tagliate. L'altra volta questa prova era stata saltata            |

## 6. Cosa non c'è ancora (non è un errore)

- **Accesso con Google e Apple**: servono gli account sviluppatore del salone.
- **Notifiche sul telefono e "Aggiorna l'app"**: servono l'app installata e il server acceso; con Expo Go non si vedono.
- **Informativa e termini**: i testi sono ancora provvisori, si chiudono con il controllo privacy.
- **Foto dei tagli e dei prodotti**: sono immagini di prova.
- **Dati del salone da confermare** con Luigi: servizi, prezzi, pausa pranzo.
- **Carta nel wallet del telefono e video dei lavori**: dopo la pubblicazione.
