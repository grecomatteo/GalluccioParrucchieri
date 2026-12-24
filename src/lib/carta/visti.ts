// Come si scrive sul dispositivo l'ultimo numero di timbri visto (memoria.ts, memoria.web.ts).
// Una chiave sola per tutti gli account: all'uscita si toglie senza sapere chi è uscito.
export const chiaveVisti = 'galluccio.carta.timbri-visti';

export function scriviVisti(idUtente: string, ricevuti: number): string {
  return JSON.stringify({ utente: idUtente, ricevuti });
}

/** null se non c'è, è rovinato o è di un altro account. */
export function leggiVisti(testo: string | null, idUtente: string): number | null {
  if (!testo) return null;
  try {
    const { utente, ricevuti } = (JSON.parse(testo) ?? {}) as Record<string, unknown>;
    if (utente !== idUtente) return null;
    return typeof ricevuti === 'number' && Number.isSafeInteger(ricevuti) ? ricevuti : null;
  } catch {
    return null;
  }
}
