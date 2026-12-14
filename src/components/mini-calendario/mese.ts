// I conti del mini calendario: giorni di un mese in settimane da lunedì, mese prima e dopo,
// giorno come testo "AAAA-MM-GG". Solo date del calendario (anno, mese, giorno), senza ore né
// fusi: il giorno di oggi nel fuso del salone lo calcola chi usa il calendario.

export type DataCalendario = { anno: number; mese: number; giorno: number };
export type Mese = { anno: number; mese: number };

/** Le settimane del mese, da lunedì a domenica; `null` dove il giorno è di un altro mese. */
export function settimaneDelMese({ anno, mese }: Mese): (number | null)[][] {
  const giorni = new Date(Date.UTC(anno, mese, 0)).getUTCDate();
  const domenicaZero = new Date(Date.UTC(anno, mese - 1, 1)).getUTCDay();
  const vuotiPrima = (domenicaZero + 6) % 7;
  const celle: (number | null)[] = [
    ...Array.from({ length: vuotiPrima }, () => null),
    ...Array.from({ length: giorni }, (_, i) => i + 1),
  ];
  while (celle.length % 7 !== 0) celle.push(null);
  return Array.from({ length: celle.length / 7 }, (_, i) => celle.slice(i * 7, i * 7 + 7));
}

export function meseVicino({ anno, mese }: Mese, spostamento: number): Mese {
  const indice = anno * 12 + (mese - 1) + spostamento;
  return { anno: Math.floor(indice / 12), mese: (indice % 12) + 1 };
}

/** 1 = lunedì … 7 = domenica. */
export function giornoDellaSettimana({ anno, mese, giorno }: DataCalendario): number {
  const domenicaZero = new Date(Date.UTC(anno, mese - 1, giorno)).getUTCDay();
  return domenicaZero === 0 ? 7 : domenicaZero;
}

export function stessaData(a: DataCalendario | null, b: DataCalendario | null): boolean {
  return !!a && !!b && a.anno === b.anno && a.mese === b.mese && a.giorno === b.giorno;
}

/** "2026-12-10". */
export function testoData({ anno, mese, giorno }: DataCalendario): string {
  const due = (n: number) => String(n).padStart(2, '0');
  return `${String(anno).padStart(4, '0')}-${due(mese)}-${due(giorno)}`;
}

/**
 * Legge "AAAA-MM-GG" (per esempio il giorno nell'indirizzo dell'agenda). Tutto il resto, comprese
 * le date che non esistono (31 febbraio) e gli anni fuori da 2000 – 2100, vale `null`: chi apre
 * un indirizzo scritto a mano non manda al database una data assurda.
 */
export function leggiData(valore: unknown): DataCalendario | null {
  if (typeof valore !== 'string') return null;
  const parti = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valore);
  if (!parti) return null;
  const [anno, mese, giorno] = parti.slice(1).map(Number) as [number, number, number];
  if (anno < 2000 || anno > 2100 || mese < 1 || mese > 12 || giorno < 1) return null;
  if (giorno > new Date(Date.UTC(anno, mese, 0)).getUTCDate()) return null;
  return { anno, mese, giorno };
}

/** Negativo se `a` viene prima di `b`, zero se sono lo stesso giorno, positivo se dopo. */
export function confrontaDate(a: DataCalendario, b: DataCalendario): number {
  return Date.UTC(a.anno, a.mese - 1, a.giorno) - Date.UTC(b.anno, b.mese - 1, b.giorno);
}

/** Il giorno `n` giorni dopo (o prima, con `n` negativo), senza passare dalle ore: niente ora legale. */
export function aggiungiGiorni({ anno, mese, giorno }: DataCalendario, n: number): DataCalendario {
  const data = new Date(Date.UTC(anno, mese - 1, giorno + n));
  return { anno: data.getUTCFullYear(), mese: data.getUTCMonth() + 1, giorno: data.getUTCDate() };
}

/** Quanti giorni dal primo all'ultimo, compresi tutti e due: dal 10 all'11 sono 2. */
export function giorniCompresi(dal: DataCalendario, al: DataCalendario): number {
  return Math.round(confrontaDate(al, dal) / 86_400_000) + 1;
}
