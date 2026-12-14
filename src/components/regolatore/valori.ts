// I conti dei campi con i passi del gestionale: ora del giorno e durata in minuti. Leggono quello
// che scrive una persona ("930", "9.30", "1h30") e lo riscrivono sempre nello stesso modo
// ("9:30", "1 h 30 min"). Solo numeri interi di minuti: niente date, niente fusi.

/** Minuti in un giorno: "24:00", la fine dell'ultima fascia possibile. */
export const minutiGiorno = 24 * 60;

/** Il valore dopo un tocco su "+" (1) o "−" (-1): il multiplo del passo vicino, dentro i limiti. */
export function aPasso(
  valore: number,
  passo: number,
  direzione: 1 | -1,
  minimo: number,
  massimo: number,
): number {
  // Un valore fuori passo (una durata di 42 minuti scritta nel database) va al multiplo più vicino
  // in quella direzione, non al multiplo successivo: da 42 con passo 5, "+" porta a 45 e "−" a 40.
  const sotto = Math.floor(valore / passo) * passo;
  const prossimo = direzione === 1 ? sotto + passo : valore % passo === 0 ? valore - passo : sotto;
  return Math.min(massimo, Math.max(minimo, prossimo));
}

/** Il multiplo del passo più vicino; a metà strada si sale (9:07 con passo 15 resta 9:00, 9:08 → 9:15). */
export function arrotonda(valore: number, passo: number): number {
  return Math.round(valore / passo) * passo;
}

/** "9:30", "0:15", "24:00". */
export function testoOra(minuti: number): string {
  const ore = Math.floor(minuti / 60);
  return `${ore}:${String(minuti % 60).padStart(2, '0')}`;
}

/**
 * Legge un'ora scritta a mano: "9", "09", "9:30", "9.30", "9,30", "930", "0930", "24", "24:00".
 * Restituisce i minuti dalla mezzanotte, oppure null se non è un'ora (25:00, 9:75, "nove").
 */
export function leggiOra(testo: string): number | null {
  const pulito = testo.trim();
  let ore: number;
  let minuti: number;
  const conSeparatore = /^(\d{1,2})[:.,](\d{2})$/.exec(pulito);
  const soloCifre = /^\d{1,4}$/.exec(pulito);
  if (conSeparatore) {
    ore = Number(conSeparatore[1]);
    minuti = Number(conSeparatore[2]);
  } else if (soloCifre) {
    // Fino a due cifre sono ore ("9", "14"); tre o quattro sono ore e minuti ("930", "1415").
    ore = pulito.length <= 2 ? Number(pulito) : Number(pulito.slice(0, -2));
    minuti = pulito.length <= 2 ? 0 : Number(pulito.slice(-2));
  } else {
    return null;
  }
  if (minuti > 59 || ore > 24 || (ore === 24 && minuti > 0)) return null;
  return ore * 60 + minuti;
}

/** "45 min", "1 h", "1 h 30 min". */
export function testoDurata(minuti: number): string {
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  if (ore === 0) return `${resto} min`;
  return resto === 0 ? `${ore} h` : `${ore} h ${resto} min`;
}

/** "45 minuti", "1 ora", "1 ora e 30 minuti": per lo screen reader. */
export function durataPerEsteso(minuti: number): string {
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  const parteOre = ore === 1 ? '1 ora' : `${ore} ore`;
  const parteMinuti = resto === 1 ? '1 minuto' : `${resto} minuti`;
  if (ore === 0) return parteMinuti;
  return resto === 0 ? parteOre : `${parteOre} e ${parteMinuti}`;
}

/**
 * Legge una durata scritta a mano: "45", "45 min", "45'", "1h", "1 h 30", "1h30m", "1:30",
 * "1 ora e 30". Un numero da solo sono minuti. Restituisce i minuti, oppure null.
 */
export function leggiDurata(testo: string): number | null {
  const pulito = testo.trim().toLowerCase().replace(/\s+/g, ' ');
  const minutiSoli = /^(\d{1,3}) ?(?:m|min|minuti|')?$/.exec(pulito);
  if (minutiSoli) return Number(minutiSoli[1]);
  const conDuePunti = /^(\d{1,2}):(\d{2})$/.exec(pulito);
  if (conDuePunti) {
    const minuti = Number(conDuePunti[2]);
    return minuti > 59 ? null : Number(conDuePunti[1]) * 60 + minuti;
  }
  const oreEMinuti = /^(\d{1,2}) ?(?:h|ora|ore)(?: ?e)?(?: ?(\d{1,2}) ?(?:m|min|minuti|')?)?$/.exec(
    pulito,
  );
  if (oreEMinuti) {
    const minuti = Number(oreEMinuti[2] ?? 0);
    return minuti > 59 ? null : Number(oreEMinuti[1]) * 60 + minuti;
  }
  return null;
}
