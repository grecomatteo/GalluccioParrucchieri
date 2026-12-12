# Novità

Cosa cambia in ogni versione dell'app, scritto per chi la usa e per chi la prova. Ogni tappa del piano è una versione: la tappa 1 è la 0.1.0, la tappa 2 la 0.2.0, e così via fino alla 1.0.0, la prima pubblicata sugli store. La tabella completa delle versioni è nel [piano](docs/piano/README.md#versioni).

## 0.2.0 · Prenotazione (in lavorazione)

Prenotare, spostare e annullare un appuntamento dall'app, con promemoria e notifiche. Il database della prenotazione è già pronto; le schermate sono in costruzione.

**Correzioni**

- Sul telefono, scorrendo, i testi non passano più sotto l'ora e le icone della barra di stato, e sotto il menu in basso non spunta più un pezzo del logo del piè di pagina.
- Con il telefono girato i testi non finiscono più sotto la tacca dell'iPhone o sotto i tasti di Android.
- Con il testo del telefono molto grande i nomi dei barbieri non si sovrappongono più, i pulsanti restano dentro lo schermo e vanno a capo, nome e cognome nella registrazione stanno uno sotto l'altro e i pannelli che salgono dal basso scorrono invece di uscire dallo schermo.
- Sotto il pulsante dei passi della prenotazione e degli appuntamenti non affiora più il contenuto che scorre.
- Sul sito la data di nascita si completa da sola con quella salvata nel browser, e le pagine di solo testo si scorrono con la tastiera.

## 0.1.0 · Fondamenta e aspetto (11 dicembre 2026)

La prima versione provabile: l'aspetto del salone, l'accesso e il profilo del cliente. Non si prenota ancora.

**Cosa può fare chi apre l'app**

- Vedere la Home del salone: i barbieri con il loro nome, indirizzo con il pulsante per le indicazioni, orario della settimana con oggi in evidenza, telefono, WhatsApp e Instagram.
- Creare un account con email e password, confermato da un codice di 6 cifre mandato per email. Data di nascita facoltativa, consenso facoltativo a offerte e sorprese.
- Entrare con email e password, recuperare la password dimenticata con un codice.
- Entrare con Google e Apple: i pulsanti compaiono appena il salone avrà gli account sviluppatore (per ora sono spenti sul server).
- Leggere informativa privacy e termini d'uso. L'account si crea da 14 anni in su.

**Cosa può fare il cliente dal profilo**

- Correggere nome, cognome, telefono e data di nascita.
- Accendere o spegnere offerte e sorprese.
- Scaricare tutti i suoi dati in un file.
- Uscire, o cancellare l'account per sempre.

**Sicurezza e privacy**

- Ogni dato è protetto riga per riga nel database: un cliente vede e cambia solo i suoi.
- Sul telefono la sessione è salvata cifrata.
- Il registro degli accessi si cancella da solo dopo 90 giorni; un account eliminato non torna nemmeno ripristinando un backup.
- Nessun dato inutile resta nell'account dopo la registrazione.

**Aspetto e facilità d'uso**

- Design system del salone: nero e oro, font Saira e Barlow, logo vettoriale, icona dell'app con il logo completo.
- Funziona da telefono piccolo a computer, anche con il testo ingrandito: i titoli lunghi si riducono invece di uscire dallo schermo.
- Ogni modifica al codice fa fotografare tutte le schermate a sei grandezze: se un testo esce dallo schermo o un titolo si spezza a metà parola, la modifica non entra.
- Durante i caricamenti si vedono le sagome dei contenuti, mai una pagina vuota; senza rete ogni parte dice cosa è successo e offre "Riprova".
- Lettori di schermo e tastiera: ogni controllo ha nome e stato.

**Rimandato a una versione successiva**

- L'apertura animata con le forbici che tagliano: aspetta la prova su un telefono Android vero.
- La build da installare sul telefono e il sito di prova online: servono il server di produzione, il dominio `.it` e l'account Expo.
