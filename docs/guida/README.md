# Guida al progetto

Questa guida spiega come funziona Galluccio Parrucchieri senza dover leggere il codice. È scritta per chi riprende il lavoro: una persona nuova, Matteo tra sei mesi, o un agente in un thread nuovo.

## Da dove partire

| Se vuoi…                                                                                   | Leggi                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| capire cos'è l'app e con cosa è fatta                                                      | [`../../README.md`](../../README.md), poi [architettura](architettura.md)                                                                                                           |
| avviare il progetto sul tuo computer                                                       | [sviluppo locale](sviluppo-locale.md)                                                                                                                                               |
| provare la versione di oggi, passo per passo (sito, Android, iPhone)                       | [giro della 0.5.2](prova-tappa-6.md) (prima: [0.5.1](prova-tappa-5.md), [0.4.0](prova-tappa-4.md), [0.3.0](prova-tappa-3.md), [0.2.0](prova-tappa-2.md), [0.1.0](prova-tappa-1.md)) |
| organizzare una sessione di prova con report (chat sul computer, prove a mano, correzioni) | [come si provano le versioni](../prove/README.md)                                                                                                                                   |
| capire database, permessi, migrazioni e test del backend                                   | [backend](backend.md)                                                                                                                                                               |
| capire login, Google, Apple ed eliminazione dell'account                                   | [accesso](accesso.md)                                                                                                                                                               |
| installare, proteggere, aggiornare e ripristinare il backend sulla VPS                     | [messa in produzione](produzione.md)                                                                                                                                                |
| capire versioni, aggiornamenti rapidi, versione minima e segnalazioni degli errori         | [versioni e aggiornamenti](rilascio.md)                                                                                                                                             |
| capire cosa controllano hook, CI e Renovate                                                | [controlli automatici](controlli-automatici.md)                                                                                                                                     |
| sapere come si lavora con branch, PR e merge                                               | [`../flusso-git.md`](../flusso-git.md)                                                                                                                                              |
| conoscere le parole del dominio                                                            | [`../../CONTEXT.md`](../../CONTEXT.md)                                                                                                                                              |
| sapere perché una scelta è stata fatta                                                     | [`../adr/`](../adr/)                                                                                                                                                                |
| sapere cosa resta da decidere                                                              | [`../decisioni-aperte.md`](../decisioni-aperte.md)                                                                                                                                  |
| sapere quali dati tratta l'app e cosa scrivere in informativa e store                      | [privacy e store](privacy-e-store.md)                                                                                                                                               |
| sapere cosa deve fare l'app, per il cliente e per il salone                                | [requisiti di prodotto](../spec/requisiti-prodotto.md)                                                                                                                              |
| sapere cosa fa ogni tappa e come è pianificata                                             | [`../spec/`](../spec/) e [`../piano/`](../piano/)                                                                                                                                   |
| usare le skill per agenti installate nella repo                                            | [`../skill.md`](../skill.md)                                                                                                                                                        |
| regole visive dell'app                                                                     | [`../../DESIGN.md`](../../DESIGN.md)                                                                                                                                                |
| disegnare o cambiare una schermata: quale componente usare                                 | [quale pezzo uso](componenti.md)                                                                                                                                                    |
| capire come funziona il design system e come si cambia un colore o un font                 | [design system](design-system.md)                                                                                                                                                   |

## Le funzionalità

Una pagina per area dell'app, aggiunta quando l'area viene costruita: cosa fa per l'utente, regole di dominio, dove sta il codice, tabelle e permessi coinvolti, come si prova.

| Area                                                                                    | Pagina                                  |
| --------------------------------------------------------------------------------------- | --------------------------------------- |
| Accesso, ritorno dopo l'accesso, profilo, eliminazione dell'account                     | [accesso](accesso.md)                   |
| Home: dati del salone (contatti, orari, barbieri, foto) e prossimo appuntamento         | [Home](home.md)                         |
| I nostri lavori e la vetrina, visti dai clienti                                         | [Lavori e vetrina](lavori-e-vetrina.md) |
| Prenotazione e appuntamenti del cliente: orari liberi, prenotare, spostare, disdire     | [prenotazione](prenotazione.md)         |
| Carta fedeltà: il disegno, come segue il dito e si gira                                 | [carta fedeltà](carta.md)               |
| Apertura animata: logo all'avvio, versione completa, breve e ferma, uscita sulla Home   | [apertura](apertura.md)                 |
| Notifiche: dalla coda del database al telefono (postino, Expo, testi, tentativi, app)   | [notifiche](notifiche.md)               |
| Gestionale dello staff: chi lo vede, deviazioni per ruolo, menu, Salone, il mio account | [gestionale](gestionale.md)             |

## Come si tiene aggiornata

- Ogni PR che cambia un comportamento, un comando, una configurazione o una regola aggiorna nella stessa PR la pagina che lo descrive. Se la pagina non c'è, la crea.
- Si scrive per chi non ha il codice davanti: cosa succede e perché, con i nomi dei file solo come riferimento.
- Niente duplicati: ogni informazione sta in un posto solo e gli altri ci rimandano.
- Una pagina che descrive qualcosa che non esiste più si corregge o si cancella, non si lascia.
- Alla fine di ogni tappa la revisione finale controlla che guida, README e codice dicano la stessa cosa.
