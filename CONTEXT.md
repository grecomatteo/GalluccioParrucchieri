# Galluccio Parrucchieri

App con cui i clienti del salone prenotano un appuntamento con un barbiere, e con cui il proprietario gestisce calendario, servizi e fedeltà. Glossario iniziale, da affinare nel brainstorming (Fase 1).

## Persone

**Cliente**:
Persona registrata nell'app che prenota appuntamenti e accumula punti fedeltà.
_Avoid_: utente, account

**Proprietario**:
Chi gestisce il salone dal gestionale: calendario, barbieri, servizi, orari e punti.
_Avoid_: admin, titolare

**Barbiere**:
Chi esegue i servizi; ogni appuntamento è assegnato a un solo barbiere.
_Avoid_: parrucchiere, operatore, staff

**Profilo**:
I dati personali di un account (nome, cognome, data di nascita, telefono, consenso alle promozioni), creati alla registrazione.
_Avoid_: anagrafica, utente

**Ruolo**:
Proprietario o barbiere, assegnato solo dal server; chi non ha un ruolo è un cliente.
_Avoid_: permesso, livello

## Prenotazioni

**Servizio**:
Prestazione prenotabile, con una durata e un prezzo, modificabili dal gestionale.
_Avoid_: trattamento, prodotto

**Appuntamento**:
Un servizio prenotato da un cliente con un barbiere, in un giorno e un orario.
_Avoid_: prenotazione, booking, slot

**Appuntamento fisso**:
Appuntamento che si ripete a cadenza regolare per lo stesso cliente, impostato dal proprietario.
_Avoid_: ricorrenza, abbonamento

## Fedeltà

**Carta fedeltà**:
La carta del cliente nell'app, che mostra i punti accumulati.
_Avoid_: tessera, card

**Conferma di fine giornata**:
L'operazione con cui il proprietario conferma gli appuntamenti svolti nel giorno e assegna i punti.
_Avoid_: chiusura cassa

## Salone

**Gestionale**:
La parte dell'app visibile solo al proprietario.
_Avoid_: backoffice, pannello admin, dashboard

**Vetrina**:
Elenco dei prodotti in vendita in salone, con prezzi; nessun acquisto in app.
_Avoid_: shop, negozio, e-commerce
