// Date e ore nel fuso del salone (`impostazioni_salone.fuso_orario`), non in quello del telefono:
// un cliente in viaggio vede gli orari del salone come li legge chi è in negozio.
// Si usano solo le parti numeriche di Intl (anno, mese, giorno, ore, minuti): i nomi dei giorni li
// scrive l'app, così Node nei test e Hermes sul telefono danno lo stesso risultato.

export type Giorno = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type PartiData = {
  anno: number;
  /** 1 – 12. */
  mese: number;
  giorno: number;
  ore: number;
  minuti: number;
  /** 1 = lunedì … 7 = domenica, come `orari_settimanali.giorno_settimana`. */
  giornoSettimana: Giorno;
};

const formati = new Map<string, Intl.DateTimeFormat>();

function formato(fuso: string): Intl.DateTimeFormat {
  let f = formati.get(fuso);
  if (!f) {
    // Un fuso sconosciuto fa fallire qui (RangeError): il database li controlla già, ma se
    // succedesse la sezione mostra l'errore, non un orario sbagliato.
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: fuso,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    });
    formati.set(fuso, f);
  }
  return f;
}

export function partiNelFuso(istante: Date, fuso: string): PartiData {
  const valori: Record<string, number> = {};
  for (const parte of formato(fuso).formatToParts(istante)) {
    if (parte.type !== 'literal') valori[parte.type] = Number(parte.value);
  }
  const anno = valori.year ?? NaN;
  const mese = valori.month ?? NaN;
  const giorno = valori.day ?? NaN;
  // Alcuni motori scrivono la mezzanotte come 24 anche con h23.
  const ore = (valori.hour ?? NaN) % 24;
  const minuti = valori.minute ?? NaN;
  if ([anno, mese, giorno, ore, minuti].some(Number.isNaN)) {
    throw new Error(`Data non leggibile nel fuso ${fuso}`);
  }
  // Il giorno della settimana dalla data del calendario, non dal nome scritto da Intl.
  const domenicaZero = new Date(Date.UTC(anno, mese - 1, giorno)).getUTCDay();
  const giornoSettimana = (domenicaZero === 0 ? 7 : domenicaZero) as Giorno;
  return { anno, mese, giorno, ore, minuti, giornoSettimana };
}

/** Lo stesso giorno del calendario nel fuso del salone. */
export function stessoGiorno(a: PartiData, b: PartiData): boolean {
  return a.anno === b.anno && a.mese === b.mese && a.giorno === b.giorno;
}

const nomiGiorni = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const nomiMesi = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

export function nomeGiorno(giorno: Giorno): string {
  return nomiGiorni[giorno - 1] ?? '';
}

/** Tre lettere: "Lun", "Mar", … (DESIGN.md e specifica, "Regole di dominio"). */
export function siglaGiorno(giorno: Giorno): string {
  return nomeGiorno(giorno).slice(0, 3);
}

export function nomeMese(mese: number): string {
  return nomiMesi[mese - 1] ?? '';
}

/** "dic": le prime tre lettere del mese. */
export const siglaMese = (mese: number) => nomeMese(mese).slice(0, 3);

/** "Dicembre": per i nomi di giorni e mesi all'inizio di una riga. */
export const conMaiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "9:00", "17:30": 24 ore, ore senza zero davanti. */
export function formattaOra(ore: number, minuti: number): string {
  return `${ore}:${String(minuti).padStart(2, '0')}`;
}

/** "alle 17:30", "alle 8:30", "alle 11:00", ma "all'1:00": con le ore solo l'una è singolare. */
export function alleOra(ore: number, minuti: number): string {
  return `${ore === 1 ? 'all’' : 'alle '}${formattaOra(ore, minuti)}`;
}

/** "Mercoledì 9 dicembre": la data sopra il saluto della Home. */
export function dataPerEsteso(parti: PartiData): string {
  return `${nomeGiorno(parti.giornoSettimana)} ${parti.giorno} ${nomeMese(parti.mese)}`;
}
