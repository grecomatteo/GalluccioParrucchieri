// Il prossimo appuntamento del cliente, per la card oro della Home: il primo `prenotato` che non
// è ancora finito. Se nel frattempo il barbiere o il servizio sono stati disattivati la RLS li
// nasconde al cliente: i nomi mancano e la card usa un testo di ripiego, mai un vuoto.
import { formattaOra, partiNelFuso, siglaGiorno } from './fuso';

export type ProssimoAppuntamento = {
  id: string;
  inizio: Date;
  fine: Date;
  servizio: string | null;
  barbiere: string | null;
  prezzoCentesimi: number;
};

// Un estremo di tstzrange come lo scrive Postgres: "2026-12-11 16:30:00+00" (anche con
// frazioni di secondo, "T" al posto dello spazio, fuso con o senza minuti).
const ISTANTE =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?)(Z|[+-]\d{2}(?::?\d{2})?)$/;

export function leggiIstante(testo: string): Date | null {
  const parti = ISTANTE.exec(testo.trim().replace(/^"|"$/g, ''));
  if (!parti) return null;
  let fuso = parti[3] ?? 'Z';
  if (fuso !== 'Z') {
    const cifre = fuso.slice(1).replace(':', '');
    fuso = `${fuso[0]}${cifre.slice(0, 2)}:${cifre.slice(2, 4) || '00'}`;
  }
  // Al più i millesimi: Date non legge i microsecondi ovunque.
  const ora = (parti[2] ?? '').replace(/(\.\d{3})\d+$/, '$1');
  const data = new Date(`${parti[1]}T${ora}${fuso}`);
  return Number.isNaN(data.getTime()) ? null : data;
}

/** `["2026-12-11 16:30:00+00","2026-12-11 17:00:00+00")` → inizio e fine; null se non si legge. */
export function leggiPeriodo(periodo: unknown): { inizio: Date; fine: Date } | null {
  if (typeof periodo !== 'string') return null;
  const parti = /^[[(]\s*("?[^",]+"?)\s*,\s*("?[^",]+"?)\s*[\])]$/.exec(periodo.trim());
  if (!parti?.[1] || !parti[2]) return null;
  const inizio = leggiIstante(parti[1]);
  const fine = leggiIstante(parti[2]);
  if (!inizio || !fine || fine <= inizio) return null;
  return { inizio, fine };
}

export type RigaAppuntamento = {
  id: string;
  periodo: unknown;
  prezzo_centesimi: number;
  servizi: { nome: string } | null;
  barbieri: { nome: string } | null;
};

export function daRigaAppuntamento(riga: RigaAppuntamento): ProssimoAppuntamento | null {
  const periodo = leggiPeriodo(riga.periodo);
  if (!periodo) return null;
  return {
    id: riga.id,
    ...periodo,
    servizio: riga.servizi?.nome?.trim() || null,
    barbiere: riga.barbieri?.nome?.trim() || null,
    prezzoCentesimi: riga.prezzo_centesimi,
  };
}

/** "Gio 10 - 17:30" nel fuso del salone (il Titolo lo mette in maiuscolo). */
export function quandoAppuntamento(app: ProssimoAppuntamento, fuso: string): string {
  const p = partiNelFuso(app.inizio, fuso);
  return `${siglaGiorno(p.giornoSettimana)} ${p.giorno} - ${formattaOra(p.ore, p.minuti)}`;
}

/** "Sfumatura con Luigi"; senza nomi un ripiego, mai un vuoto. */
export function cosaAppuntamento(app: ProssimoAppuntamento): string {
  const servizio = app.servizio ?? 'Il tuo appuntamento';
  return app.barbiere ? `${servizio} con ${app.barbiere}` : servizio;
}

/** "28€" per il numero grande in trasparenza; senza decimali se sono zero. */
export function prezzoBreve(centesimi: number): string | undefined {
  if (!Number.isFinite(centesimi) || centesimi <= 0) return undefined;
  const euro = centesimi / 100;
  const testo = Number.isInteger(euro) ? String(euro) : euro.toFixed(2).replace('.', ',');
  return `${testo}€`;
}
