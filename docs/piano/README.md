# Piani

Il piano di implementazione è diviso in tappe; ogni tappa è una release provabile e finisce con una prova guidata (skill `superpowers:writing-plans`).

Nome dei file: `tappa-<n>-<argomento>.md`.

Per ogni task il piano indica: area del codice toccata (schermate, moduli, tabelle), dipendenze da altri task, se serve una migrazione (il numero lo assegna il coordinatore). La mappa delle aree decide cosa può andare in parallelo.

## Piani scritti

| Tappa | Piano                                         | Stato                                                         |
| ----- | --------------------------------------------- | ------------------------------------------------------------- |
| 1     | [Fondamenta e aspetto](tappa-1-fondamenta.md) | Proposta, 10/12, corretta dopo la revisione critica del piano |
| 2     | [Prenotazione](tappa-2-prenotazione.md)       | Proposta, 10/12, corretta dopo la revisione critica del piano |

## Mappa delle tappe

Le tappe vengono dalla [proposta dei requisiti](../spec/requisiti-prodotto.md#proposta-di-tappe). Ogni tappa ha la sua specifica e il suo piano, scritti quando la precedente sta per finire; quella della tappa 2 è stata scritta prima, per far partire in parallelo le parti che non toccano le aree della tappa 1 (database e postino). Questa tabella dice dove entrano le decisioni di Matteo del 10/12/2026 che cambiano il backend di oggi, così nessuna si perde.

| Decisione di Matteo (10/12/2026)                                                   | Codice | Tappa | Cosa cambia nel backend                                                                                                                                 |
| ---------------------------------------------------------------------------------- | ------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consenso a auguri e sconti facoltativo e revocabile                                | F1-12  | 1     | Già nel database; nella tappa 1 casella in registrazione e interruttore nel profilo                                                                     |
| Dominio `.it` del salone, mittente delle email                                     | VPS-04 | 1     | Nessuna migrazione; serve con il fornitore email (VPS-02) per la prova di Matteo                                                                        |
| Il cliente annulla o sposta fino a 3 ore prima, valore modificabile                | F1-04  | 2     | `ore_limite_modifica` esiste; nuova funzione per spostare (il vecchio orario si libera solo col nuovo confermato), orari liberi senza dati personali    |
| Tutti i barbieri vedono e gestiscono tutti gli appuntamenti                        | F1-07  | 3     | Policy di `appuntamenti` allargate ai barbieri attivi (lettura, inserimento, spostamento, annullo); profili dei clienti in una vista ridotta            |
| Solo Luigi cambia servizi, prezzi, orari, chiusure, avvisi, foto, vetrina, accessi | F1-07  | 3     | Già così nel database (scrive solo il proprietario): test che lo provano anche per i barbieri con permessi allargati                                    |
| Appuntamento per cliente non registrato, nome e cognome, telefono facoltativo      | F1-16  | 3     | Inserimento dal gestionale con `nome_cliente` obbligatorio se manca `cliente_id`, ricerca clienti                                                       |
| Collegare dopo il cliente non registrato al suo account                            | F1-16  | 4     | Funzione di collegamento dalla scheda cliente che sposta appuntamenti e timbri sull'account, con conferma                                               |
| Chiusure con annullamento in blocco e avviso ai clienti                            | F1-13  | 3     | Funzione che chiude e annulla in una transazione, coda degli avvisi, riepilogo di chi è da chiamare; serve la parte notifiche della tappa 2             |
| Conferma di fine giornata anche a ritroso, fino a 7 giorni                         | F1-14  | 4     | Funzione di conferma con limite in `impostazioni_salone`, timbri assegnati alla conferma, storico delle correzioni                                      |
| Premio della carta: 20% su un prodotto, impostabile                                | F1-05  | 4     | Impostazioni della carta, QR firmato dal server, valido 2 minuti e una volta sola                                                                       |
| Consenso foto e video facoltativo per chi compare nei lavori                       | F1-15  | 5     | Campo del consenso obbligatorio per pubblicare un lavoro con un cliente riconoscibile, rimozione su richiesta                                           |
| Numeri del salone senza incassi                                                    | F1-09  | 5     | Funzioni di conteggio per periodo, barbiere e servizio, senza importi, solo per il proprietario                                                         |
| Fornitore email: Sweego                                                            | VPS-02 | 1     | Configurazione SMTP in `infra/`; nessuna migrazione                                                                                                     |
| Orari e pause per periodo, anche per un solo barbiere (11/12)                      | OR-01  | 2 → 3 | Modello e regole nella 0026 (`periodi_orario`, `fasce_effettive`, `orari_salone`, `appuntamenti_fuori_orario`); schermate nel gestionale della tappa 3  |
| Appuntamenti già presi quando cambia l'orario: restano, il gestionale li elenca    | OR-02  | 3     | Funzione fatta nella 0026; nella tappa 3 l'elenco nel gestionale con sposta, annulla o tieni, e l'avviso prima di salvare un orario che ne lascia fuori |

In più, rispetto alla proposta dei requisiti: le schermate del gestionale per servizi, barbieri, orari e contatti entrano nella tappa 3 con l'agenda, perché fino ad allora i dati del salone si inseriscono dal database. La schermata che spiega le notifiche entra nella tappa 2 con le notifiche push.
