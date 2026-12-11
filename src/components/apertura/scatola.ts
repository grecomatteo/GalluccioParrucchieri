// La scatola di un pezzo del logo, in unità del disegno: la stessa per l'immagine del telefono
// (scripts/apertura-png.js usa lo stesso margine) e per il disegno SVG del sito.
import type { ChiaveImmagine, Parte } from './regia';

/** Margine attorno a ogni pezzo: i bordi sfumati non si tagliano. Uguale in scripts/apertura-png.js. */
export const MARGINE = 3;

export type PropsDisegno = {
  parti: readonly Parte[];
  /** Punti per unità del disegno. */
  k: number;
  immagine: ChiaveImmagine;
  /** Chiamata quando il pezzo è pronto da mostrare (immagine decodificata, o in errore). */
  onPronto?: () => void;
};

export function scatolaDi(parti: readonly Parte[]) {
  const x0 = Math.min(...parti.map((p) => p.riquadro.x)) - MARGINE;
  const y0 = Math.min(...parti.map((p) => p.riquadro.y)) - MARGINE;
  const x1 = Math.max(...parti.map((p) => p.riquadro.x + p.riquadro.larghezza)) + MARGINE;
  const y1 = Math.max(...parti.map((p) => p.riquadro.y + p.riquadro.altezza)) + MARGINE;
  return { x0, y0, larghezza: x1 - x0, altezza: y1 - y0 };
}
