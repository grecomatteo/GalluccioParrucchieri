---
status: accepted
data: 2026-12-23
---

# Carta fedeltà: un registro dei movimenti più il totale, e i premi a parte

La carta conta un timbro per ogni appuntamento svolto e, piena, dà uno sconto. Sembra un numero da aumentare, ma il numero deve reggere le conferme sbagliate e corrette, due persone che confermano insieme, i timbri dati a mano, il numero di timbri e lo sconto che cambiano dalle impostazioni, il premio già usato quando si corregge, la storia di chi non aveva l'app che passa sul suo account.

Decisione (migrazione 0053): ogni cambio è una riga di `private.movimenti_carta`, che si aggiunge soltanto, e `carte.timbri` tiene il totale aggiornato nella stessa transazione. Il premio è una riga di `premi`, con lo sconto e il testo del momento in cui nasce e i timbri che è costato. Il timbro lo dà un trigger sullo stato dell'appuntamento, quindi non può mancare né raddoppiare qualunque strada lo cambi; che sia uno solo per appuntamento lo garantisce anche un indice unico.

Con un premio pronto non ancora usato i timbri contano per la carta dopo (T4-01).

## Opzioni considerate

- **Un contatore solo**: scartato. Non spiega perché un cliente ha 7 timbri e non 8, due conferme insieme si sbagliano in silenzio, e per correggere bisogna indovinare da che carta togliere.
- **Contare ogni volta gli appuntamenti svolti**: scartato. Non ci stanno i timbri a mano, i premi usati e i cambi del numero di timbri, e l'elenco dei clienti dovrebbe sommare tutto lo storico a ogni apertura.
- **Il registro da solo, senza totale**: scartato. Elenco e filtro "premio pronto" sommerebbero decine di migliaia di righe.
- **Premio calcolato** ("timbri diviso 10"): scartato. Cambiando lo sconto o il numero di timbri cambierebbe anche ciò che un cliente ha già guadagnato.
- **Timbro dato dalla funzione di conferma** invece che dal trigger: scartato. Un annullamento o una correzione fatti da un'altra strada lascerebbero la carta sbagliata.

## Conseguenze

- Il totale può divergere dal registro solo per un errore nostro: `scripts/stress-fedelta.js` controlla che siano uguali dopo ogni corsa.
- Chi muove una carta passa da `private.muovi_carta`; chi scrivesse `carte.timbri` da sé romperebbe la regola.
- Un premio usato non torna indietro con una correzione: il cliente non ha mai debiti.
- Il numero di timbri è letto sotto una serratura, condivisa per chi timbra ed esclusiva per chi lo cambia.

Dettagli: [guida del backend](../guida/backend.md#carta-fedeltà-carte-premi-privatemovimenti_carta-migrazione-0053).
