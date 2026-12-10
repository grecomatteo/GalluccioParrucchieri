// "Indietro" delle schermate fuori dal menu: torna alla schermata di prima se c'è, altrimenti (pagina
// aperta da un indirizzo diretto o ricaricata sul sito) va a quella indicata.
import { router, type Href } from 'expo-router';

export function tornaIndietro(altrimenti: Href): void {
  if (router.canGoBack()) router.back();
  else router.replace(altrimenti);
}
