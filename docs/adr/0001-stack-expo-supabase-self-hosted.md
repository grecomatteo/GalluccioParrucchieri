---
status: accepted
data: 2026-12-09
---

# Expo per app e sito, Supabase self-hosted su VPS in UE

L'app di prenotazione deve uscire identica su iOS e Android, avere un sito e un gestionale per il proprietario, e tenere i dati dei clienti in UE. Abbiamo scelto un solo progetto **Expo (React Native, Expo Router, TypeScript)** per iOS, Android e web, e **Supabase** (Postgres, Auth, API, Storage, Realtime, funzioni server) installato con Docker su una **VPS dedicata in UE**. Un solo codice dà lo stesso design system ovunque; Postgres permette di impedire i doppi appuntamenti con un vincolo del database invece che con codice applicativo; login e permessi sono componenti collaudati, non scritti da noi.

## Opzioni considerate

- **Flutter + Firebase**: sito web debole, database senza vincoli per il calendario, uscita difficile da Google.
- **Supabase in cloud**: meno manutenzione, ma Matteo vuole gestire tutto sulla propria VPS. Resta la via di ritorno: i dati sono Postgres standard.
- **Postgres con API scritta da noi**: login e permessi da scrivere a mano, più tempo e più rischio.
- **App Expo più sito Next.js separato**: ogni schermata scritta due volte, con il rischio che app e sito divergano.

## Conseguenze

- Una sola VPS è un punto unico di guasto: se cade, prenotazioni e login si fermano fino al ripristino. Rischio accettato.
- Il backup non è incluso nel self-hosting: va costruito (cifrato, giornaliero, fuori dalla VPS) e provato a ogni tappa.
- Aggiornare Supabase è compito nostro, circa una volta al mese, con backup prima e controllo dopo.
- Database e pannello di amministrazione non sono mai esposti su internet; l'unico ingresso pubblico è l'API dietro HTTPS.
- La chiave segreta di Supabase non entra mai nell'app; le operazioni delicate (punti, sconti, ruoli, conferma di fine giornata) passano da funzioni server.
- Build e invio agli store con EAS di Expo; il simulatore iOS si usa in cloud, perché lo sviluppo avviene su Windows.

Confronto completo: documento "Galluccio Parrucchieri: documento di progetto dello stack" (9 dicembre 2026).
