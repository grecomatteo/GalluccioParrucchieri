// Lettura prudente delle risposte in JSON del database (lavori, vetrina, Home): un valore che non è
// quello atteso diventa `null`, e chi legge salta la riga.
export type VoceFiltro = { id: string; nome: string };

export const oggettoDa = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export const testoDa = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

/** Un numero maggiore di zero (misure, prezzi, quantità). */
export const positivoDa = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;

export function vociFiltro(v: unknown): VoceFiltro[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const r = oggettoDa(x);
    const id = testoDa(r?.id);
    const nome = testoDa(r?.nome);
    return id && nome ? [{ id, nome }] : [];
  });
}
