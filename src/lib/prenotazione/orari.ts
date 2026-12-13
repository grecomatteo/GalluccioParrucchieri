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
  /** Fuso del salone: serve a riconoscere i giorni quando una risposta arriva tagliata. */
  fuso: string;
};

function daRighe(righe: { barbiere_id: string; inizio: string }[] | null): OrarioLibero[] {
  const orari: OrarioLibero[] = [];
  for (const riga of righe ?? []) {
    const inizio = leggiIstante(riga.inizio);
    if (inizio && riga.barbiere_id) orari.push({ barbiereId: riga.barbiere_id, inizio });
  }
  return orari.sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
}

/**
 * Righe che il server dà al massimo per richiesta: `max_rows` di PostgREST, uguale in locale
 * (`supabase/config.jsonc`) e sulla VPS (`PGRST_DB_MAX_ROWS` in `infra/compose.yml`). Oltre, il
 * server taglia senza errore: con "Chiunque" un blocco di 14 giorni ne ha quasi il doppio, e i
 * giorni in fondo sparivano (report di prova 0.2.0, P15). Un test controlla che i tre valori
 * restino uguali.
 */
export const righePerRichiesta = 1000;

type Riga = { barbiere_id: string; inizio: string };

/**
 * Orari liberi di un blocco di giorni. Se il server restituisce una risposta piena (forse
 * tagliata), si tengono i giorni completi, si scarta l'ultimo giorno (forse a metà) e lo si
 * richiede da capo insieme ai giorni dopo, con `dal` e `giorni`: la funzione calcola solo quelli,
 * e ogni giorno arriva sempre da una sola risposta, anche se nel frattempo qualcuno prenota o
 * scatta la mezzanotte. Di solito basta una richiesta; con "Chiunque" e quattro barbieri due, la
 * seconda per metà blocco.
 */
export async function leggiOrariLiberi(
  client: ClientSupabase,
  richiesta: Richiesta,
): Promise<OrarioLibero[]> {
  const base = {
    servizio: richiesta.servizio,
    ...(richiesta.barbiere ? { barbiere: richiesta.barbiere } : {}),
    ...(richiesta.ignora ? { ignora: richiesta.ignora } : {}),
  };
  const righe: Riga[] = [];
  let dal = richiesta.dal;
  let giorni = richiesta.giorni ?? giorniPerBlocco;
  for (;;) {
    const { data, error } = await client
      .rpc('orari_liberi', { ...base, ...(dal ? { dal } : {}), giorni })
      .order('inizio')
      .order('barbiere_id')
      .limit(righePerRichiesta);
    if (error) throw error;
    const risposta = (data ?? []) as Riga[];
    if (risposta.length < righePerRichiesta) {
      righe.push(...risposta);
      break;
    }
    // Piena: l'ultimo giorno può essere a metà. Il giorno si conta nel fuso del salone.
    const giornoDi = (r: Riga) => {
      const istante = leggiIstante(r.inizio);
      return istante ? dataLocale(istante, richiesta.fuso) : null;
    };
    const primo = giornoDi(risposta[0] as Riga);
    const ultimo = giornoDi(risposta[risposta.length - 1] as Riga);
    if (!primo || !ultimo) throw new Error('orari_liberi: orario illeggibile');
    if (ultimo === primo) {
      // Un giorno solo con più di `righePerRichiesta` orari: non dovrebbe mai succedere (servono
      // più di 20 barbieri). Meglio un errore che un calendario a metà senza dirlo.
      throw new Error('orari_liberi: troppi orari in un giorno');
    }
    righe.push(...risposta.filter((r) => giornoDi(r) !== ultimo));
    // I giorni rimasti del blocco, contati dal primo giorno letto: con `dal` vuoto il server parte
    // dal suo oggi, che il telefono non conosce, e si leggono tanti giorni in più quanti ne
    // passano fra quell'oggi e il primo giorno con orari (sera tardi, chiusure). È innocuo: il
    // server si ferma ai giorni prenotabili e i doppioni con il blocco dopo li toglie
    // `orariDellePagine`.
    giorni -= giorniTra(dal ?? primo, ultimo);
    dal = ultimo;
    // Solo se il fuso dato non è quello del server: meglio un errore che un blocco rifiutato,
    // che il chiamante prenderebbe per la fine del calendario.
    if (giorni < 1 || giorni > giorniPerBlocco) {
      throw new Error('orari_liberi: giorni fuori dal blocco');
    }
  }
  return daRighe(righe);
}

/** Giorni da `a` a `b` (date AAAA-MM-GG del calendario). */
function giorniTra(a: string, b: string): number {
  const utc = (d: string) => {
    const [anno, mese, giorno] = d.split('-').map(Number);
    return Date.UTC(anno ?? 0, (mese ?? 1) - 1, giorno ?? 1);
  };
  return Math.round((utc(b) - utc(a)) / 86_400_000);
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
