// L'agenda del salone, da `agenda_salone(dal, giorni, barbieri)` (migrazione 0030, nomi brevi
// dalla 0031): un solo JSON con barbieri, appuntamenti non annullati, fasce di lavoro, chiusure e
// il primo posto libero di oggi. Tutte le date si contano nel fuso del salone che arriva nella
// risposta, mai in quello del telefono: un barbiere in vacanza all'estero vede l'agenda come la
// vede chi è in negozio.
//
// Righe: la risposta è un valore solo, non un elenco, quindi il limite di 1000 righe di PostgREST
// (`max_rows`, regola R6 della revisione) non la taglia, anche con una settimana di 50 barbieri.
// Il server limita già la richiesta (al più 7 giorni e 50 barbieri).
import { minutiDaOra } from '@/lib/salone/orari';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { partiNelFuso } from '@/lib/salone/fuso';
import { aggiungiGiorni, chiaveGiorno, dataLocale } from '@/lib/prenotazione/orari';
import type { ClientSupabase } from '@/lib/supabase';
import type { Database } from '@/lib/database.types';

import type { RichiestaAgenda } from './chiavi';
import { rifiutoLocale } from './errori';

export type StatoAppuntamento = Database['public']['Enums']['stato_appuntamento'];
export type TipoCliente = 'app' | 'senza_app' | 'anonimo';

export type BarbiereAgenda = {
  id: string;
  nome: string;
  fotoPercorso: string | null;
  ordine: number;
  /** Falso per un barbiere disattivato che ha ancora appuntamenti nel periodo. */
  attivo: boolean;
};

export type AppuntamentoAgenda = {
  id: string;
  barbiereId: string;
  servizioId: string;
  servizio: string;
  inizio: Date;
  fine: Date;
  /** Giorno del salone dell'inizio e dell'ultimo minuto: diversi solo a cavallo della mezzanotte. */
  giorno: string;
  ultimoGiorno: string;
  /**
   * Ora dell'orologio del salone in minuti dalla mezzanotte di `giorno` (vedi `minutiNelGiorno`):
   * la griglia posiziona i blocchi senza chiamare Intl a ogni disegno.
   */
  minutoInizio: number;
  minutoFine: number;
  stato: StatoAppuntamento;
  /** "Luca B.": mai il cognome intero, il telefono o l'email (minimizzazione, T3-05). */
  cliente: string | null;
  tipoCliente: TipoCliente;
  /** Non sta tutto dentro una fascia di lavoro del suo barbiere. */
  fuoriOrario: boolean;
  /** L'appuntamento fisso a cui appartiene (dalla 0036), altrimenti null. */
  serieId: string | null;
};

/** Una fascia di lavoro di un giorno, in minuti dalla mezzanotte locale (fino a 1440 = 24:00). */
export type FasciaAgenda = {
  barbiereId: string;
  giorno: string;
  inizio: number;
  fine: number;
};

/** Una chiusura che tocca il periodo; `barbiereId` null = tutto il salone. Mai il motivo. */
export type ChiusuraAgenda = {
  id: string;
  barbiereId: string | null;
  inizio: Date;
  fine: Date;
  giorno: string;
  ultimoGiorno: string;
};

export type Agenda = {
  dal: string;
  giorni: number;
  /** Il fuso del salone (`impostazioni_salone.fuso_orario`). */
  fuso: string;
  barbieri: BarbiereAgenda[];
  /** In ordine di inizio. */
  appuntamenti: AppuntamentoAgenda[];
  fasce: FasciaAgenda[];
  chiusure: ChiusuraAgenda[];
  /** Il primo posto libero di oggi per barbiere; vuoto se il periodo non comprende oggi. */
  liberi: Map<string, Date>;
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const stati: readonly StatoAppuntamento[] = ['prenotato', 'svolto', 'annullato', 'mancato'];
const tipi: readonly TipoCliente[] = ['app', 'senza_app', 'anonimo'];

type Oggetto = Record<string, unknown>;

function oggetto(v: unknown): Oggetto | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;
}

function testo(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function istante(v: unknown): Date | null {
  return typeof v === 'string' ? leggiIstante(v) : null;
}

function elenco(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** Una data del calendario vera (niente 31 febbraio), AAAA-MM-GG. */
export function dataValida(v: unknown): v is string {
  if (typeof v !== 'string' || !DATA.test(v)) return false;
  const [a, m, g] = v.split('-').map(Number);
  const d = new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, g ?? 1));
  return d.getUTCFullYear() === a && d.getUTCMonth() + 1 === m && d.getUTCDate() === g;
}

/**
 * Le parti di un istante nel fuso del salone, ricordate per minuto durante una lettura: gli
 * appuntamenti cominciano e finiscono ogni 5 minuti, quindi una settimana piena ha poche decine
 * di istanti diversi. Intl è lento sui telefoni economici: senza, una settimana di 500
 * appuntamenti lo chiamerebbe migliaia di volte a ogni rilettura.
 */
type Calcolatore = (istante: Date) => { giorno: string; minuti: number };

function calcolatore(fuso: string): Calcolatore {
  const visti = new Map<number, { giorno: string; minuti: number }>();
  return (istante) => {
    const chiave = Math.floor(istante.getTime() / 60_000);
    let parti = visti.get(chiave);
    if (!parti) {
      const p = partiNelFuso(istante, fuso);
      parti = { giorno: chiaveGiorno(p), minuti: p.ore * 60 + p.minuti };
      visti.set(chiave, parti);
    }
    return parti;
  };
}

/** Giorno dell'inizio e dell'ultimo istante di [inizio, fine), e minuti dalla mezzanotte. */
function collocazione(inizio: Date, fine: Date, nel: Calcolatore) {
  const a = nel(inizio);
  const ultimo = nel(new Date(fine.getTime() - 1));
  const b = nel(fine);
  return {
    giorno: a.giorno,
    ultimoGiorno: ultimo.giorno,
    minutoInizio: a.minuti,
    minutoFine: b.minuti + giorniTra(a.giorno, b.giorno) * 1440,
  };
}

function tocca(x: { giorno: string; ultimoGiorno: string }, giorno: string): boolean {
  return x.giorno <= giorno && giorno <= x.ultimoGiorno;
}

function barbiere(v: unknown): BarbiereAgenda | null {
  const o = oggetto(v);
  const id = testo(o?.id);
  if (!o || !id) return null;
  return {
    id,
    nome: testo(o.nome)?.trim() || 'Barbiere',
    fotoPercorso: testo(o.foto_percorso),
    ordine: typeof o.ordine === 'number' ? o.ordine : 0,
    attivo: o.attivo !== false,
  };
}

function appuntamento(v: unknown, nel: Calcolatore): AppuntamentoAgenda | null {
  const o = oggetto(v);
  if (!o) return null;
  const id = testo(o.id);
  const barbiereId = testo(o.barbiere_id);
  const servizioId = testo(o.servizio_id);
  const inizio = istante(o.inizio);
  const fine = istante(o.fine);
  const stato = stati.find((s) => s === o.stato);
  // Una riga che non si legge si scarta: mai un blocco con un orario inventato.
  if (!id || !barbiereId || !servizioId || !inizio || !fine || fine <= inizio || !stato) {
    return null;
  }
  return {
    id,
    barbiereId,
    servizioId,
    servizio: testo(o.servizio)?.trim() || 'Servizio',
    inizio,
    fine,
    ...collocazione(inizio, fine, nel),
    stato,
    cliente: testo(o.cliente)?.trim() || null,
    tipoCliente: tipi.find((t) => t === o.tipo_cliente) ?? 'anonimo',
    fuoriOrario: o.fuori_orario === true,
    serieId: testo(o.serie_id),
  };
}

function fascia(v: unknown): FasciaAgenda | null {
  const o = oggetto(v);
  const barbiereId = testo(o?.barbiere_id);
  const giorno = o?.giorno;
  const inizio = typeof o?.inizio === 'string' ? minutiDaOra(o.inizio) : null;
  const fine = typeof o?.fine === 'string' ? minutiDaOra(o.fine) : null;
  if (!barbiereId || !dataValida(giorno) || inizio === null || fine === null || fine <= inizio) {
    return null;
  }
  return { barbiereId, giorno, inizio, fine };
}

function chiusura(v: unknown, nel: Calcolatore): ChiusuraAgenda | null {
  const o = oggetto(v);
  const id = testo(o?.id);
  const inizio = istante(o?.inizio);
  const fine = istante(o?.fine);
  if (!o || !id || !inizio || !fine || fine <= inizio) return null;
  const posto = collocazione(inizio, fine, nel);
  return {
    id,
    barbiereId: testo(o.barbiere_id),
    inizio,
    fine,
    giorno: posto.giorno,
    ultimoGiorno: posto.ultimoGiorno,
  };
}

/**
 * Il JSON di `agenda_salone` nei tipi dell'app. Una risposta senza fuso o senza le parti
 * principali è un guasto (errore, la schermata dà "Riprova"); una riga rovinata si scarta. Se
 * arrivano appuntamenti ma nessuno si legge è un guasto anche quello: mai un'agenda vuota per
 * sbaglio, che direbbe al barbiere che non ha clienti.
 */
export function daJsonAgenda(json: unknown): Agenda {
  const o = oggetto(json);
  const fuso = testo(o?.fuso_orario);
  if (!o || !fuso || !dataValida(o.dal) || !Array.isArray(o.appuntamenti)) {
    throw new Error('agenda_salone: risposta illeggibile');
  }
  // Un fuso che Intl non conosce: meglio l'errore adesso che orari sbagliati dopo.
  partiNelFuso(new Date(0), fuso);

  const nel = calcolatore(fuso);
  const grezzi = o.appuntamenti;
  const appuntamenti = grezzi
    .map((v) => appuntamento(v, nel))
    .filter((a): a is AppuntamentoAgenda => a !== null)
    .sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
  if (grezzi.length > 0 && appuntamenti.length === 0) {
    throw new Error('agenda_salone: appuntamenti illeggibili');
  }

  const liberi = new Map<string, Date>();
  for (const v of elenco(o.liberi)) {
    const l = oggetto(v);
    const id = testo(l?.barbiere_id);
    const inizio = istante(l?.inizio);
    if (id && inizio) liberi.set(id, inizio);
  }

  return {
    dal: o.dal,
    giorni: typeof o.giorni === 'number' ? o.giorni : 1,
    fuso,
    barbieri: elenco(o.barbieri)
      .map(barbiere)
      .filter((b): b is BarbiereAgenda => b !== null)
      .sort((a, b) => a.ordine - b.ordine),
    appuntamenti,
    fasce: elenco(o.fasce)
      .map(fascia)
      .filter((f): f is FasciaAgenda => f !== null),
    chiusure: elenco(o.chiusure)
      .map((v) => chiusura(v, nel))
      .filter((c): c is ChiusuraAgenda => c !== null),
    liberi,
  };
}

/** Giorni per lettura: il server ne accetta da 1 a 7. */
export const giorniMassimiAgenda = 7;
/** Barbieri nel filtro: il server ne accetta al più 50. */
export const barbieriMassimiAgenda = 50;

/**
 * Legge l'agenda. Una richiesta che il server rifiuterebbe (data impossibile da un indirizzo
 * scritto a mano, giorni fuori misura) si ferma qui con lo stesso codice, senza un viaggio in
 * rete.
 */
export async function leggiAgenda(client: ClientSupabase, r: RichiestaAgenda): Promise<Agenda> {
  const giorni = r.giorni ?? 1;
  const barbieri = r.barbieri ?? [];
  if (
    !dataValida(r.dal) ||
    !Number.isInteger(giorni) ||
    giorni < 1 ||
    giorni > giorniMassimiAgenda ||
    barbieri.length > barbieriMassimiAgenda
  ) {
    throw rifiutoLocale('parametri_non_validi', 'Richiesta non valida');
  }
  const { data, error } = await client.rpc('agenda_salone', {
    dal: r.dal,
    giorni,
    ...(barbieri.length > 0 ? { barbieri: [...barbieri] } : {}),
  });
  if (error) throw error;
  return daJsonAgenda(data);
}

// --- Giorni e ore nel calendario del salone ---------------------------------------------------

/** Il giorno del calendario del salone in cui cade un istante. */
export const giornoNelSalone = dataLocale;

/**
 * Minuti dell'orologio del salone dalla mezzanotte di `giorno`: 9:30 → 570. Un istante del giorno
 * dopo dà più di 1440, uno del giorno prima un numero negativo. È l'ora scritta sull'orologio,
 * non il tempo passato: il giorno del cambio dell'ora la griglia resta dalle 0:00 alle 24:00 e
 * un appuntamento alle 10:00 sta sulla riga delle 10, anche se quel giorno dura 23 o 25 ore.
 */
export function minutiNelGiorno(istante: Date, giorno: string, fuso: string): number {
  const p = partiNelFuso(istante, fuso);
  const suo = chiaveGiorno(p);
  const minuti = p.ore * 60 + p.minuti;
  if (suo === giorno) return minuti;
  return minuti + giorniTra(giorno, suo) * 1440;
}

function giorniTra(a: string, b: string): number {
  const utc = (d: string) => {
    const [anno, mese, g] = d.split('-').map(Number);
    return Date.UTC(anno ?? 0, (mese ?? 1) - 1, g ?? 1);
  };
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/** Gli appuntamenti che toccano un giorno (anche quelli a cavallo della mezzanotte). */
export function appuntamentiDelGiorno(agenda: Agenda, giorno: string): AppuntamentoAgenda[] {
  return agenda.appuntamenti.filter((a) => tocca(a, giorno));
}

export function fasceDelGiorno(agenda: Agenda, giorno: string): FasciaAgenda[] {
  return agenda.fasce.filter((f) => f.giorno === giorno);
}

/** Le chiusure che toccano un giorno: quelle di tutto il salone e quelle dei barbieri. */
export function chiusureDelGiorno(agenda: Agenda, giorno: string): ChiusuraAgenda[] {
  return agenda.chiusure.filter((c) => tocca(c, giorno));
}

/** I giorni di una lettura, in ordine: `dal`, `dal + 1`, … */
export function giorniDellAgenda(agenda: Pick<Agenda, 'dal' | 'giorni'>): string[] {
  return Array.from({ length: agenda.giorni }, (_, i) => aggiungiGiorni(agenda.dal, i));
}

// --- Rilettura senza ridisegni -----------------------------------------------------------

function stessoAppuntamento(a: AppuntamentoAgenda, b: AppuntamentoAgenda): boolean {
  return (
    a.id === b.id &&
    a.barbiereId === b.barbiereId &&
    a.servizioId === b.servizioId &&
    a.servizio === b.servizio &&
    a.inizio.getTime() === b.inizio.getTime() &&
    a.fine.getTime() === b.fine.getTime() &&
    a.giorno === b.giorno &&
    a.ultimoGiorno === b.ultimoGiorno &&
    a.minutoInizio === b.minutoInizio &&
    a.minutoFine === b.minutoFine &&
    a.stato === b.stato &&
    a.cliente === b.cliente &&
    a.tipoCliente === b.tipoCliente &&
    a.fuoriOrario === b.fuoriOrario &&
    a.serieId === b.serieId
  );
}

function stessiLiberi(a: Map<string, Date>, b: Map<string, Date>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, d] of a) if (b.get(id)?.getTime() !== d.getTime()) return false;
  return true;
}

/**
 * La lettura nuova che riusa gli oggetti di quella di prima dove non è cambiato niente
 * (`structuralSharing` di TanStack Query, che da solo non sa confrontare `Date` e `Map`). La
 * rilettura di ogni minuto dà di solito la stessa agenda: così restituisce proprio l'oggetto di
 * prima e nessuna schermata si ridisegna; se cambia un appuntamento, solo il suo blocco è un
 * oggetto nuovo (`React.memo` sugli altri regge).
 */
export function condividiAgenda(vecchia: unknown, nuova: Agenda): Agenda {
  const v = vecchia as Agenda | undefined;
  if (
    !v ||
    !Array.isArray(v.appuntamenti) ||
    v.dal !== nuova.dal ||
    v.giorni !== nuova.giorni ||
    v.fuso !== nuova.fuso
  ) {
    return nuova;
  }
  const perId = new Map(v.appuntamenti.map((a) => [a.id, a]));
  let stessi = v.appuntamenti.length === nuova.appuntamenti.length;
  const appuntamenti = nuova.appuntamenti.map((a, i) => {
    const prima = perId.get(a.id);
    const riusa = prima !== undefined && stessoAppuntamento(prima, a);
    if (!riusa || v.appuntamenti[i] !== prima) stessi = false;
    return riusa ? prima : a;
  });
  const json = (x: unknown) => JSON.stringify(x);
  const barbieri = json(v.barbieri) === json(nuova.barbieri) ? v.barbieri : nuova.barbieri;
  const fasce = json(v.fasce) === json(nuova.fasce) ? v.fasce : nuova.fasce;
  const chiusure = json(v.chiusure) === json(nuova.chiusure) ? v.chiusure : nuova.chiusure;
  const liberi = stessiLiberi(v.liberi, nuova.liberi) ? v.liberi : nuova.liberi;
  if (
    stessi &&
    barbieri === v.barbieri &&
    fasce === v.fasce &&
    chiusure === v.chiusure &&
    liberi === v.liberi
  ) {
    return v;
  }
  return {
    ...nuova,
    appuntamenti: stessi ? v.appuntamenti : appuntamenti,
    barbieri,
    fasce,
    chiusure,
    liberi,
  };
}
