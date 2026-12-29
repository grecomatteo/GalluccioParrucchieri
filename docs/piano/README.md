# Piani

Il piano di implementazione è diviso in tappe; ogni tappa è una release provabile e finisce con una prova guidata (skill `superpowers:writing-plans`).

**Come si pianifica una tappa** (regola 18 di Matteo, 13/12/2026): specifica e piano si scrivono in un thread su `claude-opus-5-6` con effort alto, come le revisioni critiche; poi un thread separato, con lo stesso modello ed effort, rivede il piano (regola 10, report in `/mnt/project-files/handoff/<tappa>/REVISIONE-piano.md` nella cartella del progetto) e lo sviluppo parte solo dopo le sue correzioni.

Nome dei file: `tappa-<n>-<argomento>.md`.

Per ogni task il piano indica: area del codice toccata (schermate, moduli, tabelle), dipendenze da altri task, se serve una migrazione (il numero lo assegna il coordinatore). La mappa delle aree decide cosa può andare in parallelo.

## Versioni

Ogni tappa è una versione dell'app, così si sa sempre a che punto siamo (decisione di Matteo dell'11/12/2026). Numeri nella forma `0.<tappa>.<correzione>`: la tappa 1 è la 0.1.0, una correzione dopo la chiusura sarebbe la 0.1.1. La prima versione pubblicata sugli store è la 1.0.0, alla fine della tappa 6. Cosa cambia in parole semplici: [`CHANGELOG.md`](../../CHANGELOG.md).

| Tappa | Versione | Contenuto                                                                                                                                                                                                    | Stato                                                                                                                                                                                    |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | 0.1.0    | Fondamenta e aspetto: design system, logo e icona, accesso (email, codice, password; Google e Apple pronti), Home del salone, profilo con dati, scarico e cancellazione                                      | Chiusa l'11/12/2026 dopo la revisione finale; rimandate l'apertura animata (PR 15) e la build e il sito di prova (PR 17)                                                                 |
| 2     | 0.2.0    | Prenotazione: orari liberi, i tre passi, appuntamenti del cliente, spostare e disdire, notifiche push e promemoria                                                                                           | Chiusa il 12/12/2026 dopo la revisione finale; rimandate la prova su telefono vero e gli allarmi del postino (tappa 3)                                                                   |
| 3     | 0.3.0    | Agenda del salone: calendario, appuntamenti anche per chi non ha l'app, chiusure con avviso, permessi dei barbieri, dati del salone                                                                          | Chiusa il 23/12/2026 dopo la revisione finale. Correzioni della prova nella **0.3.1**, 26/12/2026: provata su iPhone, trascinamento dei barbieri compreso; rimandati Android e iPad veri |
| 4     | 0.4.0    | Fedeltà: conferma di fine giornata, carta animata, premio e QR, scheda cliente                                                                                                                               | Chiusa il 26/12/2026 dopo la revisione finale; rimandate le prove su telefoni veri                                                                                                       |
| 5     | 0.5.0    | Avvisi e contenuti: avvisi ai clienti, lavori e vetrina, numeri del salone, calendari collegati                                                                                                              | Chiusa il 26/12/2026 dopo la revisione finale; video dopo la messa online, rimandate le prove su telefoni veri                                                                           |
| 6     | 1.0.0    | Pubblicazione: controlli degli store, dati veri del salone, prova completa, [revisione di tutta l'app da parte di Matteo](#tappa-6-passaggio-obbligatorio-prima-dellinvio), invio ad App Store e Google Play | Pianificata il 28/12/2026: [piano](tappa-6-pubblicazione.md). Il giro di Matteo si fa sulla 0.5.2 ([guida](../guida/prova-tappa-6.md)); la 0.6.0 lo chiude                               |

Come si chiude una versione: revisione critica di fine tappa con le correzioni unite, numero aggiornato in `package.json`, `app.config.ts` e `servizi/postino/package.json` (`version`, con i due `package-lock.json`: se ne resta uno indietro un test fallisce), voce nel `CHANGELOG.md`, tabella qui sopra aggiornata, poi tag `v0.<tappa>.0` su `main` con la release su GitHub che riprende il testo del changelog. Il numero di build degli store (`buildNumber`, `versionCode`) lo gestirà EAS con `eas.json` (PR 17 della tappa 1) e non segue questa tabella.

## Piani scritti

| Tappa | Piano                                               | Stato                                                        |
| ----- | --------------------------------------------------- | ------------------------------------------------------------ |
| 1     | [Fondamenta e aspetto](tappa-1-fondamenta.md)       | Chiusa, 11/12, versione 0.1.0                                |
| 2     | [Prenotazione](tappa-2-prenotazione.md)             | Chiusa, 12/12, versione 0.2.0                                |
| 3     | [Agenda del salone](tappa-3-agenda.md)              | Chiusa, 23/12, versione 0.3.0; correzioni nella 0.3.1, 26/12 |
| 4     | [Fedeltà](tappa-4-fedelta.md)                       | Chiusa, 26/12, versione 0.4.0                                |
| 5     | [Avvisi e contenuti](tappa-5-avvisi-e-contenuti.md) | Chiusa, 26/12, versione 0.5.0; correzioni nella 0.5.1, 28/12 |
| 6     | [Pubblicazione](tappa-6-pubblicazione.md)           | Rivisto il 28/12, in corso                                   |

## Mappa delle tappe

Le tappe vengono dalla [proposta dei requisiti](../spec/requisiti-prodotto.md#proposta-di-tappe). Ogni tappa ha la sua specifica e il suo piano, scritti quando la precedente sta per finire; quella della tappa 2 è stata scritta prima, per far partire in parallelo le parti che non toccano le aree della tappa 1 (database e postino). Questa tabella dice dove entrano le decisioni di Matteo del 10/12/2026 che cambiano il backend di oggi, così nessuna si perde.

| Decisione di Matteo (10/12/2026)                                                   | Codice | Tappa | Cosa cambia nel backend                                                                                                                                       |
| ---------------------------------------------------------------------------------- | ------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consenso a auguri e sconti facoltativo e revocabile                                | F1-12  | 1     | Già nel database; nella tappa 1 casella in registrazione e interruttore nel profilo                                                                           |
| Dominio `.it` del salone, mittente delle email                                     | VPS-04 | 1     | Nessuna migrazione; serve con il fornitore email (VPS-02) per la prova di Matteo                                                                              |
| Il cliente annulla o sposta fino a 3 ore prima, valore modificabile                | F1-04  | 2     | `ore_limite_modifica` esiste; nuova funzione per spostare (il vecchio orario si libera solo col nuovo confermato), orari liberi senza dati personali          |
| Tutti i barbieri vedono e gestiscono tutti gli appuntamenti                        | F1-07  | 3     | Lettura di `appuntamenti` allargata ai barbieri attivi; scrittura solo con le funzioni del salone (T3-04); dei clienti solo nome, telefono e conteggi (T3-05) |
| Solo Luigi cambia servizi, prezzi, orari, chiusure, avvisi, foto, vetrina, accessi | F1-07  | 3     | Già così nel database (scrive solo il proprietario): test che lo provano anche per i barbieri con permessi allargati                                          |
| Appuntamento per cliente non registrato, nome e cognome, telefono facoltativo      | F1-16  | 3     | Scheda `clienti_senza_app` (T3-06), inserimento con le funzioni del salone, ricerca dei clienti                                                               |
| Collegare dopo il cliente non registrato al suo account                            | F1-16  | 4     | Funzione di collegamento dalla scheda cliente che sposta appuntamenti e timbri sull'account, con conferma                                                     |
| Chiusure con annullamento in blocco e avviso ai clienti                            | F1-13  | 3     | Funzione che chiude e annulla in una transazione, coda degli avvisi, riepilogo di chi è da chiamare; solo annulla e avvisa (T3-02)                            |
| Conferma di fine giornata anche a ritroso, fino a 7 giorni                         | F1-14  | 4     | Funzione di conferma con limite in `impostazioni_salone`, timbri assegnati alla conferma, storico delle correzioni                                            |
| Premio della carta: 20% su un prodotto, impostabile                                | F1-05  | 4     | Impostazioni della carta, QR con un codice del server, valido 2 minuti e una volta sola                                                                       |
| Consenso foto e video facoltativo per chi compare nei lavori                       | F1-15  | 5     | Campo del consenso obbligatorio per pubblicare un lavoro con un cliente riconoscibile, rimozione su richiesta                                                 |
| Numeri del salone senza incassi                                                    | F1-09  | 5     | Funzioni di conteggio per periodo, barbiere e servizio, senza importi, solo per il proprietario                                                               |
| Fornitore email: Sweego                                                            | VPS-02 | 1     | Configurazione SMTP in `infra/`; nessuna migrazione                                                                                                           |
| Orari e pause per periodo, anche per un solo barbiere (11/12)                      | OR-01  | 2 → 3 | Modello e regole nella 0026 (`periodi_orario`, `fasce_effettive`, `orari_salone`, `appuntamenti_fuori_orario`); schermate nel gestionale della tappa 3        |
| Appuntamenti già presi quando cambia l'orario: restano, il gestionale li elenca    | OR-02  | 3     | Funzione fatta nella 0026; nella tappa 3 l'elenco nel gestionale con sposta, annulla o tieni, e l'avviso prima di salvare un orario che ne lascia fuori       |

In più, rispetto alla proposta dei requisiti: le schermate del gestionale per servizi, barbieri, orari e contatti entrano nella tappa 3 con l'agenda, perché fino ad allora i dati del salone si inseriscono dal database. La schermata che spiega le notifiche entra nella tappa 2 con le notifiche push.

## Tappa 6: passaggio obbligatorio prima dell'invio

Richiesta di Matteo del 25/12/2026. Prima di mandare l'app agli store, in quest'ordine:

1. i nostri test completi: funzioni, percorsi, stress e tutti i casi della verifica totale (regola 15);
2. **Matteo rivede tutta l'app, schermata per schermata**: testi, aspetto, cosa migliorerebbe;
3. si correggono i suoi appunti;
4. si riprova tutto quello che le correzioni hanno toccato, e Matteo riguarda le schermate cambiate.

Senza questo passaggio non si invia niente. Il 28/12/2026 Matteo ha precisato l'ordine: prima una revisione nostra di aspetto e testi, di cui sceglie le proposte, poi il suo giro; dopo, il controllo di App Store, Google Play e GDPR; solo allora gli account degli sviluppatori. È organizzato nella [fase 1 del piano](tappa-6-pubblicazione.md#fase-1-lapp-come-la-vuole-matteo).
