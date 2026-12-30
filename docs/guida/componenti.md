# Quale pezzo uso

Da leggere **prima di disegnare o cambiare una schermata**. L'app è fatta di pezzi comuni: ognuno esiste una volta sola, in `src/components/`, e tutte le pagine lo prendono da lì. Così una funzione nuova nasce già uguale al resto, e un cambiamento si fa in un posto.

Perché c'è questa pagina: colori e misure erano già in comune, ma righe, riquadri, titoli e frecce venivano ricomposti a mano in ogni pagina, ogni volta con qualche punto di differenza. Lo stesso titolo stava a tre altezze, la stessa riga aveva cinque spazi diversi.

- Come funzionano token, tema e ogni componente nel dettaglio: [design system](design-system.md).
- Le regole di aspetto (oro, testi, spazi): [`DESIGN.md`](../../DESIGN.md).
- Tutti i pezzi da vedere, in ogni stato: `/catalogo`, solo in sviluppo.

## Cosa ti serve

### La pagina

| Ti serve…                                                        | Usa                                                         | Cartella             |
| ---------------------------------------------------------------- | ----------------------------------------------------------- | -------------------- |
| una pagina del cliente con la freccia indietro                   | `SchermataTestata`                                          | `schermata-testata/` |
| una pagina del gestionale con campi, elenchi o un salva in fondo | `ModuloGestionale` (`SchermataModulo` fuori dal gestionale) | `modulo/`            |
| una pagina del gestionale che si legge in colonna                | `ColonnaGestionale` (`src/lib/navigazione/`)                |                      |
| la scritta in alto con la freccia ("Salone")                     | `Testata`                                                   | `testata/`           |
| il nome della pagina nella scheda del browser                    | `TitoloPagina`                                              | `titolo-pagina/`     |
| il titolo grande, la frase sotto, un comando accanto             | `Intestazione`                                              | `intestazione/`      |
| lo stesso, per una persona con l'avatar                          | `IntestazionePersona`                                       | `intestazione/`      |
| una pagina che finisce lì ("Cliente non trovato.")               | `EsitoPagina`                                               | `intestazione/`      |
| una parte della pagina con il suo titolo e "Vedi tutti"          | `Sezione`                                                   | `sezione/`           |
| poche righe o campi con un titolo, in una pagina di lavoro       | `Sezione misura="gruppo"`                                   | `sezione/`           |
| lo spazio sopra il titolo, in una pagina che scorre da sola      | `useSpazioInCima()`, `useMargineInAlto()`                   | `zona-sicura/`       |
| i passi di un percorso                                           | `AvanzamentoPassi`                                          | `avanzamento-passi/` |
| il pannello che sale dal basso (conferme, scelte rapide)         | `PannelloDalBasso`                                          | `pannello/`          |

### Quello che si legge

| Ti serve…                                               | Usa                                                                     | Cartella                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------ |
| un riquadro, fermo o che si tocca                       | `Card`                                                                  | `card/`                              |
| il riquadro oro, uno per pagina                         | `CardEvidenziata`                                                       | `card-evidenziata/`                  |
| etichetta e valore, uno sotto l'altro                   | `CardValori`                                                            | `card-valori/`                       |
| una riga con nome, sottotitolo, freccia o valore        | `RigaDiElenco`                                                          | `riga/`                              |
| più righe insieme in un riquadro                        | `GruppoRighe`                                                           | `riga/`                              |
| una riga con un contenuto suo o un comando a destra     | `Riga`                                                                  | `riga/`                              |
| due testi ai lati, che non si toccano ("Durata 30 min") | `RigaDoppia`                                                            | `riga/`                              |
| perché una riga è spenta o nascosta                     | `MotivoNascosto`                                                        | `riga/`                              |
| un posto libero da prendere                             | `RigaPostoLibero`, `PrimoPosto`                                         | `riga-posto-libero/`, `primo-posto/` |
| un numero grande con il confronto                       | `TesseraNumero`                                                         | `tessera-numero/`                    |
| una foto, con o senza scritte sopra                     | `TesseraFoto`, `Foto`                                                   | `foto/`                              |
| una persona                                             | `Avatar`                                                                | `avatar/`                            |
| un'icona, un marchio, il logo                           | `Icona`, `Marchio`, `Logo`                                              | `icona/`, `marchio/`, `logo/`        |
| un QR da far leggere                                    | `Qr`                                                                    | `qr/`                                |
| un testo                                                | `Testo`, `Etichetta`                                                    | `testo/`                             |
| un messaggio o un errore dentro la pagina               | `AvvisoInLinea`                                                         | `avviso/`                            |
| "La rete è lenta" sotto un salvataggio che dura         | `AvvisoAttesaLunga`                                                     | `attesa-lunga/`                      |
| una lettura non riuscita, con "Riprova"                 | `ErroreSezione`                                                         | `errore-sezione/`                    |
| "Segnala il problema"                                   | `SegnalaProblema`                                                       | `segnala/`                           |
| una pagina che aspetta i dati, o che non li riceve      | `AttesaPagina`                                                          | `attesa-pagina/`                     |
| la sagoma di una sezione mentre si carica               | `Skeleton`, `SkeletonTitolo`, `SkeletonPillole` dentro `GruppoSkeleton` | `skeleton/`                          |
| la sagoma di una persona o di un riquadro di righe      | `IntestazionePersonaSkeleton`, `CardValoriSkeleton`                     | `intestazione/`, `card-valori/`      |

### Quello che si tocca

| Ti serve…                                              | Usa                                          | Cartella            |
| ------------------------------------------------------ | -------------------------------------------- | ------------------- |
| l'azione della pagina (una sola oro)                   | `Pulsante`                                   | `pulsante/`         |
| le altre azioni della pagina, se contano quanto quella | `Pulsante variante="secondario"`             | `pulsante/`         |
| due azioni secondarie una accanto all'altra            | `PulsantiAffiancati`                         | `pulsante/`         |
| eliminare, togliere, fermare                           | `Pulsante variante="pericolo"`, con conferma | `pulsante/`         |
| un'azione minore, scritta e basta                      | `AzioneTesto`                                | `azione-testo/`     |
| aprire un'altra pagina che completa questa             | `AzioneTesto colore="oro" aFilo="sinistra"`  | `azione-testo/`     |
| un'azione breve in una riga ("Tieni", "Prendilo")      | `Pillola`                                    | `pillola/`          |
| solo un'icona (indietro, avanti, telefona)             | `PulsanteIcona`                              | `pulsante-icona/`   |
| il "+" oro che crea una cosa nuova                     | `PulsanteNuovo`                              | `pulsante-nuovo/`   |
| Chiama, WhatsApp, Sposta, Annulla in fila              | `TesseraAzione` in `RigaAzioni`              | `tessera/`          |
| i contatti rapidi con la sola icona                    | `TesseraIcona`                               | `tessera/`          |
| entrare con Apple, Google, email                       | `PulsanteAccesso`                            | `pulsante-accesso/` |

### Quello che si sceglie o si scrive

| Ti serve…                                                                                   | Usa                                                   | Cartella                                                 |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| un campo di testo, una ricerca con suggerimenti                                             | `Campo`, `CampoSuggerimenti`                          | `campo/`, `campo-suggerimenti/`                          |
| un prezzo, un codice a 6 cifre                                                              | `CampoPrezzo`, `CampoCodice`                          | `campo-prezzo/`, `campo-codice/`                         |
| un'ora, una durata, un numero con "−" e "+"                                                 | `CampoOra`, `CampoDurata`, `Regolatore`               | `regolatore/`                                            |
| un giorno, un periodo                                                                       | `MiniCalendario`, `IntervalloDate`                    | `mini-calendario/`, `intervallo-date/`                   |
| l'errore di un campo o di una scelta                                                        | `ErroreCampo`                                         | `errore-campo/`                                          |
| perché il salvataggio di un modulo non è riuscito                                           | `messaggio` di `SchermataModulo`, con `AvvisoInLinea` | `modulo/`                                                |
| cambiare vista nella stessa pagina                                                          | `Segmenti`                                            | `segmenti/`                                              |
| una cosa sola tra poche voci corte: un barbiere, un filtro, un reparto (`aCapo` nei moduli) | `FilaPillole`, `FiltroPillole`                        | `pillola/`                                               |
| una cosa sola tra poche, spiegate                                                           | `RigaScelta`, `RigaSelezionabile`                     | `riga-scelta/`, `riga-selezionabile/`                    |
| il barbiere, il giorno, l'orario                                                            | `SceltaBarbiere`, `TesseraGiorno`, `TesseraOrario`    | `scelta-barbiere/`, `tessera-giorno/`, `tessera-orario/` |
| il nome del gruppo di scelte per lo screen reader                                           | `GruppoScelte`                                        | `gruppo-scelte/`                                         |
| sì o no: subito, oppure al salvataggio                                                      | `Interruttore`, `Casella`                             | `interruttore/`, `casella/`                              |
| mettere in ordine                                                                           | `ElencoRiordinabile`                                  | `elenco-riordinabile/`                                   |

Ci sono poi i pezzi che non si usano in una pagina nuova perché stanno intorno a tutte: `barra-alta/`, `barra-laterale/`, `barra-menu/`, `barra-riepilogo/`, `vetro/`, `apertura/`, `carta-fedelta/`, `accessibilita/`.

## Una funzione nuova, passo per passo

1. **Cerca la pagina che le somiglia di più** e parti da come è composta: una pagina di elenco da Barbieri, un modulo da Servizio, una scheda dalla scheda del cliente, una lettura da Appuntamento.
2. **Componi con i pezzi delle tabelle qui sopra.** La pagina decide che cosa c'è e in che ordine; aspetto, spazi interni, stati e lettura ad alta voce li mette il pezzo.
3. **Manca un aspetto?** Si aggiunge al pezzo, con un nome che dice a cosa serve (`filo="oro"`), non un colore o una misura passati da fuori. Vale per tutte le pagine da subito.
4. **Manca proprio il pezzo?** Si crea in `src/components/<nome>/` solo se serve in almeno due posti o se è un controllo di base. Poi, nella stessa PR: il nome in `componentiDiBase` (`scripts/eslint-design.js`), una riga in questa pagina e una in [design system](design-system.md), un esempio nel catalogo, un test.
5. **I testi** seguono [`DESIGN.md`](../../DESIGN.md#testi): l'app parla al plurale ("Non riusciamo a…"), l'apostrofo è curvo (’), quello che non c'è più "non è stato trovato" sempre con le stesse parole.
6. **La schermata nuova entra nelle prove** (`scripts/schermate.js`) in tutte le grandezze, e si riguarda accanto a quelle vicine, non da sola.

## Cosa ferma chi rifà un pezzo da zero

Il lint (`scripts/eslint-design.js`, dentro `npm run verify` e in CI) conosce i componenti di base. **Fuori da quelle cartelle** segnala:

| Se scrivi…                                                       | Ti dice di usare                     |
| ---------------------------------------------------------------- | ------------------------------------ |
| `Pressable`, `TextInput`, `Switch`, `Modal`, `ActivityIndicator` | il controllo già fatto               |
| fondo `superficie`, angoli tondi e spazio dentro, insieme        | `Card`                               |
| `borderBottomWidth` o `borderTopWidth`                           | `Riga`, `RigaDiElenco`, `RigaDoppia` |
| `<Titolo livello="m">` o `"l"`                                   | `Intestazione`                       |
| `<Titoletto>`                                                    | `Sezione misura="gruppo"`            |
| `<Pillola selezionata>`                                          | `FilaPillole`                        |
| `<AvvisoInLinea>{errori.campo}</AvvisoInLinea>`                  | `ErroreCampo`                        |

Ovunque segnala l'apostrofo dritto in un testo. Un'eccezione vera (il blocco dell'agenda, l'asse di un grafico) si scrive sulla riga, con il motivo:

```tsx
// eslint-disable-next-line no-restricted-syntax -- l'asse del grafico
```

Se il motivo non viene in mente, il pezzo giusto c'è già. Un test controlla che ogni componente di base sia in questa pagina e che ogni eccezione dica il perché.
