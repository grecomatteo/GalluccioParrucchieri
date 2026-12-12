// Log del postino: una riga JSON per evento, su stdout (le raccoglie Docker).
// Mai email, token dei telefoni o testi dei messaggi: solo id, tipi, conteggi ed esiti. I testi
// degli errori che arrivano da fuori (Expo, Postgres) passano da pulisciErrore.

export type Livello = 'info' | 'avviso' | 'errore';
export type Campi = Record<string, string | number | boolean | null | undefined>;
export type Log = (livello: Livello, evento: string, campi?: Campi) => void;

/**
 * Toglie indirizzi email e token push da un testo e lo accorcia a 300 caratteri.
 * Stessa regola di private.pulisci_errore nel database (migrazione 0023).
 */
export function pulisciErrore(testo: unknown): string {
  const grezzo = testo instanceof Error ? testo.message : String(testo ?? '');
  return grezzo
    .replace(/[^\s@<>"']+@[^\s@<>"']+/g, '[email]')
    .replace(/Expo(nent)?PushToken\[[^\]]*\]/g, '[token]')
    .slice(0, 300);
}

export function creaLog(
  scrivi: (riga: string) => void = (r) => process.stdout.write(`${r}\n`),
): Log {
  return (livello, evento, campi = {}) => {
    const riga: Campi = { ora: new Date().toISOString(), livello, evento };
    for (const [chiave, valore] of Object.entries(campi)) {
      if (valore !== undefined) riga[chiave] = valore;
    }
    scrivi(JSON.stringify(riga));
  };
}

/** Log che non scrive niente (test). */
export const logMuto: Log = () => {};
