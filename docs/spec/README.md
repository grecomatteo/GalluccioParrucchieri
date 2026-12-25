# Specifiche

Si parte da [`requisiti-prodotto.md`](requisiti-prodotto.md): è la specifica generale dell'app, uscita dalla Fase 1 con Matteo e Luigi. Dice cosa fa l'app per il cliente e per il salone, chi può fare cosa, i criteri di accettazione, cosa manca rispetto al codice di oggi e in quali tappe conviene costruirla.

Da lì nasce una specifica per tappa, scritta dopo brainstorming e stress test (skill `superpowers:brainstorming`, `mattpocock-skills:grill-with-docs`, `mattpocock-skills:to-spec`). La specifica di tappa entra nel dettaglio e non ripete i requisiti generali: li cita. Se una tappa cambia un requisito, si corregge nella stessa PR anche `requisiti-prodotto.md`.

Nome dei file: `tappa-<n>-<argomento>.md`, ad esempio `tappa-1-fondamenta.md`.

Ogni specifica dice: obiettivo, utenti coinvolti, cosa è dentro e cosa è fuori, flussi, regole di dominio, criteri di accettazione. Ciò che resta da decidere va in [`../decisioni-aperte.md`](../decisioni-aperte.md).

Le specifiche di tappa arrivano una alla volta, prima del piano della tappa.

| Tappa | Specifica                                                    | Stato           |
| ----- | ------------------------------------------------------------ | --------------- |
| 1     | [Fondamenta e aspetto](tappa-1-fondamenta.md)                | Proposta, 10/12 |
| 2     | [Prenotazione](tappa-2-prenotazione.md)                      | Proposta, 10/12 |
| 3     | [Agenda del salone](tappa-3-agenda.md)                       | Proposta, 13/12 |
| 4     | [Fedeltà](tappa-4-fedelta.md)                                | Proposta, 23/12 |
| 5     | [Avvisi e contenuti](tappa-5-avvisi-e-contenuti.md)          | Proposta, 25/12 |
| 6     | Da scrivere: la mappa è in [`../piano/`](../piano/README.md) | Da fare         |
