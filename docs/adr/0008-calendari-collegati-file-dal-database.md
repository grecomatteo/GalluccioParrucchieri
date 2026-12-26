---
status: accepted
data: 2026-12-26
---

# Calendari collegati: il file .ics lo scrive il database

Lo staff legge i propri appuntamenti in Google Calendar, Apple o Outlook da un indirizzo privato in sola lettura. Il file iCalendar lo produce la funzione `public.calendario(g)` di Postgres, servita da **PostgREST** e dal **gateway che c'è già**, su una rotta sua senza chiave (`GET /rest/v1/rpc/calendario?g=<gettone>`). Decisione T5-11.

## Opzioni considerate

- **Un servizio nuovo** che legge il database e risponde il file: scartato, la memoria della VPS è già assegnata tutta ai servizi accesi, e sarebbe un'altra cosa esposta da aggiornare.
- **Il postino**: scartato, oggi non ha porte e vede solo le funzioni della coda. Aprirlo a internet toglie la sua difesa migliore.
- **Un file nello Storage** riscritto a ogni cambiamento: scartato, un indirizzo spento resterebbe leggibile finché qualcuno non cancella il file, e ogni prenotazione aspetterebbe la scrittura.
- **Sincronizzazione nei due sensi** con le API dei calendari: scartata con F1-08, vorrebbe i permessi sull'account di ognuno e due verità sugli orari.

## Conseguenze

- Il permesso si controlla a ogni lettura (ruolo, scheda, barbiere attivo): chi lascia il salone perde il calendario subito, senza che nessuno se ne ricordi. Quello già scaricato dal calendario esterno sparisce alla sua lettura successiva.
- L'indirizzo è una password: 32 byte casuali, mostrati una volta, nel database solo l'impronta sha256. Un gettone che non vale risponde sempre lo stesso 404.
- La rotta è senza chiave perché i calendari non mandano intestazioni, e così l'indirizzo non si rompe il giorno in cui cambia la chiave pubblica. Vale solo per `GET` e `HEAD` su quel percorso esatto.
- Il registro del gateway scrive i percorsi **senza parametri**, per tutte le richieste.
- Il formato iCalendar (caratteri protetti, righe da 75 byte) è codice nostro in SQL. Lo controllano i test pgTAP e, attraverso il gateway di produzione, `npm run gateway:prova` con un lettore vero (`ical.js`, solo sviluppo).
- Quando rileggere lo decide il calendario esterno, a volte dopo un giorno. Per gli orari di oggi vale l'agenda dell'app.
- Il dominio Postgres `"*/*"` serve a PostgREST per lasciar decidere alla funzione il `Content-Type`. Va usato solo come tipo di ritorno di funzioni che rispondono un file.

Dettagli: [guida del backend](../guida/backend.md#calendari-collegati-migrazione-0088).
