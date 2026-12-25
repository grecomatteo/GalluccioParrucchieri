# Prova della tappa 4 (0.4.0, Fedeltà)

La guida completa arriva con la fine della tappa. Qui c'è quello che il computer non può provare.

## Da provare su un telefono vero

Bastano due telefoni con Expo Go, avviato come nella [prova della 0.1.0](prova-tappa-1.md): `expo-camera` è già dentro Expo Go ([documentazione della SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/camera/)), quindi non serve una build nuova. Il simulatore non va bene, perché non ha la fotocamera. In Expo Go la domanda del permesso ha il testo di Expo Go; quello nostro si vede solo nell'app installata.

Sul primo telefono entra un cliente con la carta piena, sul secondo un barbiere o Luigi.

| Cosa fare                                                                 | Cosa guardare                                                                             |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Barbiere: Clienti, "Leggi QR"                                             | Prima si legge a cosa serve la fotocamera; la domanda arriva toccando "Usa la fotocamera" |
| Cliente: gira la carta. Barbiere: inquadra il QR                          | Nome del cliente e sconto, senza toccare niente; la fotocamera si spegne                  |
| "Applica il premio"                                                       | "Premio applicato."; la carta del cliente torna a zero                                    |
| Inquadra un QR qualsiasi, per esempio quello di una confezione            | "Non è una carta del salone."                                                             |
| Lascia passare più di due minuti con lo screenshot di un codice e leggilo | "Il codice è scaduto. Fai girare di nuovo la carta al cliente."                           |
| Nega il permesso, poi "Apri le impostazioni", accendilo e torna nell'app  | L'inquadratura compare da sola                                                            |
| Scrivi il codice a mano, anche in minuscolo e con lo spazio               | Stesso risultato del QR; il campo resta visibile sopra la tastiera                        |
