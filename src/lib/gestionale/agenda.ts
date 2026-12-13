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
 * Il giorno del salone dell'inizio e dell'ultimo istante di un intervallo [inizio, fine). Si
 * calcola una volta sola, quando arriva la risposta: Intl è lento sui telefoni economici, e
 * filtrare una settimana di 500 appuntamenti giorno per giorno lo chiamerebbe migliaia di volte.
 */
function giorniToccati(inizio: Date, fine: Date, fuso: string) {
  return {
    giorno: dataLocale(inizio, fuso),
    ultimoGiorno: dataLocale(new Date(fine.getTime() - 1), fuso),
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

function appuntamento(v: unknown, fuso: string): AppuntamentoAgenda | null {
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
    ...giorniToccati(inizio, fine, fuso),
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

function chiusura(v: unknown, fuso: string): ChiusuraAgenda | null {
  const o = oggetto(v);
  const id = testo(o?.id);
  const inizio = istante(o?.inizio);
  const fine = istante(o?.fine);
  if (!o || !id || !inizio || !fine || fine <= inizio) return null;
  return {
    id,
    barbiereId: testo(o.barbiere_id),
    inizio,
    fine,
    ...giorniToccati(inizio, fine, fuso),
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

  const grezzi = o.appuntamenti;
  const appuntamenti = grezzi
    .map((v) => appuntamento(v, fuso))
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
      .map((v) => chiusura(v, fuso))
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
