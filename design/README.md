# design/

Materiale di design del progetto. Le regole d'uso stanno in [`DESIGN.md`](../DESIGN.md); come funziona il design system è spiegato in [`docs/guida/design-system.md`](../docs/guida/design-system.md).

| Cartella o file | Cosa contiene                                                                                                                                                                                                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tokens.json`   | I valori del design system: colori, font, misure del testo, spazi, raggi, larghezze di schermo, movimento, ombre. È la fonte dei valori: il tema dell'app li riprende uno a uno.                                                                                                  |
| `logo/`         | Il logo fornito da Matteo. `galluccio-oro-piatto.svg` è la versione da usare nell'app e sul sito; `galluccio-oro-texture.png` è quella con la grana dorata, per le superfici grandi; `galluccio-oro-sfumato.svg`, `galluccio-bianco.svg` e `galluccio-nero.svg` sono le varianti. |
| `riferimenti/`  | Le anteprime approvate da Matteo come direzione visiva (9/12/2026). Servono da confronto quando si costruisce o si cambia una schermata. Nomi, prezzi, orari e foto sono segnaposto.                                                                                              |

Regole della cartella:

- Qui stanno solo le fonti e i riferimenti. Le immagini che l'app carica davvero stanno in `assets/`.
- Il logo non si modifica: niente ritagli, ricolorazioni o ridisegni. Se serve una variante nuova la fornisce Matteo.
- Un riferimento che non corrisponde più a `DESIGN.md` si sostituisce o si cancella nella stessa PR che cambia la regola.
