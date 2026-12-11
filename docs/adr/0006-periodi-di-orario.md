---
status: accepted
data: 2026-12-11
---

# Orari per periodo: settimane tipo con date di validità, vince la più corta

Matteo vuole orari e pause modulabili durante l'anno: pausa in certi giorni e non nel weekend, orari diversi in certi periodi, eccezioni per un solo barbiere ("Luigi a dicembre senza pausa"), festività. Fino alla migrazione 0025 ogni barbiere aveva una sola settimana tipo (`orari_settimanali`), sempre valida, e le chiusure potevano solo togliere ore, non aggiungerne.

Decisione (migrazione 0026): un **periodo di orario** (`periodi_orario`) è una settimana tipo con un intervallo di date (al massimo 366 giorni), per un barbiere o per il salone. Le sue fasce stanno in `orari_settimanali` con `periodo_id`; le fasce senza periodo sono l'**orario base**. In un giorno vale, per ogni barbiere, il periodo **più corto** che lo copre (a parità di durata il più recente), altrimenti l'orario base; il periodo sostituisce tutta la giornata, e un giorno senza fasce nel periodo è di riposo. Le chiusure si applicano sopra, come prima. La scelta della settimana tipo sta in una funzione sola, `private.fasce_effettive`, usata dal trigger delle prenotazioni, dagli orari liberi, dall'orario della Home e dall'elenco degli appuntamenti fuori orario.

Gli appuntamenti già presi non cambiano quando cambia l'orario (scelta di Matteo, 11/12/2026): `appuntamenti_fuori_orario` li elenca per il gestionale, che decide caso per caso.

## Opzioni considerate

- **Eccezioni per singola data** (una riga per giorno con le sue fasce): scartate, un mese senza pausa sono trenta righe da scrivere e da cambiare; il periodo di un giorno copre comunque questo caso.
- **Priorità esplicita** (un numero scelto dal proprietario): scartata, è un concetto in più da spiegare nel gestionale; "vince il più specifico" è quello che ci si aspetta (il giorno batte il mese, il mese batte la stagione) e non chiede niente.
- **Periodi del salone che valgono per tutti i barbieri**: scartati, un barbiere con un orario suo (part time) si vedrebbe cambiare l'orario da un periodo pensato per gli altri. Il periodo del salone decide solo l'orario mostrato in Home; il gestionale può creare lo stesso periodo per più barbieri in un colpo.
- **Ore in più come "aperture straordinarie"** sopra l'orario base (l'opposto delle chiusure): scartate, togliere la pausa diventerebbe un'apertura dalle 13 alle 15 che si somma alle fasce; con fasce attaccate un servizio non le scavalcherebbe e le regole diventerebbero due somme da tenere uguali.
- **Periodi che si ripetono ogni anno** (estate, Natale): rimandati. Un periodo vale per un intervallo di date preciso; il gestionale potrà proporre "ripeti l'anno prossimo".

## Conseguenze

- Le regole di prenotazione restano in una funzione sola e l'equivalenza tra orari liberi e trigger resta provata (pgTAP e prova di robustezza con periodi casuali sovrapposti).
- I periodi li legge solo lo staff (il nome può dire più del dovuto); l'orario che ne esce lo vede chiunque, tramite `orari_salone`.
- Il gestionale della tappa 3 deve mostrare quale orario vale in ogni giorno e avvisare quando un periodo nuovo lascia appuntamenti fuori orario.
- Le festività restano chiusure, una per giorno; il gestionale potrà proporre l'elenco dell'anno (decisione OR-03).

Dettagli: [guida del backend](../guida/backend.md#periodi-di-orario-periodi_orario-migrazione-0026).
