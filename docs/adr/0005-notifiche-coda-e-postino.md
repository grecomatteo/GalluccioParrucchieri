---
status: accepted
data: 2026-12-10
---

# Notifiche: coda nel database e un servizio "postino" a parte

I messaggi al cliente (conferme, spostamenti, disdette, avvisi del salone, promemoria) nascono da un **trigger su `appuntamenti`** che scrive una riga in `private.coda_notifiche`, nella stessa transazione del cambiamento. Li spedisce il **postino**, un piccolo servizio Node nel compose che si collega a Postgres con un ruolo proprio (`postino`) e può solo chiamare le sue funzioni: prendere un lotto (`for update skip locked`), segnare inviata o fallita, controllare le ricevute di Expo, togliere i token non validi, pulire. Si sveglia con `LISTEN/NOTIFY` e comunque ogni 30 secondi. Decisione T2-02.

## Opzioni considerate

- **Edge Functions di Supabase** chiamate da un webhook del database: scartate, il nostro Supabase gira ridotto senza Edge Functions (ADR 0003) e accenderle costa memoria e un altro servizio esposto.
- **`pg_net` e `pg_cron`**, cioè Postgres che chiama da solo il servizio push: scartati, i segreti (token d'accesso di Expo, credenziali SMTP) dovrebbero stare dentro il database e finirebbero nei backup; tentativi, ricevute e log sarebbero SQL difficile da provare.
- **L'app che manda le notifiche** dopo aver prenotato: scartata, non copre le strade del salone (gestionale, SQL) né i promemoria, e un'app chiusa a metà perderebbe il messaggio.

## Conseguenze

- Ogni strada che cambia un appuntamento produce i messaggi giusti senza saperlo; una prenotazione fallita non lascia messaggi orfani.
- I segreti stanno solo nel postino (`/etc/galluccio/secrets/`), mai in Postgres né nell'app.
- Il ruolo `postino` non passa dall'API, non legge né scrive tabelle e non è concesso ad `authenticator`. Un postino compromesso, però, riceve email e token dei destinatari dei messaggi che prende e può segnare i messaggi falliti o togliere token: la sua password è un segreto da trattare come quelle del database.
- Consegna "almeno una volta": se il postino cade (o resta fermo oltre 10 minuti) dopo aver spedito e prima di segnare, il messaggio si riprende e può arrivare due volte. Due postini insieme non prendono mai la stessa riga, e un postino lento non può chiudere la presa di un altro (identificativo di presa).
- Il postino è un servizio in più da tenere in vita: controllo di salute nel compose e messaggio in attesa più vecchio nel controllo della VPS (PR 4c). Aggiornamento della revisione finale della tappa 2 (12/12/2026): Docker non riavvia un container `unhealthy`, quindi il postino ha un guardiano interno che esce dopo 5 minuti senza un giro riuscito e si fa riavviare; la query del messaggio più vecchio in attesa e il conteggio delle email del giorno sono nella guida di produzione, l'allarme automatico su Telegram è `infra/scripts/controlli.sh` (tappa 3, T3-14, [produzione](../guida/produzione.md#allarmi)).
- Aggiornamento della tappa 4 (24/12/2026, T4-06): la coda porta anche messaggi **senza un appuntamento**, la carta fedeltà piena e la giornata da confermare (migrazione 0065). Una seconda coda avrebbe copiato tentativi, ricevute e tetto delle email. Il secondo non nasce da un trigger ma dall'orologio: il postino chiede al database ogni 5 minuti se la giornata è finita, così non serve `pg_cron`.
- Aggiornamento della tappa 5 (T5-04): gli avvisi promozionali stanno nella **stessa coda, su una seconda corsia** (migrazione 0086). Una coda a parte avrebbe copiato di nuovo tentativi, ricevute e tetti; la stessa corsia avrebbe messo migliaia di avvisi davanti a una conferma. Chi prende il lotto serve prima il servizio, e le email degli avvisi hanno un tetto loro.
- Passare da Expo a FCM e APNs diretti tocca solo il postino.

Dettagli: [guida del backend](../guida/backend.md#coda-delle-notifiche-e-postino-privatecoda_notifiche-migrazione-0023).
