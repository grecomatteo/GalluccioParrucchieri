// I testi delle notifiche push. Brevi, senza cognome, prezzo o telefono: si leggono anche sullo
// schermo bloccato (T2-01). Le date sono nel fuso del salone, mai in quello del server, e
// "oggi" e "domani" si calcolano al momento dell'invio.

export type TipoNotifica =
  | 'confermata'
  | 'spostata'
  | 'disdetta'
  | 'annullata_dal_salone'
  | 'promemoria_giorno_prima'
  | 'promemoria_ora_prima';

export const TIPI_NOTIFICA: readonly TipoNotifica[] = [
  'confermata',
  'spostata',
  'disdetta',
  'annullata_dal_salone',
  'promemoria_giorno_prima',
  'promemoria_ora_prima',
];

export type DatiTesto = {
  tipo: TipoNotifica;
  inizio: Date;
  servizio: string;
  barbiere: string;
  fusoOrario: string;
};

export type Testo = { titolo: string; corpo: string };

const GIORNO_MS = 86_400_000;

/** Anno, mese e giorno di un istante nel fuso indicato. */
function dataLocale(istante: Date, fuso: string) {
  const parti = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(istante);
  const valore = (tipo: string) => Number(parti.find((p) => p.type === tipo)?.value);
  return { anno: valore('year'), mese: valore('month'), giorno: valore('day') };
}

/** Giorni di calendario tra due date locali (0 = stesso giorno, 1 = il giorno dopo). */
function giorniDiDistanza(da: Date, a: Date, fuso: string): number {
  const x = dataLocale(da, fuso);
  const y = dataLocale(a, fuso);
  return Math.round(
    (Date.UTC(y.anno, y.mese - 1, y.giorno) - Date.UTC(x.anno, x.mese - 1, x.giorno)) / GIORNO_MS,
  );
}

/** "alle 17:30", "all'1:30" (all'una), "alle 9:05". */
export function allOra(istante: Date, fuso: string): string {
  const parti = new Intl.DateTimeFormat('it-IT', {
    timeZone: fuso,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(istante);
  const ora = Number(parti.find((p) => p.type === 'hour')?.value);
  const minuti = parti.find((p) => p.type === 'minute')?.value ?? '00';
  return `${ora === 1 ? "all'" : 'alle '}${ora}:${minuti}`;
}

/** "oggi", "domani", "lunedì 14 dicembre" o, in un altro anno, "lunedì 4 gennaio 2027". */
export function giorno(istante: Date, adesso: Date, fuso: string): string {
  const distanza = giorniDiDistanza(adesso, istante, fuso);
  if (distanza === 0) return 'oggi';
  if (distanza === 1) return 'domani';
  const stessoAnno = dataLocale(istante, fuso).anno === dataLocale(adesso, fuso).anno;
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: fuso,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(stessoAnno ? {} : { year: 'numeric' }),
  }).format(istante);
}

/** "domani alle 17:30". */
export function quando(istante: Date, adesso: Date, fuso: string): string {
  return `${giorno(istante, adesso, fuso)} ${allOra(istante, fuso)}`;
}

export function testoPush(d: DatiTesto, adesso: Date): Testo {
  const chi = `${d.servizio} con ${d.barbiere}`;
  const q = quando(d.inizio, adesso, d.fusoOrario);
  switch (d.tipo) {
    case 'confermata':
      return { titolo: 'Prenotazione confermata', corpo: `${chi}, ${q}.` };
    case 'spostata':
      return { titolo: 'Appuntamento spostato', corpo: `${chi}, ora è ${q}.` };
    case 'disdetta':
      return { titolo: 'Appuntamento disdetto', corpo: `Hai disdetto ${chi}, ${q}.` };
    case 'annullata_dal_salone':
      return {
        titolo: "Il salone ha annullato l'appuntamento",
        corpo: `${chi}, ${q}. Apri l'app per scegliere un altro orario.`,
      };
    case 'promemoria_giorno_prima':
    case 'promemoria_ora_prima':
      return {
        titolo: `Ci vediamo ${giorno(d.inizio, adesso, d.fusoOrario)}`,
        corpo: `${chi} ${allOra(d.inizio, d.fusoOrario)}.`,
      };
  }
}
