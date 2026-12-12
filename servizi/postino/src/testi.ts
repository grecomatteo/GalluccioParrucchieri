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

// ---------------------------------------------------------------------------------------------
// Email di servizio (PR 4b). Le leggono anche giorni dopo: la data è sempre completa, con l'anno.

export type Salone = { indirizzo: string | null; citta: string | null; telefono: string | null };

export type DatiEmail = DatiTesto & {
  salone: Salone;
  /** Nome del mittente (il salone), dalla configurazione del postino. */
  nomeSalone: string;
  /** Indirizzo del sito o dell'app, se configurato. */
  sito: string | null;
};

export type TestoEmail = {
  oggetto: string;
  /** Righe del testo, senza saluti e firma (li aggiunge chi impagina). */
  apertura: string;
  appuntamento: string;
  quando: string;
  chiusura: string;
};

/** "sabato 12 dicembre 2026 alle 17:30". */
export function dataCompleta(istante: Date, fuso: string): string {
  const giornoLungo = new Intl.DateTimeFormat('it-IT', {
    timeZone: fuso,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(istante);
  return `${giornoLungo} ${allOra(istante, fuso)}`;
}

export function testoEmail(d: DatiEmail, adesso: Date): TestoEmail {
  const appuntamento = `${d.servizio} con ${d.barbiere}`;
  const data = dataCompleta(d.inizio, d.fusoOrario);
  const breve = quando(d.inizio, adesso, d.fusoOrario);
  const app = d.sito ? `dall'app o da ${d.sito}` : "dall'app";
  switch (d.tipo) {
    case 'confermata':
      return {
        oggetto: `Prenotazione confermata: ${breve}`,
        apertura: 'la tua prenotazione è confermata.',
        appuntamento,
        quando: data,
        chiusura: `Per spostarla o disdirla vai ${app}. In allegato trovi l'evento da aggiungere al calendario.`,
      };
    case 'spostata':
      return {
        oggetto: `Appuntamento spostato: ${breve}`,
        apertura: 'il tuo appuntamento ha un nuovo orario.',
        appuntamento,
        quando: data,
        chiusura: `Se il nuovo orario non ti va bene, cambialo ${app}. In allegato trovi l'evento aggiornato per il calendario.`,
      };
    case 'disdetta':
      return {
        oggetto: 'Appuntamento disdetto',
        apertura: 'hai disdetto questo appuntamento.',
        appuntamento,
        quando: data,
        chiusura: `Quando vuoi, prenoti di nuovo ${app}.`,
      };
    case 'annullata_dal_salone':
      return {
        oggetto: 'Il salone ha annullato il tuo appuntamento',
        apertura: 'purtroppo dobbiamo annullare questo appuntamento. Ci scusiamo per il disagio.',
        appuntamento,
        quando: data,
        chiusura: `Scegli un altro orario ${app}, oppure chiamaci.`,
      };
    case 'promemoria_giorno_prima':
    case 'promemoria_ora_prima':
      // I promemoria arrivano solo sul telefono; se mai servisse, un testo sensato c'è.
      return {
        oggetto: `Ci vediamo ${giorno(d.inizio, adesso, d.fusoOrario)}`,
        apertura: 'ti ricordiamo il tuo appuntamento.',
        appuntamento,
        quando: data,
        chiusura: `Se hai un imprevisto, avvisaci ${app}.`,
      };
  }
}

/** Indirizzo del salone su una riga, o null se il gestionale non l'ha ancora inserito. */
export function indirizzoSalone(s: Salone): string | null {
  const parti = [s.indirizzo, s.citta].filter((p): p is string => Boolean(p?.trim()));
  return parti.length > 0 ? parti.join(', ') : null;
}
