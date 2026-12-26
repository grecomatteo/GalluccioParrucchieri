// I numeri del salone (schermata 47, migrazione 0087): solo conteggi, mai importi. Qui i periodi
// (settimana, mese, anno come date del salone), la lettura di `numeri_salone` e i testi, tutti
// puri. I conti li fa il database; l'app calcola solo la quota dei non venuti e le differenze.
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { alleOra, nomeGiorno, nomeMese, partiNelFuso, type Giorno } from '@/lib/salone/fuso';
import type { ClientSupabase } from '@/lib/supabase';

import { dataValida } from './agenda';
import { rifiutoLocale } from './errori';
import { settimanaDi, titoloGiorno, titoloSettimana } from './giorni';

export type PeriodoNumeri = 'settimana' | 'mese' | 'anno';

export type TotaliNumeri = {
  /** Già iniziati e non annullati: più della somma di svolti, mancati e da confermare, se ce n'è uno in corso. */
  appuntamenti: number;
  svolti: number;
  mancati: number;
  daConfermare: number;
  clientiNuovi: number;
  carteCompletate: number;
  carteUsate: number;
};

export type VoceNumeri = { chiave: string; nome: string; valore: number };

export type NumeriSalone = {
  totali: TotaliNumeri;
  /** `null` se prima il salone non aveva ancora appuntamenti. */
  confronto: { da: string; finoA: string | null; totali: TotaliNumeri } | null;
  /** I sette giorni della settimana, o i dodici mesi nella vista anno. */
  nelTempo: { numero: number; valore: number }[];
  perBarbiere: VoceNumeri[];
  perServizio: VoceNumeri[];
  /** Il giorno del primo appuntamento del salone: più indietro non si va. */
  primoGiorno: string | null;
};

// --- Periodi ------------------------------------------------------------------------------

const due = (n: number) => String(n).padStart(2, '0');

/** Primo e ultimo giorno del periodo che contiene `giorno`, tutti e due compresi. */
export function confiniPeriodo(
  periodo: PeriodoNumeri,
  giorno: string,
): { dal: string; al: string } {
  const [anno = 0, mese = 1] = giorno.split('-').map(Number);
  if (periodo === 'settimana') {
    const giorni = settimanaDi(giorno);
    return { dal: giorni[0] ?? giorno, al: giorni[6] ?? giorno };
  }
  if (periodo === 'anno') return { dal: `${anno}-01-01`, al: `${anno}-12-31` };
  const dopo = mese === 12 ? `${anno + 1}-01-01` : `${anno}-${due(mese + 1)}-01`;
  return { dal: `${anno}-${due(mese)}-01`, al: aggiungiGiorni(dopo, -1) };
}

/** Un giorno del periodo prima (-1) o dopo (1). */
export function periodoVicino(periodo: PeriodoNumeri, giorno: string, verso: -1 | 1): string {
  const { dal, al } = confiniPeriodo(periodo, giorno);
  return confiniPeriodo(periodo, aggiungiGiorni(verso < 0 ? dal : al, verso)).dal;
}

/** "21 – 27 dicembre", "Dicembre 2026", "2026"; la settimana di un altro anno dice anche l'anno. */
export function titoloPeriodo(periodo: PeriodoNumeri, giorno: string, oggi: string): string {
  const anno = giorno.slice(0, 4);
  if (periodo === 'anno') return anno;
  if (periodo === 'mese') return `${conMaiuscola(nomeMese(Number(giorno.slice(5, 7))))} ${anno}`;
  const settimana = settimanaDi(giorno);
  const annoFine = (settimana[6] ?? giorno).slice(0, 4);
  return `${titoloSettimana(settimana)}${annoFine === oggi.slice(0, 4) ? '' : ` ${annoFine}`}`;
}

const conMaiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// --- Lettura ------------------------------------------------------------------------------

type Oggetto = Record<string, unknown>;
const oggetto = (v: unknown): Oggetto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
const conteggio = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;

/** Un conteggio che manca è un guasto: uno zero al suo posto sarebbe un numero falso. */
function obbligatorio(v: unknown): number {
  const n = conteggio(v);
  if (n === null) throw new Error('numeri_salone: conteggio illeggibile');
  return n;
}

function totali(v: unknown): TotaliNumeri {
  const t = oggetto(v);
  return {
    appuntamenti: obbligatorio(t?.appuntamenti),
    svolti: obbligatorio(t?.svolti),
    mancati: obbligatorio(t?.mancati),
    daConfermare: obbligatorio(t?.da_confermare),
    clientiNuovi: obbligatorio(t?.clienti_nuovi),
    carteCompletate: obbligatorio(t?.carte_completate),
    carteUsate: obbligatorio(t?.carte_usate),
  };
}

function voci(v: unknown, campoId: string, senzaNome: string): VoceNumeri[] {
  if (!Array.isArray(v)) throw new Error('numeri_salone: elenco illeggibile');
  return v.map((x, i) => {
    const o = oggetto(x);
    const id = o?.[campoId];
    const nome = o?.nome;
    return {
      chiave: typeof id === 'string' ? id : `senza-${i}`,
      nome: typeof nome === 'string' && nome.trim() ? nome.trim() : senzaNome,
      valore: obbligatorio(o?.appuntamenti),
    };
  });
}

export function daJsonNumeri(json: unknown): NumeriSalone {
  const o = oggetto(json);
  if (!o) throw new Error('numeri_salone: risposta illeggibile');
  const mesi = Array.isArray(o.per_mese);
  const tempo = mesi ? o.per_mese : o.per_giorno;
  if (!Array.isArray(tempo) || tempo.length !== (mesi ? 12 : 7)) {
    throw new Error('numeri_salone: giorni illeggibili');
  }
  const confronto = oggetto(o.confronto);
  if (confronto && !dataValida(confronto.da)) {
    throw new Error('numeri_salone: confronto illeggibile');
  }
  const finoA = confronto?.fino_a;
  return {
    totali: totali(o.totali),
    confronto: confronto
      ? {
          da: confronto.da as string,
          finoA: typeof finoA === 'string' && leggiIstante(finoA) ? finoA : null,
          totali: totali(confronto.totali),
        }
      : null,
    nelTempo: tempo.map((x) => {
      const t = oggetto(x);
      return {
        numero: obbligatorio(mesi ? t?.mese : t?.giorno_settimana),
        valore: obbligatorio(t?.appuntamenti),
      };
    }),
    perBarbiere: voci(o.per_barbiere, 'barbiere_id', 'Barbiere'),
    perServizio: voci(o.per_servizio, 'servizio_id', 'Altri'),
    primoGiorno: dataValida(o.primo_giorno) ? o.primo_giorno : null,
  };
}

export async function leggiNumeri(
  client: ClientSupabase,
  periodo: PeriodoNumeri,
  giorno: string,
): Promise<NumeriSalone> {
  if (!dataValida(giorno)) throw rifiutoLocale('parametri_non_validi', 'Richiesta non valida');
  const { data, error } = await client.rpc('numeri_salone', { periodo, giorno });
  if (error) throw error;
  return daJsonNumeri(data);
}

// --- Testi --------------------------------------------------------------------------------

/** "1.748": con il punto delle migliaia, come si scrive in italiano. */
export function testoNumero(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+$)/g, '.');
}

/** "12 in più", "3 in meno", "Come prima"; niente senza un periodo prima. */
export function testoDifferenza(adesso: number, prima: number | undefined): string | null {
  if (prima === undefined) return null;
  const d = adesso - prima;
  if (d === 0) return 'Come prima';
  return d > 0 ? `${testoNumero(d)} in più` : `${testoNumero(-d)} in meno`;
}

/** Sotto questi appuntamenti una percentuale inganna: si dice "2 su 14". */
const minimoPercentuale = 20;

/** La quota dei non venuti su quelli di cui si sa com'è andata. */
export function testoNonVenuti({ svolti, mancati }: TotaliNumeri): string | null {
  const base = svolti + mancati;
  if (base === 0) return null;
  if (base < minimoPercentuale) return `${mancati} su ${base}`;
  const quota = (mancati / base) * 100;
  if (quota > 0 && quota < 1) return 'Meno dell’1%';
  return `${Math.round(quota)}% su ${testoNumero(base)}`;
}

/** "a marzo", "ad aprile". */
const conA = (parola: string) => `${/^a/.test(parola) ? 'ad' : 'a'} ${parola}`;

/** Con che cosa si confronta, detto una volta sola sopra le tessere. */
export function testoConfronto(
  periodo: PeriodoNumeri,
  confronto: NumeriSalone['confronto'],
  oggi: string,
  fuso: string,
): string {
  if (!confronto) return 'Prima non c’erano ancora appuntamenti con cui confrontare.';
  const { da, finoA } = confronto;
  const nome =
    periodo === 'settimana'
      ? `alla settimana ${titoloPeriodo(periodo, da, oggi)}`
      : periodo === 'mese'
        ? `${conA(titoloPeriodo(periodo, da, oggi).toLowerCase())}`
        : `al ${titoloPeriodo(periodo, da, oggi)}`;
  if (!finoA) return `In confronto ${nome}.`;
  const p = partiNelFuso(new Date(finoA), fuso);
  const data = `${p.anno}-${due(p.mese)}-${due(p.giorno)}`;
  // Il 31 marzo si confronta con tutto febbraio: "fino al 1 marzo alle 0:00" confonderebbe.
  if (data > confiniPeriodo(periodo, da).al) return `In confronto ${nome}.`;
  const giorno = titoloGiorno(data).toLowerCase();
  return `In confronto ${nome}, fino a ${giorno} ${alleOra(p.ore, p.minuti)}.`;
}

/**
 * Nei primi tre mesi con l'app quasi tutti risultano nuovi: la schermata lo dice, anche quando si
 * riguarda più avanti uno di quei periodi.
 */
export function clientiNuoviGonfi(primoGiorno: string | null, dal: string): boolean {
  if (!primoGiorno) return false;
  const [anno = 0, mese = 1, giorno = 1] = primoGiorno.split('-').map(Number);
  const treMesiDopo = new Date(Date.UTC(anno, mese + 2, giorno)).toISOString().slice(0, 10);
  return dal < treMesiDopo;
}

/** "Martedì" e "Mar"; per la vista anno "Marzo" e "Mar". */
export function nomeNelTempo(
  periodo: PeriodoNumeri,
  numero: number,
): { esteso: string; breve: string } {
  const esteso = periodo === 'anno' ? conMaiuscola(nomeMese(numero)) : nomeGiorno(numero as Giorno);
  return { esteso, breve: esteso.slice(0, 3) };
}
