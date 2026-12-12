// Sul sito la versione vista sta in localStorage (vedi memoria.ts). Con i cookie bloccati il browser
// può negarlo: si rivede la versione completa. È un dato tecnico, non serve un consenso.
const chiave = 'galluccio.avvio.versione-vista';

function archivio(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function leggiVersioneVista(): string | null {
  try {
    return archivio()?.getItem(chiave) ?? null;
  } catch {
    return null;
  }
}

export function ricordaVersioneVista(versione: string): void {
  try {
    archivio()?.setItem(chiave, versione);
  } catch {
    // vedi sopra
  }
}
