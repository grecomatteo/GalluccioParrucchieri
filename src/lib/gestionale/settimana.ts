// Orari del salone dal gestionale (schermata 38): la settimana tipo del salone e di ogni barbiere,
// i periodi, i testi delle righe ("Martedì – venerdì · 9:00 – 13:00 · 15:00 – 19:30") e il
// salvataggio con `salva_orario` (migrazione 0037). Le ore viaggiano in minuti dalla mezzanotte,
// da 0 a 1440 (24:00, la fine di un turno che arriva a mezzanotte).
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { testoOra } from '@/components/regolatore/valori';
import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import {
  dataPerEsteso,
  formattaOra,
  nomeGiorno,
  nomeMese,
  partiNelFuso,
  type Giorno,
} from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale, type ErroreSalone } from './errori';
import { oggiNelSalone } from './giorni';
import { segnaEsitoLettura, soloLettura } from './operazioni';

export const giorniSettimana: readonly Giorno[] = [1, 2, 3, 4, 5, 6, 7];

/** Una fascia di lavoro: giorno da 1 (lunedì) a 7, inizio e fine in minuti (fine fino a 1440). */
export type Fascia = { giorno: Giorno; inizio: number; fine: number };

export type Periodo = {
  id: string;
  /** Vuoto: un periodo del salone. */
  barbiereId: string | null;
  nome: string;
  /** AAAA-MM-GG, primo giorno. */
  dal: string;
  /** AAAA-MM-GG, ultimo giorno compreso. */
  al: string;
  fasce: Fascia[];
};

/** Di chi è un orario: il salone (`null`) o un barbiere. */
export type Chi = string | null;

export type OrariDelSalone = {
  /** I barbieri attivi, nell'ordine del salone. */
  barbieri: { id: string; nome: string }[];
  /** La settimana tipo di base, per `chiave(chi)`. */
  basi: Record<string, Fascia[]>;
  /** I periodi in corso o futuri, dal primo che comincia. */
  periodi: Periodo[];
  /** Oggi nel fuso del salone (AAAA-MM-GG), per i testi. */
  oggi: string | null;
  /** Il fuso del salone, per le ore degli appuntamenti fuori orario. */
  fuso: string | null;
};

/** La chiave di `basi`: "salone" o l'id del barbiere. */
export function chiave(chi: Chi): string {
  return chi ?? 'salone';
}

// ---------------------------------------------------------------------------------------------
// Lettura

/** "09:00:00" → 540; "24:00:00" → 1440; null se non è un'ora. */
export function minutiDa(ora: string): number | null {
  const parti = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(ora.trim());
  if (!parti) return null;
  const minuti = Number(parti[1]) * 60 + Number(parti[2]);
  return Number(parti[2]) < 60 && minuti <= 1440 ? minuti : null;
}

/** Un `daterange` di Postgres ("[2026-12-01,2027-01-01)") in date comprese; null se non si legge. */
export function leggiValidita(validita: unknown): { dal: string; al: string } | null {
  if (typeof validita !== 'string') return null;
  const parti = /^([[(])(\d{4}-\d{2}-\d{2}),(\d{4}-\d{2}-\d{2})([\])])$/.exec(validita.trim());
  if (!parti) return null;
  const sposta = (data: string, giorni: number) => {
    const d = new Date(`${data}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + giorni);
    return d.toISOString().slice(0, 10);
  };
  const dal = parti[1] === '[' ? (parti[2] as string) : sposta(parti[2] as string, 1);
  const al = parti[4] === ']' ? (parti[3] as string) : sposta(parti[3] as string, -1);
  return dal <= al ? { dal, al } : null;
}

function inOrdine(fasce: Fascia[]): Fascia[] {
  return fasce.sort((a, b) => a.giorno - b.giorno || a.inizio - b.inizio);
}

/**
 * Barbieri, orari e periodi in quattro letture parallele. Un periodo che non si vede (di un altro
 * barbiere, per chi è barbiere: RLS) lascia fasce senza periodo noto, che si scartano; una riga
 * che non si legge si scarta, mai un orario inventato.
 */
export async function leggiOrariDelSalone(client: ClientSupabase): Promise<OrariDelSalone> {
  const [barbieri, fasce, periodi, salone] = await Promise.all([
    client.from('barbieri').select('id, nome, attivo').order('ordine').order('nome'),
    client
      .from('orari_settimanali')
      .select('barbiere_id, periodo_id, giorno_settimana, inizio, fine'),
    client.from('periodi_orario').select('id, barbiere_id, nome, validita'),
    client.from('impostazioni_salone').select('fuso_orario').maybeSingle(),
  ]);
  for (const r of [barbieri, fasce, periodi, salone]) if (r.error) throw r.error;
  const oggi = salone.data?.fuso_orario ? oggiNelSalone(salone.data.fuso_orario) : null;

  const basi: Record<string, Fascia[]> = {};
  const perPeriodo = new Map<string, Fascia[]>();
  for (const f of fasce.data ?? []) {
    const inizio = minutiDa(f.inizio);
    const fine = minutiDa(f.fine);
    const giorno = f.giorno_settimana;
    if (inizio === null || fine === null || giorno < 1 || giorno > 7) continue;
    const fascia: Fascia = { giorno: giorno as Giorno, inizio, fine };
    if (f.periodo_id) {
      const elenco = perPeriodo.get(f.periodo_id) ?? [];
      elenco.push(fascia);
      perPeriodo.set(f.periodo_id, elenco);
    } else {
      (basi[chiave(f.barbiere_id)] ??= []).push(fascia);
    }
  }
  for (const k of Object.keys(basi)) inOrdine(basi[k] as Fascia[]);

  const elencoPeriodi: Periodo[] = [];
  for (const p of periodi.data ?? []) {
    const date = leggiValidita(p.validita);
    if (!date) continue;
    // Finiti: non contano più (la pulizia notturna li toglie dopo 12 mesi).
    if (oggi && date.al < oggi) continue;
    elencoPeriodi.push({
      id: p.id,
      barbiereId: p.barbiere_id,
      nome: p.nome.trim(),
      ...date,
      fasce: inOrdine(perPeriodo.get(p.id) ?? []),
    });
  }
  elencoPeriodi.sort((a, b) => a.dal.localeCompare(b.dal) || a.nome.localeCompare(b.nome));

  return {
    barbieri: (barbieri.data ?? [])
      .filter((b) => b.attivo)
      .map((b) => ({ id: b.id, nome: b.nome.trim() })),
    basi,
    periodi: elencoPeriodi,
    oggi,
    fuso: salone.data?.fuso_orario ?? null,
  };
}

// ---------------------------------------------------------------------------------------------
// Testi

/** "9:00 – 13:00 · 15:00 – 19:30". */
export function testoFasce(fasce: readonly Fascia[]): string {
  return fasce.map((f) => `${testoOra(f.inizio)} – ${testoOra(f.fine)}`).join(' · ');
}

export type RigaSettimana = { giorni: string; orario: string | null };

/**
 * La settimana in righe: i giorni di fila con lo stesso orario si uniscono ("Martedì – venerdì");
 * un giorno senza fasce ha `orario` vuoto (chiuso o riposo, lo scrive la schermata).
 */
export function righeSettimana(fasce: readonly Fascia[]): RigaSettimana[] {
  const perGiorno = giorniSettimana.map((g) => testoFasce(fasce.filter((f) => f.giorno === g)));
  const righe: RigaSettimana[] = [];
  let da = 0;
  for (let i = 1; i <= 7; i += 1) {
    if (i < 7 && perGiorno[i] === perGiorno[da]) continue;
    const primo = nomeGiorno(giorniSettimana[da] as Giorno);
    const ultimo = nomeGiorno(giorniSettimana[i - 1] as Giorno);
    righe.push({
      giorni: da === i - 1 ? primo : `${primo} – ${ultimo.toLowerCase()}`,
      orario: perGiorno[da] || null,
    });
    da = i;
  }
  return righe;
}

/**
 * "1 – 31 dicembre", "28 novembre – 6 gennaio"; l'anno solo se non è quello di `oggi`
 * ("24 dicembre – 6 gennaio 2027", "1 – 31 dicembre 2027"), così due Natali non si confondono.
 */
export function testoDate(dal: string, al: string, oggi: string | null): string {
  const [, m1, g1] = dal.split('-').map(Number);
  const [a2, m2, g2] = al.split('-').map(Number);
  const anno = oggi && a2 !== Number(oggi.slice(0, 4)) ? ` ${a2}` : '';
  if (dal === al) return `${g1} ${nomeMese(m1 ?? 0)}${anno}`;
  if (m1 === m2 && dal.slice(0, 4) === al.slice(0, 4))
    return `${g1} – ${g2} ${nomeMese(m2 ?? 0)}${anno}`;
  return `${g1} ${nomeMese(m1 ?? 0)} – ${g2} ${nomeMese(m2 ?? 0)}${anno}`;
}

// ---------------------------------------------------------------------------------------------
// Controlli e salvataggio

export type ErroreGiorno = 'fasce_non_valide' | 'fasce_sovrapposte';

export const testiErroreGiorno: Record<ErroreGiorno, string> = {
  fasce_non_valide: 'Ogni fascia deve finire dopo l’inizio.',
  fasce_sovrapposte:
    'Due fasce si accavallano: la seconda deve cominciare quando la prima finisce, o dopo.',
};

/** Gli stessi controlli del database, giorno per giorno (toccarsi va bene: 9–13 e 13–19). */
export function controllaSettimana(
  fasce: readonly Fascia[],
): Partial<Record<Giorno, ErroreGiorno>> {
  const errori: Partial<Record<Giorno, ErroreGiorno>> = {};
  for (const g of giorniSettimana) {
    const delGiorno = fasce.filter((f) => f.giorno === g).sort((a, b) => a.inizio - b.inizio);
    if (delGiorno.some((f) => f.fine <= f.inizio || f.inizio < 0 || f.fine > 1440)) {
      errori[g] = 'fasce_non_valide';
    } else if (delGiorno.some((f, i) => i > 0 && f.inizio < (delGiorno[i - 1] as Fascia).fine)) {
      errori[g] = 'fasce_sovrapposte';
    }
  }
  return errori;
}

/** Il formato della 0037: `[{"giorno": 1, "inizio": "09:00", "fine": "13:00"}]`. */
export function fasceDaInviare(fasce: readonly Fascia[]) {
  const hhmm = (m: number) => testoOra(m).padStart(5, '0');
  return [...fasce]
    .sort((a, b) => a.giorno - b.giorno || a.inizio - b.inizio)
    .map((f) => ({ giorno: f.giorno, inizio: hhmm(f.inizio), fine: hhmm(f.fine) }));
}

/** Sostituisce tutta la settimana tipo di base; restituisce quanti appuntamenti lascia fuori. */
export async function salvaOrario(
  client: ClientSupabase,
  chi: Chi,
  fasce: readonly Fascia[],
  conferma: boolean,
): Promise<number> {
  const { data, error } = await client.rpc('salva_orario', {
    // Vuoti: il salone e l'orario di base (i tipi generati non conoscono gli argomenti vuoti).
    barbiere: chi as string,
    periodo: null as unknown as string,
    fasce: fasceDaInviare(fasce),
    conferma,
  });
  if (error) throw error;
  return data ?? 0;
}

/** Al massimo 60 caratteri, come `periodi_orario.nome`. */
export const lunghezzaNomePeriodo = 60;

/**
 * Il nome di un periodo, pulito; o il testo dell'errore. Vuoto non va: nell'elenco un periodo
 * senza nome non si riconosce (il database lo ammette, l'app no).
 */
export function controllaNomePeriodo(nome: string): { nome: string } | { errore: string } {
  const pulito = nome.trim().replace(/\s+/g, ' ');
  if (!pulito) return { errore: 'Dai un nome al periodo, per esempio Natale.' };
  if (pulito.length > lunghezzaNomePeriodo)
    return { errore: `Al massimo ${lunghezzaNomePeriodo} caratteri.` };
  return { nome: pulito };
}

export type PeriodoDaSalvare = {
  /** Vuoto: un periodo nuovo. */
  periodo: string | null;
  chi: Chi;
  nome: string;
  dal: string;
  al: string;
  fasce: readonly Fascia[];
};

type EsitoPeriodo = { id: string; lasciatiFuori: number };

function esitoPeriodo(data: unknown): EsitoPeriodo {
  const d = (data ?? {}) as { id?: unknown; lasciati_fuori?: unknown };
  return {
    id: typeof d.id === 'string' ? d.id : '',
    lasciatiFuori: typeof d.lasciati_fuori === 'number' ? d.lasciati_fuori : 0,
  };
}

/** Crea o cambia un periodo (nome, date comprese, settimana) in una transazione (`salva_periodo`). */
export async function salvaPeriodo(
  client: ClientSupabase,
  p: PeriodoDaSalvare,
  conferma: boolean,
): Promise<EsitoPeriodo> {
  const { data, error } = await client.rpc('salva_periodo', {
    // Vuoti: un periodo nuovo e il salone (i tipi generati non conoscono gli argomenti vuoti).
    periodo: p.periodo as string,
    barbiere: p.chi as string,
    nome: p.nome,
    dal: p.dal,
    al: p.al,
    fasce: fasceDaInviare(p.fasce),
    conferma,
  });
  if (error) throw error;
  return esitoPeriodo(data);
}

/** "Ripeti l'anno prossimo": la copia con le date di un anno dopo (`ripeti_periodo`). */
export async function ripetiPeriodo(
  client: ClientSupabase,
  periodo: string,
  conferma: boolean,
): Promise<EsitoPeriodo> {
  const { data, error } = await client.rpc('ripeti_periodo', { periodo, conferma });
  if (error) throw error;
  return esitoPeriodo(data);
}

/** Toglie un periodo: nei suoi giorni torna l'orario base (`elimina_periodo`). */
export async function eliminaPeriodo(
  client: ClientSupabase,
  periodo: string,
  conferma: boolean,
): Promise<number> {
  const { data, error } = await client.rpc('elimina_periodo', { periodo, conferma });
  if (error) throw error;
  return data ?? 0;
}

/**
 * Cosa fa il modulo dopo un errore: `giorno` (l'errore va sul giorno indicato dal database),
 * `conferma` (il cambio lascia fuori `quanti` appuntamenti: si chiede), le altre come in tutto il
 * gestionale.
 */
export type ErroreOrario =
  | { azione: 'giorno'; giorno: Giorno; codice: ErroreGiorno }
  | { azione: 'conferma'; quanti: number; codice: 'lascia_fuori' }
  | (Omit<ErroreSalone, 'azione'> & { azione: 'ruolo' | 'accesso' | 'rete' | 'date' | 'generico' });

export function erroreOrario(errore: unknown): ErroreOrario {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown; details?: unknown };
  const hint = e.code === 'P0001' && typeof e.hint === 'string' ? e.hint : null;
  if (hint === 'lascia_fuori') {
    const quanti = Number(e.details);
    return { azione: 'conferma', quanti: Number.isFinite(quanti) ? quanti : 1, codice: hint };
  }
  if (hint === 'fasce_non_valide' || hint === 'fasce_sovrapposte') {
    const giorno = Number(e.details);
    if (giorno >= 1 && giorno <= 7)
      return { azione: 'giorno', giorno: giorno as Giorno, codice: hint };
  }
  // I rifiuti dei periodi (migrazione 0037), con parole degli orari e non dell'agenda.
  if (hint === 'periodo_non_valido') {
    return {
      azione: 'date',
      titolo: 'Date non valide',
      testo: 'Un periodo dura al massimo un anno e finisce dopo che comincia.',
      codice: hint,
    };
  }
  if (hint === 'periodo_esistente') {
    return {
      azione: 'generico',
      titolo: 'C’è già il periodo dell’anno prossimo',
      testo: 'Lo trovi nell’elenco dei periodi.',
      codice: hint,
    };
  }
  if (hint === 'non_trovato' || hint === 'parametri_non_validi') {
    return {
      azione: 'generico',
      titolo: 'Qualcuno ha appena cambiato gli orari',
      testo: 'Torna agli orari per vedere quelli di adesso.',
      codice: hint,
    };
  }
  const generico = erroreDelSalone(errore);
  switch (generico.azione) {
    case 'rete':
      return {
        ...generico,
        azione: 'rete',
        testo: 'Senza rete gli orari si possono solo guardare. Salva quando torna la connessione.',
      };
    case 'ruolo':
    case 'accesso':
      return { ...generico, azione: generico.azione };
    default:
      return { ...generico, azione: 'generico' };
  }
}

/** Il testo dell'avviso sotto il modulo per un errore senza un posto suo (giorno, conferma). */
export function testoErroreOrario(
  e: Exclude<ErroreOrario, { azione: 'giorno' } | { azione: 'conferma' }>,
): string {
  return e.azione === 'rete' ? e.testo : `${e.titolo}. ${e.testo}`;
}

/** "1 appuntamento resta fuori", "3 appuntamenti restano fuori". */
export function testoLasciatiFuori(quanti: number): string {
  return quanti === 1
    ? '1 appuntamento resta fuori dal nuovo orario'
    : `${quanti} appuntamenti restano fuori dal nuovo orario`;
}

// ---------------------------------------------------------------------------------------------
// Con TanStack Query

export function useOrariDelSalone() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.orariSalone(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiOrariDelSalone(supabase());
        segnaEsitoLettura(null);
        return dati;
      } catch (errore) {
        segnaEsitoLettura(errore);
        if ((errore as { code?: unknown } | null)?.code === '42501' && idUtente) {
          void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
        }
        throw errore;
      }
    },
    enabled: idUtente !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

/** Dopo un orario nuovo cambiano l'agenda (fasce, fuori orario), gli orari liberi e la prenotazione. */
function rileggiDopoOrari(client: QueryClient, idUtente: string, errore: unknown) {
  void client.invalidateQueries({ queryKey: chiaviGestionale.tutto(idUtente) });
  void client.invalidateQueries({ queryKey: ['salone'] });
  void client.invalidateQueries({ queryKey: ['prenotazione'] });
  if ((errore as { code?: unknown } | null)?.code === '42501') {
    void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
  }
}

/**
 * Un cambio di orari: senza rete si ferma subito; dopo, si rilegge tutto quello che dipende dagli
 * orari, salvo dopo la domanda di conferma (`lascia_fuori`), che non ha cambiato niente.
 */
function useCambioOrari<A, R>(cambia: (client: ClientSupabase, argomenti: A) => Promise<R>) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (argomenti: A) => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      return cambia(supabase(), argomenti);
    },
    onSettled: (_r, errore) => {
      if (erroreOrario(errore).azione === 'conferma') return;
      if (idUtente) rileggiDopoOrari(client, idUtente, errore ?? null);
    },
  });
}

export function useSalvaOrario() {
  return useCambioOrari((c, a: { chi: Chi; fasce: Fascia[]; conferma: boolean }) =>
    salvaOrario(c, a.chi, a.fasce, a.conferma),
  );
}

export function useSalvaPeriodo() {
  return useCambioOrari((c, a: { periodo: PeriodoDaSalvare; conferma: boolean }) =>
    salvaPeriodo(c, a.periodo, a.conferma),
  );
}

export function useRipetiPeriodo() {
  return useCambioOrari((c, a: { id: string; conferma: boolean }) =>
    ripetiPeriodo(c, a.id, a.conferma),
  );
}

export function useEliminaPeriodo() {
  return useCambioOrari((c, a: { id: string; conferma: boolean }) =>
    eliminaPeriodo(c, a.id, a.conferma),
  );
}

// ---------------------------------------------------------------------------------------------
// Scelte della schermata

export type Scelta = { chi: Chi; nome: string };

/**
 * Le pillole: "Salone" e i barbieri attivi. Il barbiere vede il salone e sé stesso: i periodi
 * degli altri non li legge (RLS), e un orario base senza i suoi periodi direbbe il falso.
 */
export function scelteOrari(
  barbieri: OrariDelSalone['barbieri'],
  ruolo: { proprietario: boolean; barbiereId: string | null },
): Scelta[] {
  const visibili = ruolo.proprietario
    ? barbieri
    : barbieri.filter((b) => b.id === ruolo.barbiereId);
  return [{ chi: null, nome: 'Salone' }, ...visibili.map((b) => ({ chi: b.id, nome: b.nome }))];
}

/** Al massimo tante fasce in un giorno (il database ne accetta 70 in tutta la settimana). */
export const fasceMassimeAlGiorno = 6;

/**
 * La fascia che "Aggiungi una fascia" propone dopo quelle del giorno: un'ora dopo l'ultima, lunga
 * fino a quattro ore e mai oltre la mezzanotte; null se non c'è più posto. Un giorno vuoto
 * prende `modello` (le fasce di un altro giorno, già scelte da chi chiama), o una mattina.
 */
export function fasceDaAggiungere(
  delGiorno: readonly { inizio: number; fine: number }[],
  modello: readonly { inizio: number; fine: number }[] = [],
): { inizio: number; fine: number }[] | null {
  if (delGiorno.length >= fasceMassimeAlGiorno) return null;
  if (delGiorno.length === 0) {
    return modello.length > 0
      ? modello.map((f) => ({ inizio: f.inizio, fine: f.fine }))
      : [{ inizio: 9 * 60, fine: 13 * 60 }];
  }
  const ultima = Math.max(...delGiorno.map((f) => f.fine));
  const inizio = Math.min(ultima + 60, 1440 - 15);
  if (inizio < ultima) return null;
  return [{ inizio, fine: Math.min(inizio + 4 * 60, 1440) }];
}

// ---------------------------------------------------------------------------------------------
// Fuori orario (schermata 38, in cima finché ce n'è uno)

/** Un appuntamento futuro finito fuori dall'orario del suo barbiere, non ancora tenuto. */
export type FuoriOrario = {
  id: string;
  barbiereId: string;
  /** Istanti ISO. */
  inizio: string;
  fine: string;
  /** Segnato dal salone (non prenotato dal cliente nell'app). */
  dalSalone: boolean;
};

/** Quanti se ne mostrano: di solito pochi; se sono di più, si sistemano i primi e arrivano gli altri. */
export const fuoriOrarioMostrati = 100;

/** I prossimi 366 giorni, in ordine di inizio; `altri` se ce ne sono più di quelli mostrati. */
export async function leggiFuoriOrario(
  client: ClientSupabase,
): Promise<{ righe: FuoriOrario[]; altri: boolean }> {
  const { data, error } = await client.rpc('appuntamenti_fuori_orario', {
    giorni: 366,
    quanti: fuoriOrarioMostrati + 1,
  });
  if (error) throw error;
  const righe = (data ?? [])
    .filter((r) => r.appuntamento_id && r.barbiere_id && r.inizio && r.fine)
    .map((r) => ({
      id: r.appuntamento_id,
      barbiereId: r.barbiere_id,
      inizio: r.inizio,
      fine: r.fine,
      dalSalone: r.dal_salone === true,
    }));
  return { righe: righe.slice(0, fuoriOrarioMostrati), altri: righe.length > fuoriOrarioMostrati };
}

/** "Tieni": l'appuntamento resta com'è e sparisce dall'elenco (`tieni_fuori_orario`). */
export async function tieniFuoriOrario(client: ClientSupabase, id: string): Promise<void> {
  const { error } = await client.rpc('tieni_fuori_orario', { appuntamento_id: id });
  if (error) throw error;
}

/** "Giovedì 18 dicembre" e "19:30 – 20:00" nel fuso del salone, e il giorno (AAAA-MM-GG) per l'agenda. */
export function testoFuoriOrario(
  r: FuoriOrario,
  fuso: string,
): { data: string; ore: string; giorno: string } {
  const inizio = partiNelFuso(new Date(r.inizio), fuso);
  const fine = partiNelFuso(new Date(r.fine), fuso);
  const due = (n: number) => String(n).padStart(2, '0');
  return {
    data: dataPerEsteso(inizio),
    ore: `${formattaOra(inizio.ore, inizio.minuti)} – ${formattaOra(fine.ore, fine.minuti)}`,
    giorno: `${inizio.anno}-${due(inizio.mese)}-${due(inizio.giorno)}`,
  };
}

export function useFuoriOrario() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.fuoriOrario(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiFuoriOrario(supabase());
        segnaEsitoLettura(null);
        return dati;
      } catch (errore) {
        segnaEsitoLettura(errore);
        if ((errore as { code?: unknown } | null)?.code === '42501' && idUtente) {
          void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
        }
        throw errore;
      }
    },
    enabled: idUtente !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

/** "Tieni": cambia l'appuntamento (non più fuori orario per l'agenda) e l'elenco. */
export function useTieniFuoriOrario() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (id: string) => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      return tieniFuoriOrario(supabase(), id);
    },
    onSettled: (_r, errore) => {
      if (!idUtente) return;
      void client.invalidateQueries({ queryKey: chiaviGestionale.tutto(idUtente) });
      if ((errore as { code?: unknown } | null)?.code === '42501') {
        void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
      }
    },
  });
}
