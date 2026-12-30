# Provare la versione 0.5.1 (tappa 5)

Come provare avvisi ai clienti, foto dei lavori, vetrina, numeri del salone e calendari collegati: cosa toccare e cosa deve succedere. È scritta per Matteo e per Luigi, ma va bene per chiunque. La preparazione del computer è quella della [prova della 0.1.0](prova-tappa-1.md) e della [0.4.0](prova-tappa-4.md): qui ci sono le differenze e le prove nuove.

Il server di produzione non è ancora acceso: l'app si prova **con il backend sul computer**. Quello che il computer non può provare è nella [sezione 5](#5-da-provare-su-un-telefono-vero).

## 1. Preparare il computer

```bash
cd GalluccioParrucchieri
git fetch --tags
git checkout v0.5.1      # la versione da provare
npm ci                   # installa le dipendenze nuove
npm run db:avvia         # se non è già acceso
npm run db:reset         # ricarica il database con le migrazioni e i dati di prova
npm run web              # poi http://localhost:8081
```

`npm run db:reset` cancella gli account di prova: vanno registrati di nuovo.

**Tre account.** Registra dall'app un cliente (`cliente@example.com`), un barbiere e il proprietario; i codici arrivano nella casella di prova <http://127.0.0.1:54324>. Poi:

```bash
npm run db:staff -- luigi@example.com proprietario "Luigi G."
npm run db:staff -- barbiere@example.com barbiere "Vincenzo V."
```

Per vedere il cliente e il salone insieme, apri il sito in una finestra normale e in una anonima.

**Far partire gli avvisi.** In produzione ci pensa il postino, ogni cinque minuti. Sul computer il postino è spento, quindi lo si fa a mano con questo comando, che qui sotto si chiama "il comando degli avvisi". Porta subito in partenza gli avvisi programmati e tratta quelli pronti come accesi da ieri:

```bash
docker exec supabase_db_galluccioparrucchieri psql -U postgres -c "update public.avvisi set invia_il = now() where stato = 'programmato'" -c "update public.avvisi_automatici set attivo_da = now() - interval '1 day' where attivo" -c "select private.accoda_avvisi()"
```

È una riga sola, e va bene anche in PowerShell. Funziona solo dalle 9 alle 21, ora del salone: di notte gli avvisi non partono, ed è giusto così.

## 2. Com'è fatta

Le schermate nuove su un telefono di 390 punti (giro di `npm run schermate`, dati finti: al posto delle foto ci sono sagome).

| Home                               | I nostri lavori                                 | In salone                                  |
| ---------------------------------- | ----------------------------------------------- | ------------------------------------------ |
| ![Home](immagini/tappa-5/home.png) | ![I nostri lavori](immagini/tappa-5/lavori.png) | ![In salone](immagini/tappa-5/vetrina.png) |

| Avvisi ricevuti                                        | Un avviso con lo sconto                                        | Cosa ricevi                                      |
| ------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------ |
| ![Avvisi ricevuti](immagini/tappa-5/i-tuoi-avvisi.png) | ![Un avviso con lo sconto](immagini/tappa-5/avviso-sconto.png) | ![Cosa ricevi](immagini/tappa-5/cosa-ricevi.png) |

| Avvisi, nel gestionale                                 | Un avviso nuovo                                       | Numeri                                 |
| ------------------------------------------------------ | ----------------------------------------------------- | -------------------------------------- |
| ![Avvisi, nel gestionale](immagini/tappa-5/avvisi.png) | ![Un avviso nuovo](immagini/tappa-5/avviso-nuovo.png) | ![Numeri](immagini/tappa-5/numeri.png) |

| Foto dei lavori, nel gestionale                               | Vetrina, nel gestionale                                             | Calendari                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------- |
| ![Foto dei lavori, nel gestionale](immagini/tappa-5/foto.png) | ![Vetrina, nel gestionale](immagini/tappa-5/vetrina-gestionale.png) | ![Calendari](immagini/tappa-5/calendari.png) |

## 3. Le prove

### Scegliere cosa ricevere

| Fai                                               | Deve succedere                                                              |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| Registra un cliente nuovo                         | La spunta "offerte e sorprese" parte vuota: senza, ci si registra lo stesso |
| Profilo → Notifiche, accendi "Offerte e sorprese" | Sotto compare "Avvisi in base ai tuoi appuntamenti", spento e facoltativo   |
| Accendi anche il secondo, poi spegni il primo     | Si spengono tutti e due, e l'app lo dice                                    |
| Spegni la rete e tocca un interruttore            | Non cambia niente e l'app dice perché                                       |
| Profilo → Scarica i miei dati                     | Nel file c'è la storia delle scelte, con data e ora                         |

### Avvisi che partono da soli

Il cliente ha acceso "Offerte e sorprese" e nel profilo ha come data di nascita il giorno di oggi (di vent'anni fa, per esempio).

| Fai                                                             | Deve succedere                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Con il proprietario apri Avvisi                                 | Cinque avvisi pronti (compleanno, onomastico, Natale, Pasqua, "Non ti vediamo da un po'"), tutti spenti  |
| Accendi Compleanno                                              | "Accendere l'avviso?" mostra come lo vede il cliente e da quando parte; finché non confermi resta spento |
| Lancia il comando degli avvisi, poi con il cliente apri la Home | La campanella ha un punto                                                                                |
| Tocca la campanella, poi l'avviso                               | "Tanti auguri" con il nome, lo sconto e la data entro cui vale. Tornando in Home il punto non c'è più    |
| Lancia di nuovo il comando                                      | Non arriva un secondo augurio, nemmeno cambiando la data di nascita                                      |
| Con il barbiere apri il gestionale                              | La voce Avvisi non c'è                                                                                   |

### Un avviso scritto a mano

| Fai                                                            | Deve succedere                                                                                                                      |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Avvisi, il più accanto al titolo, scrivi titolo e testo        | L'anteprima cambia mentre scrivi; "Metti il nome" diventa il nome del cliente                                                       |
| Cambia "Chi lo riceve"                                         | Il conto dice quanti lo ricevono e perché gli altri no                                                                              |
| Scegli "Adesso" e invia                                        | Chiede conferma, poi resta cinque minuti in cima all'elenco con "Annulla l'invio"                                                   |
| Tocca due volte in fretta "Sì, invia"                          | Parte un avviso solo                                                                                                                |
| Annulla l'invio                                                | Va tra i conclusi come annullato e non arriva a nessuno                                                                             |
| Scrivine altri due e lancia ogni volta il comando degli avvisi | Con gli auguri il cliente è già a uno: arriva solo il primo dei due. Il secondo risulta "saltato" per lui (due avvisi in 30 giorni) |
| Prova a inviare "Adesso" dopo le 20:30                         | Non parte: propone la mattina dopo                                                                                                  |

Le email degli avvisi sono spente finché il sito non è online: il gestionale lo dice.

### Foto dei lavori e vetrina

| Fai                                                            | Deve succedere                                                                                 |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Salone → Foto dei lavori, aggiungi una foto                    | Prima di caricarla chiede se si riconosce qualcuno; senza risposta non si pubblica             |
| Rispondi che si riconosce                                      | Chiede il permesso della persona, e per chi ha meno di 18 anni quello dei genitori             |
| Scegli tipo di taglio e barbiere, poi pubblica                 | La foto è in Home e in "I nostri lavori", anche senza aver fatto l'accesso                     |
| Con il cliente apri la foto e tocca "Prenota con …"            | La prenotazione parte con quel barbiere già scelto                                             |
| Nascondi la foto, poi toglila                                  | Nascosta la vede solo il salone; tolta sparisce per tutti                                      |
| Salone → Vetrina, aggiungi un prodotto con prezzo e millilitri | Compare in Home e in "In salone", con il prezzo al litro. Non c'è nessun pulsante per comprare |
| Cambia l'ordine dei prodotti                                   | I clienti li vedono nello stesso ordine                                                        |

### Numeri del salone

| Fai                                              | Deve succedere                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Salone → Numeri del salone                       | Appuntamenti, clienti nuovi, non venuti e carte completate, con il confronto con il periodo prima |
| Passa a Mese e Anno, vai indietro con la freccia | I numeri cambiano; nel futuro non si va                                                           |
| Con una giornata da confermare                   | Dice quanti appuntamenti mancano, e toccando si apre "Chi è venuto?"                              |
| Con il barbiere apri Salone                      | La voce non c'è                                                                                   |

### Calendari collegati

| Fai                                                         | Deve succedere                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Con il barbiere: Salone → Calendari collegati, scegline uno | Può collegare solo i suoi appuntamenti; il nome del cliente è spento di partenza                                   |
| "Crea l'indirizzo"                                          | L'indirizzo si vede una volta sola. Aprilo in un'altra scheda del browser: scarica un file con i suoi appuntamenti |
| Apri il calendario collegato e tocca Scollega               | Lo stesso indirizzo smette di funzionare subito                                                                    |
| Con il proprietario                                         | Può scegliere anche "Tutto il salone"                                                                              |

## 4. Le prove da rifare

| Fai                                                         | Deve succedere                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Registrati, esci e rientra con la stessa password           | Entra: la password scelta è rimasta quella giusta                               |
| Registrati e, prima di scrivere il codice, chiudi la pagina | Riaprendola e rifacendo la registrazione con la stessa email si arriva in fondo |
| Apri un appuntamento del mese prossimo                      | Dice anche il mese: "Mar 23 feb · 15:00"                                        |
| In agenda, con più giorni da confermare, tocca "Apri"       | Si apre il giorno scelto nella striscia                                         |
| Senza rete, tocca un pulsante spento del gestionale         | C'è scritto perché è spento                                                     |

## 5. Da provare su un telefono vero

La tappa 5 (0.5.0 e 0.5.1) ha bisogno di una **build nuova** dell'app: usa un modulo di sistema in più, quello per copiare l'indirizzo del calendario. Una build fatta con la 0.4.0 non basta.

### Il testo al centro

Controllato finora solo con calcoli e test.

| Cosa fare                                          | Cosa guardare                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Apri l'accesso con l'email e scrivi una password   | "Email" e i puntini della password sono alla stessa altezza dell'icona                               |
| Sbaglia la password                                | Nell'avviso rosso l'icona è all'altezza della prima riga                                             |
| Guarda pulsanti, menu in basso e righe del profilo | Le scritte sono al centro                                                                            |
| Rifai tutto con il testo di sistema al massimo     | Come sopra, e nessuna parola lunga una lettera per riga. Se c'è, prova anche su un Android economico |

### Chi viene e fine giornata

Correzioni della 0.5.1, provate nel browser e nei test, non ancora con una tastiera vera.

| Cosa fare                                                             | Cosa guardare                                                                                                                               |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| In agenda tocca "+" e scrivi due lettere di un cliente già registrato | Sopra la tastiera si vedono "Usa … come nome nuovo" e almeno il primo cliente; "Salva appuntamento" non c'è                                 |
| Scegli il cliente                                                     | "Salva appuntamento" torna in basso                                                                                                         |
| Scrivi ancora una lettera e tocca subito una persona                  | Si sceglie quella che hai toccato, mai quella accanto. Se l'elenco è appena cambiato il tocco può non fare niente: è voluto, tocca di nuovo |
| Gira il telefono e cerca di nuovo un cliente                          | Il titolo grande sparisce e il primo cliente sta tutto sopra il menu                                                                        |
| Apri Fine giornata con il telefono dritto, poi girato                 | Prima del pulsante si vede sempre almeno un cliente                                                                                         |

### Aprire l'app con poca rete

| Cosa fare                                                       | Cosa guardare                                                                                |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Entra, apri la Carta e chiudi del tutto l'app per più di un'ora | Serve a far scadere la sessione                                                              |
| Metti la modalità aereo e riapri                                | Resti dentro: sulla Carta compare "Riprova" in circa 7 secondi. Non deve comparire l'accesso |
| Togli la modalità aereo senza toccare altro                     | La carta compare da sola, di solito entro mezzo minuto                                       |

Se la Carta resta ferma, scrivi l'ora, la rete e da quanto l'app era chiusa.

### Avvisi

Servono l'app installata e il postino acceso, come in [notifiche](notifiche.md#come-provarlo).

| Cosa fare                                                | Cosa guardare                                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Manda un avviso "Adesso"                                 | Dopo cinque minuti arriva la notifica. Il tocco apre quell'avviso, con l'app aperta e con l'app chiusa |
| Su Android apri le impostazioni delle notifiche dell'app | Gli avvisi hanno una voce loro, separata dagli appuntamenti: spegnerla non spegne i promemoria         |

### Foto e calendari

| Cosa fare                                                  | Cosa guardare                                                           |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| Aggiungi una foto appena scattata e una dalla galleria     | Dritta, nitida, pubblicata in pochi secondi anche con il telefono in 4G |
| Scorri in fretta "I nostri lavori" su un Android economico | Senza scatti né buchi bianchi                                           |
| Nei Calendari tocca "Copia l'indirizzo"                    | Si incolla in un'altra app                                              |

Il collegamento vero con Google, iPhone e Outlook si prova quando il server è online: i loro server non raggiungono il computer di casa.

## 6. Cosa non c'è ancora (non è un errore)

- **Video dei lavori**: dopo la messa online.
- **Email degli avvisi**: quando il sito è online, perché ogni email deve avere il collegamento per smettere.
- **Avvisi in base agli appuntamenti sotto i 18 anni**: non partono, e chi non ha scritto la data di nascita li riceve solo se accende l'interruttore dichiarando di averli (T5-15).
- **Carta nel wallet del telefono**: più avanti.
- **Google e Apple** per entrare: quando ci sono gli account sviluppatore del salone.
- **Conferma sugli sconti** (carta e compleanno) da chi segue la contabilità del salone (T4-09) e **informativa definitiva** (ST-09): prima della pubblicazione.

## 7. Come segnalare un problema

Scrivi nel progetto: cosa hai fatto, cosa ti aspettavi, cosa è successo, su cosa (sito, Android, iPhone, quale browser) e, se puoi, uno screenshot. Non serve sapere perché è successo.
