// Come si scrive un prodotto della vetrina, per i clienti e nel gestionale.
import { prezzoInEuro } from '@/lib/prezzo';

/** Come si vende: a millilitri, a grammi, o a pezzo (un pettine). */
export type Unita = 'ml' | 'g' | 'pezzo';

/**
 * Il prezzo al litro o al chilo, accanto a quello di vendita (Codice del consumo, art. 14):
 * 14 € per 100 ml sono "140 €/l". `null` a pezzo, o con una quantità che non ha senso.
 */
export function prezzoPerUnita(
  centesimi: number,
  quantita: number | null,
  unita: Unita,
): string | null {
  if (unita === 'pezzo' || quantita === null || !(quantita > 0) || !(centesimi > 0)) return null;
  const perMille = Math.round((centesimi * 1000) / quantita);
  if (!Number.isFinite(perMille)) return null;
  return `${prezzoInEuro(perMille)}/${unita === 'ml' ? 'l' : 'kg'}`;
}

/** "100 ml", "75,5 g"; `null` a pezzo. */
export function testoQuantita(quantita: number | null, unita: Unita): string | null {
  if (unita === 'pezzo' || quantita === null) return null;
  return `${String(quantita).replace('.', ',')}\u00a0${unita}`;
}
