// Orari liberi: li calcola il server (`orari_liberi`, `primi_posti_liberi`, migrazione 0020), che
// restituisce solo coppie barbiere e inizio. Qui si leggono e si raggruppano per giorno e per
// mattina/pomeriggio nel fuso del salone, mai in quello del telefono.
import { partiNelFuso, type PartiData } from '@/lib/salone/fuso';
import type { ClientSupabase } from '@/lib/supabase';

import { leggiIstante } from '@/lib/salone/appuntamento';

export type OrarioLibero = { barbiereId: string; inizio: Date };

/** Giorni per chiamata: il massimo che `orari_liberi` accetta. */
export const giorniPerBlocco = 14;

/** "Mattina" fino alle 13:00 locali esclusa (raggruppamento visivo, specifica "Regole di dominio"). */
export const oraPomeriggio = 13;

type Richiesta = {
  servizio: string;
  /** null = "Chiunque". */
  barbiere: string | null;
  /** Data locale del salone, AAAA-MM-GG; null = oggi secondo il server. */
  dal: string | null;
  giorni?: number;
  /** Appuntamento del cliente da non contare (spostamento). */
  ignora?: string | null;
};

function daRighe(righe: { barbiere_id: string; inizio: string }[] | null): OrarioLibero[] {
  const orari: OrarioLibero[] = [];
  for (const riga of righe ?? []) {
    const inizio = leggiIstante(riga.inizio);
    if (inizio && riga.barbiere_id) orari.push({ barbiereId: riga.barbiere_id, inizio });
  }
  return orari.sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
}

export async function leggiOrariLiberi(
  client: ClientSupabase,
  richiesta: Richiesta,
): Promise<OrarioLibero[]> {
  const { data, error } = await client.rpc('orari_liberi', {
    servizio: richiesta.servizio,
    ...(richiesta.barbiere ? { barbiere: richiesta.barbiere } : {}),
    ...(richiesta.dal ? { dal: richiesta.dal } : {}),
    giorni: richiesta.giorni ?? giorniPerBlocco,
    ...(richiesta.ignora ? { ignora: richiesta.ignora } : {}),
  });
  if (error) throw error;
  return daRighe(data);
}

/** Il primo posto libero di ogni barbiere (o di uno solo), in ordine di tempo. */
export async function leggiPrimiPostiLiberi(
  client: ClientSupabase,
  richiesta: Pick<Richiesta, 'servizio' | 'barbiere' | 'ignora'>,
): Promise<OrarioLibero[]> {
  const { data, error } = await client.rpc('primi_posti_liberi', {
    servizio: richiesta.servizio,
    ...(richiesta.barbiere ? { barbiere: richiesta.barbiere } : {}),
    ...(richiesta.ignora ? { ignora: richiesta.ignora } : {}),
  });
  if (error) throw error;
  return daRighe(data);
}

// --- Date del calendario del salone (AAAA-MM-GG), senza ore né fusi -------------------------

export function dataLocale(istante: Date, fuso: string): string {
  return chiaveGiorno(partiNelFuso(istante, fuso));
}

export function chiaveGiorno(p: Pick<PartiData, 'anno' | 'mese' | 'giorno'>): string {
  return `${p.anno}-${String(p.mese).padStart(2, '0')}-${String(p.giorno).padStart(2, '0')}`;
}

/** Somma giorni a una data del calendario (mezzogiorno UTC: nessun cambio d'ora di mezzo). */
export function aggiungiGiorni(data: string, giorni: number): string {
  const [a, m, g] = data.split('-').map(Number);
  const d = new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, (g ?? 1) + giorni, 12));
  return d.toISOString().slice(0, 10);
}

// --- Raggruppamento per la striscia dei giorni e la griglia degli orari --------------------

/** Un orario della griglia: con "Chiunque" più barbieri possono essere liberi allo stesso inizio. */
export type OrarioDelGiorno = {
  inizio: Date;
  /** Barbieri liberi a quell'ora, nell'ordine in cui il server li dà (poi ordinati dall'app). */
  barbieri: string[];
  ore: number;
  minuti: number;
};

export type GiornoLibero = {
  /** AAAA-MM-GG nel fuso del salone. */
  chiave: string;
  parti: PartiData;
  mattina: OrarioDelGiorno[];
  pomeriggio: OrarioDelGiorno[];
  /** Quanti orari diversi ha il giorno. */
  totale: number;
};

/**
 * Giorni con almeno un orario, in ordine; dentro ogni giorno gli orari divisi tra mattina e
 * pomeriggio. Orari ripetuti (blocchi sovrapposti) contano una volta. `ordineBarbieri` mette i
 * barbieri di ogni orario nell'ordine del salone: con "Chiunque" si prova prima il primo.
 */
export function raggruppaPerGiorno(
  orari: OrarioLibero[],
  fuso: string,
  ordineBarbieri: string[] = [],
): GiornoLibero[] {
  const posizione = (id: string) => {
    const i = ordineBarbieri.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const perIstante = new Map<number, { inizio: Date; barbieri: Set<string> }>();
  for (const o of orari) {
    const t = o.inizio.getTime();
    const voce = perIstante.get(t) ?? { inizio: o.inizio, barbieri: new Set<string>() };
    voce.barbieri.add(o.barbiereId);
    perIstante.set(t, voce);
  }
  const giorni = new Map<string, GiornoLibero>();
  for (const t of [...perIstante.keys()].sort((a, b) => a - b)) {
    const voce = perIstante.get(t);
    if (!voce) continue;
    const parti = partiNelFuso(voce.inizio, fuso);
    const chiave = chiaveGiorno(parti);
    const giorno = giorni.get(chiave) ?? { chiave, parti, mattina: [], pomeriggio: [], totale: 0 };
    const orario: OrarioDelGiorno = {
      inizio: voce.inizio,
      barbieri: [...voce.barbieri].sort((a, b) => posizione(a) - posizione(b)),
      ore: parti.ore,
      minuti: parti.minuti,
    };
    (parti.ore < oraPomeriggio ? giorno.mattina : giorno.pomeriggio).push(orario);
    giorno.totale += 1;
    giorni.set(chiave, giorno);
  }
  return [...giorni.values()];
}
