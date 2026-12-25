// Come si scrive un prezzo, in tutta l'app: "22 €", con i centesimi solo se ci sono ("22,50 €").
// Lo spazio prima del simbolo non va a capo. Si lavora sempre in centesimi interi.

const spazioFisso = '\u00a0';

/** "22 €", "22,50 €", "1.000 €", "-0,50 €". */
export function prezzoInEuro(centesimi: number): string {
  // Il segno a parte: con -50 centesimi gli euro sono 0 e il meno andrebbe perso.
  const segno = centesimi < 0 ? '-' : '';
  const assoluti = Math.abs(centesimi);
  const euro = String(Math.trunc(assoluti / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const cent = assoluti % 100;
  const decimali = cent === 0 ? '' : `,${String(cent).padStart(2, '0')}`;
  return `${segno}${euro}${decimali}${spazioFisso}€`;
}

/** Nei listini: un servizio a zero è "Gratis". */
export function prezzoDiListino(centesimi: number): string {
  return centesimi <= 0 ? 'Gratis' : prezzoInEuro(centesimi);
}

/** Il numero grande della card e della riga del taglio: senza un prezzo vero non si mostra. */
export function prezzoSeCe(centesimi: number): string | undefined {
  return Number.isFinite(centesimi) && centesimi > 0 ? prezzoInEuro(centesimi) : undefined;
}
