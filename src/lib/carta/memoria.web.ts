// Come memoria.ts, in localStorage. Con i dati dei siti bloccati il browser può negarlo.
import { chiaveVisti, leggiVisti, scriviVisti } from './visti';

export function timbriVisti(idUtente: string): number | null {
  try {
    return leggiVisti(window.localStorage.getItem(chiaveVisti), idUtente);
  } catch {
    return null;
  }
}

export function ricordaTimbriVisti(idUtente: string, ricevuti: number): void {
  try {
    window.localStorage.setItem(chiaveVisti, scriviVisti(idUtente, ricevuti));
  } catch {
    // vedi memoria.ts
  }
}

export function dimenticaTimbriVisti(): void {
  try {
    window.localStorage.removeItem(chiaveVisti);
  } catch {
    // vedi memoria.ts
  }
}
