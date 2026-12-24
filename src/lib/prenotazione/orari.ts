// Orari liberi: li calcola il server (`orari_liberi`, `primi_posti_liberi`, migrazione 0020), che
// restituisce barbiere, inizio e (dalla 0040) fine: con la durata per barbiere la fine non si
// ricava più dal servizio. Qui si leggono e si raggruppano per giorno e per mattina/pomeriggio nel
// fuso del salone, mai in quello del telefono.
import { partiNelFuso, type PartiData } from '@/lib/salone/fuso';
import type { ClientSupabase } from '@/lib/supabase';

import { leggiIstante } from '@/lib/salone/appuntamento';

export type OrarioLibero = {
  barbiereId: string;
  inizio: Date;
  /** Fine con la durata di quel barbiere (0040); assente se il server non la dà. */
  fine?: Date;
};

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

function daRighe(righe: Riga[] | null): OrarioLibero[] {
  const orari: OrarioLibero[] = [];
  for (const riga of righe ?? []) {
    const inizio = leggiIstante(riga.inizio);
    if (!inizio || !riga.barbiere_id) continue;
    const fine = typeof riga.fine === 'string' ? leggiIstante(riga.fine) : null;
    orari.push(
      fine && fine > inizio
        ? { barbiereId: riga.barbiere_id, inizio, fine }
        : { barbiereId: riga.barbiere_id, inizio },
    );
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

type Riga = { barbiere_id: string; inizio: string; fine?: string | null };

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
  segnale?: AbortSignal,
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
    const lettura = client
      .rpc('orari_liberi', { ...base, ...(dal ? { dal } : {}), giorni })
      .order('inizio')
      .order('barbiere_id')
      .limit(righePerRichiesta);
    const { data, error } = await (segnale ? lettura.abortSignal(segnale) : lettura);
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
    righe.push(...risposta.slice(0, inizioUltimoGiorno(risposta, ultimo, giornoDi)));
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

/**
 * Dove comincia l'ultimo giorno di una risposta in ordine di inizio: si cerca dal fondo e il giorno
 * si calcola una volta per orario, non per riga. Contare il giorno vuol dire chiamare Intl, lento
 * sui telefoni Android economici: con 1000 righe erano 1000 chiamate per risposta piena, a ogni
 * rilettura di ogni minuto; così sono al più gli orari dell'ultimo giorno. Un orario illeggibile
 * in mezzo non ferma la ricerca: verrebbe scartato comunque (`daRighe`).
 */
function inizioUltimoGiorno(
  risposta: Riga[],
  ultimo: string,
  giornoDi: (r: Riga) => string | null,
): number {
  let taglio = risposta.length - 1;
  let inizioVisto = (risposta[taglio] as Riga).inizio;
  while (taglio > 0) {
    const riga = risposta[taglio - 1] as Riga;
    if (riga.inizio !== inizioVisto) {
      const giorno = giornoDi(riga);
      if (giorno !== null && giorno !== ultimo) break;
      inizioVisto = riga.inizio;
    }
    taglio -= 1;
  }
  return taglio;
}

/** Giorni da `a` a `b` (date AAAA-MM-GG del calendario). */
export function giorniTra(a: string, b: string): number {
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
  segnale?: AbortSignal,
): Promise<OrarioLibero[]> {
  const lettura = client.rpc('primi_posti_liberi', {
    servizio: richiesta.servizio,
    ...(richiesta.barbiere ? { barbiere: richiesta.barbiere } : {}),
    ...(richiesta.ignora ? { ignora: richiesta.ignora } : {}),
  });
  const { data, error } = await (segnale ? lettura.abortSignal(segnale) : lettura);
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
 * Data e ora nel fuso del salone, ricordate per istante. Con "Chiunque" e 60 giorni gli orari
 * distinti sono qualche migliaio, ognuno una chiamata a Intl (lenta sui telefoni Android
 * economici), e il passo 2 li raggruppa di nuovo a ogni rilettura di ogni minuto: gli istanti sono
 * quasi sempre gli stessi, e così si calcolano una volta. Le parti sono congelate perché condivise.
 * Oltre `massimoInMemoria` istanti per fuso la memoria riparte da zero.
 */
const partiRicordate = new Map<string, Map<number, PartiData>>();
const massimoInMemoria = 6000;

function partiInMemoria(istante: Date, fuso: string): PartiData {
  let delFuso = partiRicordate.get(fuso);
  if (!delFuso) {
    delFuso = new Map();
    partiRicordate.set(fuso, delFuso);
  }
  const t = istante.getTime();
  let parti = delFuso.get(t);
  if (!parti) {
    if (delFuso.size >= massimoInMemoria) delFuso.clear();
    parti = Object.freeze(partiNelFuso(istante, fuso));
    delFuso.set(t, parti);
  }
  return parti;
}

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
    const parti = partiInMemoria(voce.inizio, fuso);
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

/**
 * Le durate in minuti dei barbieri liberi a un inizio, dalle fini che dà il server: con la durata
 * per barbiere (0040) lo stesso servizio può durare 30 minuti con uno e 45 con un altro. Un
 * barbiere senza fine letta non c'è: chi la usa ripiega sulla durata del servizio.
 */
export function durateAllInizio(
  orari: Iterable<OrarioLibero>,
  inizio: Date,
): ReadonlyMap<string, number> {
  const t = inizio.getTime();
  const durate = new Map<string, number>();
  for (const o of orari) {
    if (o.fine && o.inizio.getTime() === t) {
      durate.set(o.barbiereId, Math.round((o.fine.getTime() - t) / 60_000));
    }
  }
  return durate;
}

/**
 * La durata da mostrare per una scelta: "45 min", o "30–45 min" con "Chiunque" se i barbieri liberi
 * a quell'ora hanno durate diverse (il barbiere lo assegna la prenotazione). Spazio unificatore e
 * trattino legato: non va mai a capo a metà.
 */
export function testoDurata(
  barbieri: readonly string[],
  durate: ReadonlyMap<string, number>,
  ripiego: number,
): string {
  if (barbieri.length === 0) return `${ripiego} min`;
  const minuti = barbieri.map((b) => durate.get(b) ?? ripiego);
  const min = Math.min(...minuti);
  const max = Math.max(...minuti);
  return min === max ? `${min} min` : `${min}–⁠${max} min`;
}
