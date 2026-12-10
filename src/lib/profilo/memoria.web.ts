// Sul sito "Non ora" sta in localStorage (vedi memoria.ts). Con i cookie bloccati il browser può
// negarlo: la card ricompare alla prossima visita.
const chiave = (idUtente: string) => `galluccio.profilo.compleanno-non-ora.${idUtente}`;

function archivio(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export async function nonOraRicordato(idUtente: string): Promise<boolean> {
  try {
    return archivio()?.getItem(chiave(idUtente)) === '1';
  } catch {
    return false;
  }
}

export async function ricordaNonOra(idUtente: string): Promise<void> {
  try {
    archivio()?.setItem(chiave(idUtente), '1');
  } catch {
    // vedi sopra
  }
}

export async function dimenticaNonOra(idUtente: string): Promise<void> {
  try {
    archivio()?.removeItem(chiave(idUtente));
  } catch {
    // vedi sopra
  }
}
