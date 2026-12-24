// Piccole regole di italiano per le frasi con un nome o un numero dentro.

/**
 * La frase chiusa dal punto, uno solo: "con Dario." ma "con Luigi G.", che il punto lo ha già
 * (report di prova 0.3.0, P6).
 */
export function conPunto(testo: string): string {
  return /[.!?…]$/.test(testo) ? testo : `${testo}.`;
}

/** "i 7", "gli 8", "gli 11", "gli 80": l'articolo segue come si legge il numero. */
export function conArticolo(quanti: number): string {
  return `${/^(8\d*|11)$/.test(String(quanti)) ? 'gli' : 'i'} ${quanti}`;
}
