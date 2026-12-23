// Le parole della carta fedeltà. Al cliente si dice "timbro" e "sconto", mai "punto" o "premio"
// (docs/spec/tappa-4-fedelta.md, "Compliance").

export function timbriMancanti(timbri: number, totale: number): number {
  return Math.max(0, totale - timbri);
}

export function contaTimbri(n: number): string {
  return n === 1 ? '1 timbro' : `${n} timbri`;
}

/** `N° 0482`: almeno quattro cifre. */
export function numeroCarta(numero: number): string {
  return `N° ${String(numero).padStart(4, '0')}`;
}

/** Il testo dello sconto scritto dal salone come frase a sé: maiuscola e punto. */
export function fraseSconto(testo: string): string {
  return `${testo.charAt(0).toUpperCase()}${testo.slice(1)}.`;
}

/** La carta intera in una frase, per lo screen reader. */
export function etichettaCarta(timbri: number, totale: number): string {
  const mancano = timbriMancanti(timbri, totale);
  const stato =
    mancano === 0
      ? 'Lo sconto è pronto.'
      : `${mancano === 1 ? 'Manca' : 'Mancano'} ${contaTimbri(mancano)} allo sconto.`;
  return `Carta fedeltà, ${contaTimbri(timbri)} su ${totale}. ${stato}`;
}
