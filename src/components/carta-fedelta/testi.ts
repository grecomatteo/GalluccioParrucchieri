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

/** Il testo dello sconto è scritto a mano dal salone: qui finisce con un punto solo. */
function conIlPunto(testo: string): string {
  const pulito = testo.trim();
  return /[.!?]$/.test(pulito) ? pulito : `${pulito}.`;
}

/** `20% di sconto su un prodotto a scelta tra quelli in salone.` */
export function fraseSconto({ sconto, testo }: { sconto: number; testo: string }): string {
  return `${sconto}% di sconto ${conIlPunto(testo)}`;
}

/** Sotto la percentuale già scritta in grande: solo il testo, con la maiuscola. */
export function testoSconto(testo: string): string {
  const frase = conIlPunto(testo);
  return `${frase.charAt(0).toUpperCase()}${frase.slice(1)}`;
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
