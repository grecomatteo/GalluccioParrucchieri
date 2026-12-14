// Intestazione senza titolo visibile: la schermata ha già il suo titolo grande nel contenuto.
// Con `headerTitle: ''` il sito disegnava comunque un'intestazione `<h1>` vuota, che il lettore di
// schermo annuncia come titolo senza testo (axe "empty-heading", report di prova della 0.2.0, P9).
// Un componente che non disegna nulla non lascia elementi vuoti; il nome della schermata per la
// cronologia e il tasto indietro resta `title`.

/** Da usare come `headerTitle` nelle opzioni di una schermata. */
export function nessunTitolo(): null {
  return null;
}
