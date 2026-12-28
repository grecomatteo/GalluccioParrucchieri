// Orario del salone per la Home e il profilo: le fasce dei prossimi sette giorni (da
// `orari_salone`, periodi di orario compresi), raggruppate per giorno della settimana, dal lunedì
// alla domenica.
import { formattaOra, nomeGiorno, siglaGiorno, type Giorno } from './fuso';

export type RigaOrario = { giorno_settimana: number; inizio: string; fine: string };

export type GiornoOrario = {
  giorno: Giorno;
  /** "Lunedì". */
  nome: string;
  /** "Lun". */
  sigla: string;
  /** "9:00 – 13:00", in ordine; vuoto se il salone è chiuso. */
  fasce: string[];
  oggi: boolean;
};

const ORA = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;

/** "09:00:00" (tipo `time` di Postgres) → minuti dalla mezzanotte; null se non è un orario. */
export function minutiDaOra(testo: string): number | null {
  const parti = ORA.exec(testo);
  if (!parti) return null;
  const ore = Number(parti[1]);
  const minuti = Number(parti[2]);
  if (ore > 24 || minuti > 59 || (ore === 24 && minuti > 0)) return null;
  return ore * 60 + minuti;
}

function testoOra(minuti: number): string {
  return formattaOra(Math.floor(minuti / 60), minuti % 60);
}

/**
 * Sette giorni, dal lunedì. `oggi` è il giorno della settimana nel fuso del salone.
 * Righe con un giorno o un orario non validi si scartano invece di mostrare un orario sbagliato.
 */
export function settimanaOrari(righe: readonly RigaOrario[], oggi: Giorno): GiornoOrario[] {
  const perGiorno = new Map<number, { inizio: number; fine: number }[]>();
  for (const riga of righe) {
    const inizio = minutiDaOra(riga.inizio);
    const fine = minutiDaOra(riga.fine);
    const giorno = riga.giorno_settimana;
    if (inizio === null || fine === null || fine <= inizio) continue;
    if (!Number.isInteger(giorno) || giorno < 1 || giorno > 7) continue;
    const fasce = perGiorno.get(giorno) ?? [];
    fasce.push({ inizio, fine });
    perGiorno.set(giorno, fasce);
  }

  return ([1, 2, 3, 4, 5, 6, 7] as const).map((giorno) => ({
    giorno,
    nome: nomeGiorno(giorno),
    sigla: siglaGiorno(giorno),
    fasce: (perGiorno.get(giorno) ?? [])
      .sort((a, b) => a.inizio - b.inizio)
      .map((f) => `${testoOra(f.inizio)} – ${testoOra(f.fine)}`),
    oggi: giorno === oggi,
  }));
}

/** Giorni di fila con lo stesso orario, in una riga sola. */
export type GruppoOrario = Pick<GiornoOrario, 'giorno' | 'fasce' | 'oggi'> & {
  /** "Martedì – sabato", "Domenica". */
  nome: string;
};

/**
 * Unisce i giorni vicini con lo stesso orario: "Martedì – sabato" al posto di cinque righe uguali.
 * `oggi` è vero per il gruppo che lo contiene.
 */
export function raggruppaGiorni(settimana: readonly GiornoOrario[]): GruppoOrario[] {
  const gruppi: { primo: GiornoOrario; ultimo: GiornoOrario; oggi: boolean }[] = [];
  for (const g of settimana) {
    const prima = gruppi.at(-1);
    if (prima && prima.primo.fasce.join() === g.fasce.join()) {
      prima.ultimo = g;
      prima.oggi ||= g.oggi;
    } else gruppi.push({ primo: g, ultimo: g, oggi: g.oggi });
  }
  return gruppi.map(({ primo, ultimo, oggi }) => ({
    giorno: primo.giorno,
    fasce: primo.fasce,
    oggi,
    nome: primo === ultimo ? primo.nome : `${primo.nome} – ${ultimo.nome.toLowerCase()}`,
  }));
}

/** Vero se in tutta la settimana non c'è nemmeno una fascia: la Home dice "Orari non disponibili". */
export function senzaOrari(settimana: readonly GiornoOrario[]): boolean {
  return settimana.every((g) => g.fasce.length === 0);
}
