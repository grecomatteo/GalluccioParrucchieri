// Conversioni dai valori dei token (scritti come nel CSS) a quelli che React Native capisce.
// Sono funzioni pure: i test le provano una per una, i componenti non convertono mai niente.

/** `testo-secondario` → `testoSecondario`, anche come tipo. */
export type InCammello<S extends string> = S extends `${infer A}-${infer B}`
  ? `${A}${Capitalize<InCammello<B>>}`
  : S;

export function inCammello<S extends string>(nome: S): InCammello<S> {
  return nome.replace(/-([a-z0-9])/g, (_, lettera: string) =>
    lettera.toUpperCase(),
  ) as InCammello<S>;
}

/** Trasforma le chiavi di un oggetto e il loro valore, mantenendo i tipi delle chiavi. */
export function mappaChiavi<T extends Record<string, unknown>, V>(
  oggetto: T,
  valore: (voce: T[keyof T & string], chiave: keyof T & string) => V,
): { [K in keyof T & string as InCammello<K>]: V } {
  const risultato: Record<string, V> = {};
  for (const chiave of Object.keys(oggetto) as (keyof T & string)[]) {
    if (chiave.startsWith('$')) continue;
    risultato[inCammello(chiave)] = valore(oggetto[chiave], chiave);
  }
  return risultato as { [K in keyof T & string as InCammello<K>]: V };
}

/** `-0.01em` su un testo da 46 punti → -0,46 punti di spaziatura tra le lettere. */
export function emInPunti(valore: string, misura: number): number {
  const trovato = /^(-?\d*\.?\d+)em$/.exec(valore.trim());
  if (!trovato?.[1]) throw new Error(`Spaziatura non in em: "${valore}"`);
  return Math.round(Number(trovato[1]) * misura * 100) / 100;
}

export type Bezier = readonly [number, number, number, number];

/** `cubic-bezier(0.2, 0, 0, 1)` → `[0.2, 0, 0, 1]`, da passare a `Easing.bezier`. */
export function curvaBezier(valore: string): Bezier {
  const trovato = /^cubic-bezier\(([^)]*)\)$/.exec(valore.trim());
  const numeri = trovato?.[1]?.split(',').map((parte) => Number(parte.trim())) ?? [];
  if (numeri.length !== 4 || numeri.some((n) => !Number.isFinite(n))) {
    throw new Error(`Curva non valida: "${valore}"`);
  }
  const [x1, y1, x2, y2] = numeri as [number, number, number, number];
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
    throw new Error(`Curva non valida (x fuori da 0–1): "${valore}"`);
  }
  return [x1, y1, x2, y2];
}

export type Ombra = {
  offsetX: number;
  offsetY: number;
  blurRadius: number;
  spreadDistance: number;
  color: string;
};

/** `0 12px 30px rgba(0,0,0,0.5)` → la forma a oggetto di `boxShadow` (iOS, Android e sito). */
export function ombraCss(valore: string): Ombra {
  const colore = /(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})\s*$/.exec(valore.trim());
  if (!colore?.[1]) throw new Error(`Ombra senza colore: "${valore}"`);
  const misure = valore
    .trim()
    .slice(0, colore.index)
    .trim()
    .split(/\s+/)
    .map((parte) => {
      const numero = /^(-?\d*\.?\d+)(px)?$/.exec(parte);
      if (!numero?.[1]) throw new Error(`Misura dell'ombra non valida: "${parte}"`);
      return Number(numero[1]);
    });
  if (misure.length < 2 || misure.length > 4) {
    throw new Error(`Ombra non valida: "${valore}"`);
  }
  const [offsetX = 0, offsetY = 0, blurRadius = 0, spreadDistance = 0] = misure;
  return { offsetX, offsetY, blurRadius, spreadDistance, color: colore[1] };
}

/** Colore come `#RRGGBB` o `rgba(r,g,b,a)`: l'unico formato ammesso nei token. */
export function coloreValido(valore: string): boolean {
  if (/^#[0-9A-F]{6}$/.test(valore)) return true;
  const rgba = /^rgba\((\d{1,3}),(\d{1,3}),(\d{1,3}),(0|1|0?\.\d+)\)$/.exec(valore);
  return rgba !== null && rgba.slice(1, 4).every((canale) => Number(canale) <= 255);
}

/** Rapporto di contrasto WCAG 2.1 tra due colori `#RRGGBB`. */
export function contrasto(primo: string, secondo: string): number {
  const luminanza = (colore: string) => {
    const canali = [1, 3, 5].map((inizio) => {
      const c = parseInt(colore.slice(inizio, inizio + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * canali[0] + 0.7152 * canali[1] + 0.0722 * canali[2];
  };
  const [chiaro, scuro] = [luminanza(primo), luminanza(secondo)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (chiaro + 0.05) / (scuro + 0.05);
}
