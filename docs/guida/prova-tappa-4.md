# Provare la versione 0.4.0 (tappa 4)

Come provare la carta fedeltà passo per passo: cosa toccare e cosa deve succedere. È scritta per Matteo e per Luigi, ma va bene per chiunque. La preparazione del computer è quella della [prova della 0.1.0](prova-tappa-1.md) e della [0.3.0](prova-tappa-3.md): qui ci sono le differenze e le prove nuove.

Il server di produzione non è ancora acceso: l'app si prova **con il backend sul computer**. Quello che il computer non può provare è nella [sezione 5](#5-da-provare-su-un-telefono-vero).

## 1. Preparare il computer

```bash
cd GalluccioParrucchieri
git fetch --tags
git checkout v0.4.0      # la versione da provare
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

**Una giornata da confermare.** Dall'app non si prenota nel passato. Questo comando dà al cliente tre tagli di ieri, uno per barbiere:

```bash
docker exec -i supabase_db_galluccioparrucchieri psql -U postgres <<'SQL'
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select u.id, b.id, s.id, tstzrange(i, i + interval '30 minutes', '[)')
from auth.users u, public.servizi s,
  (select id, row_number() over (order by ordine) n from public.barbieri limit 3) b,
  lateral (select (current_date - 1 + time '10:00' + b.n * interval '1 hour') at time zone 'Europe/Rome' as i) o
where u.email = 'cliente@example.com' and s.nome = 'Taglio';
SQL
```

## 2. Com'è fatta

Le schermate nuove su un telefono di 390 punti (giro di `npm run schermate`, dati finti).

| La carta                                | Il codice dello sconto                                      | Fine giornata                                        |
| --------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------- |
| ![La carta](immagini/tappa-4/carta.png) | ![Il codice dello sconto](immagini/tappa-4/carta-retro.png) | ![Fine giornata](immagini/tappa-4/fine-giornata.png) |

| Clienti                                  | Scheda del cliente                                  | Il codice, sul sito                                   |
| ---------------------------------------- | --------------------------------------------------- | ----------------------------------------------------- |
| ![Clienti](immagini/tappa-4/clienti.png) | ![Scheda del cliente](immagini/tappa-4/cliente.png) | ![Il codice, sul sito](immagini/tappa-4/leggi-qr.png) |

| Collega a un account                                  | Carta fedeltà in Salone                                       |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| ![Collega a un account](immagini/tappa-4/collega.png) | ![Carta fedeltà in Salone](immagini/tappa-4/salone-carta.png) |

## 3. Le prove

### Fine giornata

| Fai                                                        | Deve succedere                                                                                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Con il proprietario apri l'agenda                          | In cima, il giorno di ieri con "3 da confermare"; "Apri" porta a "Chi è venuto?". Con più giorni da confermare porta a quello scelto nella striscia |
| Con il barbiere apri la stessa pagina                      | Vede solo il suo appuntamento                                                                                                                       |
| Con il proprietario segna la croce su uno e conferma       | L'esito dice "2 timbri · 1 non venuto"; un doppio tocco non dà timbri doppi                                                                         |
| Con il cliente apri Carta                                  | Due timbri, che si posano uno dopo l'altro; più sotto "I tuoi tagli" con "Riprenota"                                                                |
| Tocca "Correggi" su chi non è venuto e segnalo come venuto | "…segnato come venuto, timbro dato."; sulla carta i timbri diventano tre                                                                            |
| Correggi ancora, al contrario                              | "…segnato come non venuto, timbro tolto."                                                                                                           |
| Spegni la rete e apri la pagina                            | Si guarda e basta: niente parte più tardi da solo                                                                                                   |

Dopo 7 giorni il barbiere non conferma più; il proprietario segna ancora, un appuntamento alla volta, da "Oltre il limite".

### Clienti e timbri a mano

| Fai                                                              | Deve succedere                                                                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apri Clienti e cerca il cliente per nome, cognome o ultime cifre | Compare mentre scrivi; del telefono si vedono solo le ultime tre cifre                                                                                      |
| Apri la sua scheda                                               | Prossimo appuntamento, timbri, mancati, la carta e lo storico                                                                                               |
| "Aggiungi o togli timbri" fino a riempire la carta               | "Premio pronto" nella scheda e nell'elenco; i timbri oltre il decimo si perdono e l'app lo dice prima                                                       |
| Tocca di nuovo il pulsante dei timbri                            | Ora è "Togli timbri": a carta piena non se ne aggiungono                                                                                                    |
| Togline uno                                                      | Il premio sparisce e la carta torna a nove. Se riempiendola qualche timbro si è perso, si tolgono prima quelli persi e il premio resta: l'app lo dice prima |

### Lo sconto

Riempi di nuovo la carta e tieni aperte tutte e due le finestre.

| Fai                                                           | Deve succedere                                                                     |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Con il cliente apri Carta e toccala                           | Si gira: QR, codice di otto caratteri e il tempo che resta (2 minuti)              |
| Trascinala di lato senza girarla                              | Segue il dito, la luce si muove, poi torna dritta                                  |
| Nel gestionale: Clienti, "Scrivi il codice", scrivi il codice | Nome del cliente e sconto; vanno bene minuscole e spazi                            |
| "Applica il premio"                                           | "Premio applicato."; entro pochi secondi la carta del cliente torna a zero da sola |
| Scrivi di nuovo lo stesso codice                              | "Premio già usato oggi alle …"                                                     |
| Scrivi un codice inventato                                    | "Questo codice non vale."                                                          |
| Dallo storico della scheda tocca il premio usato, poi rimetti | La carta è di nuovo piena; lo storico tiene traccia di tutte e due le cose         |
| "Usa il premio senza QR"                                      | Serve per chi non ha l'app: chiede conferma e la carta riparte da zero             |
| Con la carta girata spegni la rete e rigirala                 | "Serve la rete per mostrare il codice."; tornata la rete, il codice arriva da solo |

### Chi non aveva l'app

| Fai                                                                                    | Deve succedere                                                                                                 |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Dall'agenda segna un appuntamento a un nome nuovo, poi dagli 3 timbri dalla sua scheda | Ha una carta anche senza app                                                                                   |
| Su una scheda senza app di prova tocca "Non vuole la carta" e conferma                 | La carta sparisce con i timbri, lo storico resta. "Ridai la carta" la rimette da zero                          |
| Dalla scheda tocca "Collega a un account" e scegli il cliente                          | "È la stessa persona?" mostra le due carte e cosa succede ai timbri; avverte che non si può annullare          |
| "Sì, collega"                                                                          | I timbri si sommano, gli appuntamenti passano, la scheda sparisce dall'elenco e il cliente vede tutto nell'app |
| Prova a collegare chi è in poltrona alla stessa ora di un altro suo appuntamento       | "Segna prima se è venuto, poi riprova": il timbro non si perde                                                 |
| Con il barbiere apri la stessa scheda                                                  | "Collega a un account" non c'è: lo fa solo il proprietario                                                     |

### Carta fedeltà in Salone

| Fai                                              | Deve succedere                                                                                      |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Salone → Carta fedeltà, cambia sconto o testo    | La carta in alto cambia mentre scrivi; chi ha già un premio tiene quello promesso                   |
| Abbassa i timbri (per esempio da 10 a 4) e salva | Prima dice quanti clienti ricevono subito il premio e quanti timbri si perdono, poi chiede conferma |
| Scrivi 99 timbri                                 | "Un numero da 4 a 12.", niente si salva                                                             |
| Riporta tutto com'era                            | I premi già pronti restano                                                                          |
| Con il barbiere apri Salone                      | La voce non c'è                                                                                     |

## 4. Le prove da rifare

| Fai                              | Deve succedere                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Prenota con il cliente           | Nella conferma c'è quanti timbri mancano allo sconto                                                                       |
| Apri un appuntamento dall'agenda | La riga "Carta fedeltà" ("8 di 10") apre la scheda; a giornata confermata c'è "Correggi"                                   |
| Profilo → Scarica i miei dati    | Nel file ci sono carta, movimenti e premi                                                                                  |
| Apri Informativa e Termini       | L'informativa parla della carta; i termini dicono come si usa lo sconto e che a carta piena i nuovi tagli non danno timbri |

## 5. Da provare su un telefono vero

### I barbieri in ordine

Correzione della 0.3.1 (0.3.0-P29). I barbieri sono a posto su iPhone, provati con il dito il 26/12/2026. Restano i servizi, che usano lo stesso elenco, e Android.

| Cosa                                                              | Dove             | Cosa guardare                                                                                 |
| ----------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------- |
| In Salone → Barbieri trascina un nome dalla maniglia, 4 o 5 volte | Android          | Lasciandolo, l'elenco resta nel nuovo ordine: quello di prima non ricompare nemmeno un attimo |
| Lo stesso in Salone → Servizi e prezzi                            | iPhone e Android | Come sopra                                                                                    |

### La fotocamera

Bastano due telefoni con Expo Go, avviato come nella [prova della 0.1.0](prova-tappa-1.md): `expo-camera` è già dentro Expo Go ([documentazione della SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/camera/)), quindi non serve una build nuova. Il simulatore non va bene, perché non ha la fotocamera. In Expo Go la domanda del permesso ha il testo di Expo Go; quello nostro si vede solo nell'app installata.

Sul primo telefono entra un cliente con la carta piena, sul secondo un barbiere o Luigi.

| Cosa fare                                                                 | Cosa guardare                                                                             |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Barbiere: Clienti, "Leggi QR"                                             | Prima si legge a cosa serve la fotocamera; la domanda arriva toccando "Usa la fotocamera" |
| Cliente: gira la carta. Barbiere: inquadra il QR                          | Nome del cliente e sconto, senza toccare niente; la fotocamera si spegne                  |
| "Applica il premio"                                                       | "Premio applicato."; la carta del cliente torna a zero                                    |
| Inquadra un QR qualsiasi, per esempio quello di una confezione            | "Non è una carta del salone."                                                             |
| Lascia passare più di due minuti con lo screenshot di un codice e leggilo | "Il codice è scaduto. Fai girare di nuovo la carta al cliente."                           |
| Nega il permesso, poi "Apri le impostazioni", accendilo e torna nell'app  | L'inquadratura compare da sola                                                            |
| Scrivi il codice a mano, anche in minuscolo e con lo spazio               | Stesso risultato del QR; il campo resta visibile sopra la tastiera                        |

### La carta e la barra in basso

| Cosa                                              | Dove                                                               | Cosa guardare                                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Trascinare e girare la carta, più volte in fretta | iPhone e un Android economico (100 – 150 €)                        | Segue il dito senza scatti; l'ombra resta sotto la carta e non la copre a metà; il retro non è specchiato |
| Scorrere la pagina partendo dalla carta           | iPhone e Android                                                   | La pagina scorre e la carta non si gira per sbaglio                                                       |
| Timbri nuovi                                      | iPhone e Android                                                   | Aprendo Carta dopo una conferma i timbri si posano uno alla volta, una volta sola                         |
| La barra di vetro in basso                        | Android 12 o più recente, meglio economico; iPhone prima di iOS 26 | Scorrendo Home e Agenda si intravede la pagina sotto, senza scatti; le icone si leggono sempre            |

Se la carta o la barra scattano, segnala il modello del telefono: c'è già una versione più leggera pronta per tutte e due.

### Le notifiche

Servono l'app installata (build di sviluppo) e il postino acceso, come in [notifiche](notifiche.md), sezione "Come si prova". Prova ogni tocco due volte: con l'app aperta dietro e con l'app chiusa del tutto.

| Cosa                                                                               | Cosa guardare                                                                                       |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Riempi la carta di un cliente                                                      | "La carta è piena"; tra le 21 e le 9 aspetta il mattino. Il tocco apre la carta                     |
| Salone → Carta fedeltà, metti il promemoria tra pochi minuti e aspetta             | Al proprietario arriva "Chi è venuto oggi?", se la giornata è finita. Il tocco apre quella giornata |
| Spegni "Carta piena" nel profilo e "Promemoria di fine giornata" in Il mio account | Non arrivano più                                                                                    |

## 6. Cosa non c'è ancora (non è un errore)

- **Avvisi ai clienti, lavori, vetrina, numeri del salone**: tappa 5.
- **Carta nel wallet del telefono**: più avanti.
- **Listino ufficiale**: quello sul computer è indicativo (T3-01).
- **Google e Apple** per entrare: quando ci sono gli account sviluppatore del salone.
- **Conferma sullo sconto della carta** da chi segue la contabilità del salone (T4-09) e **informativa definitiva** (ST-09): prima della pubblicazione.

## 7. Come segnalare un problema

Scrivi nel progetto: cosa hai fatto, cosa ti aspettavi, cosa è successo, su cosa (sito, Android, iPhone, quale browser) e, se puoi, uno screenshot. Non serve sapere perché è successo.
