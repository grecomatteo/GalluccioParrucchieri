// Chiusure e assenze dal gestionale (schermate 38, 41 e 42; migrazioni 0035, 0042 e 0047): elenco
// (per il barbiere senza motivo né conteggi), anteprima di una chiusura nuova, chiusura con avviso
// ai clienti (`chiudi_e_annulla`, una transazione), riepilogo di chi è stato avvisato, riapertura
// e festività proposte per l'anno dopo. Le ore viaggiano come istanti; i giorni come AAAA-MM-GG
// nel calendario del salone. Guida: docs/guida/gestionale.md, "Chiusure e assenze".
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  hashKey,
} from '@tanstack/react-query';

import { problemaDiRete } from '@/lib/accesso/errori';
import { riprovaSeServe } from '@/lib/appuntamenti';
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { chiaviRuolo } from '@/lib/ruolo';
import { nomeMese, partiNelFuso, siglaGiorno } from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { rifiutoLocale } from './errori';
import { giornoNelSalone } from './giorni';
import { istanteNelFuso } from './nuovo';
import { segnaEsitoLettura, soloLettura } from './operazioni';

// ---------------------------------------------------------------------------------------------
// Tipi e lettura delle risposte

/** I conteggi degli avvisi, come nel riepilogo (schermata 42). */
export type ConteggiChiusura = {
  /** Messaggio partito, o in partenza in tempo. */
  avvisati: number;
  /** Hanno un appuntamento nuovo preso dopo la chiusura. */
  riprenotato: number;
  /** Senza app, avviso non partito, o non riprenotato dopo 24 ore. */
  daChiamare: number;
  /** Account eliminato dopo la chiusura: nessuno da chiamare. */
  anonimi: number;
};

export type Chiusura = {
  id: string;
  /** Vuoto: tutto il salone. */
  barbiereId: string | null;
  inizio: Date;
  fine: Date;
  /** Solo per il proprietario (al barbiere arriva vuoto). */
  motivo: string | null;
  /** Solo per il proprietario (0047). */
  conteggi: ConteggiChiusura | null;
};

function oggetto(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function istante(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function numero(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function testo(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function leggiConteggi(v: unknown): ConteggiChiusura | null {
  const o = oggetto(v);
  if (!o) return null;
  return {
    avvisati: numero(o.avvisati),
    riprenotato: numero(o.riprenotato),
    daChiamare: numero(o.da_chiamare),
    anonimi: numero(o.anonimi),
  };
}

/** Le chiusure da `chiusure_salone`; le righe illeggibili si saltano (mai un'eccezione a schermo). */
export function leggiRigheChiusure(dati: unknown): Chiusura[] {
  if (!Array.isArray(dati)) return [];
  const righe: Chiusura[] = [];
  for (const r of dati) {
    const o = oggetto(r);
    const id = testo(o?.id);
    const inizio = istante(o?.inizio);
    const fine = istante(o?.fine);
    if (!o || !id || !inizio || !fine) continue;
    righe.push({
      id,
      barbiereId: testo(o.barbiere_id),
      inizio,
      fine,
      motivo: testo(o.motivo),
      conteggi: leggiConteggi(o.conteggi),
    });
  }
  return righe;
}

/** Le chiusure che toccano i giorni da `dal` ad `al` compresi (al massimo 400 giorni). */
export async function leggiChiusure(
  client: ClientSupabase,
  dal: string,
  al: string,
): Promise<Chiusura[]> {
  const { data, error } = await client.rpc('chiusure_salone', { dal, al });
  if (error) throw error;
  return leggiRigheChiusure(data);
}

/** Come arriva l'avviso a un cliente coinvolto (anteprima, migrazione 0042). */
export type AvvisoAnteprima = 'notifica' | 'email' | 'email_domani' | 'nessuno';

export type AppuntamentoCoinvolto = {
  id: string;
  barbiereId: string;
  barbiere: string;
  inizio: Date;
  servizio: string;
  /** Nome breve ("Anna R."). */
  cliente: string;
  conApp: boolean;
  avviso: AvvisoAnteprima;
};

export type AnteprimaChiusura = {
  appuntamenti: AppuntamentoCoinvolto[];
  totale: number;
  senzaApp: number;
  /** Email che partono oggi e quelle che il tetto del giorno rimanda a domani mattina. */
  emailOggi: number;
  emailDomani: number;
  /** Senza nessun avviso in tempo: da chiamare. */
  daChiamare: number;
};

const avvisiNoti: readonly AvvisoAnteprima[] = ['notifica', 'email', 'email_domani', 'nessuno'];

export function leggiRispostaAnteprima(dati: unknown): AnteprimaChiusura {
  const o = oggetto(dati) ?? {};
  const appuntamenti: AppuntamentoCoinvolto[] = [];
  for (const r of Array.isArray(o.appuntamenti) ? o.appuntamenti : []) {
    const a = oggetto(r);
    const id = testo(a?.id);
    const inizio = istante(a?.inizio);
    if (!a || !id || !inizio) continue;
    const avviso = avvisiNoti.find((x) => x === a.avviso) ?? 'nessuno';
    appuntamenti.push({
      id,
      barbiereId: testo(a.barbiere_id) ?? '',
      barbiere: testo(a.barbiere) ?? '',
      inizio,
      servizio: testo(a.servizio) ?? '',
      cliente: testo(a.cliente) ?? 'Cliente',
      conApp: a.con_app === true,
      avviso,
    });
  }
  return {
    appuntamenti,
    totale: numero(o.totale),
    senzaApp: numero(o.senza_app),
    emailOggi: numero(o.email_oggi),
    emailDomani: numero(o.email_domani),
    daChiamare: numero(o.da_chiamare),
  };
}

/** Una chiusura da creare: di un barbiere (o del salone, `null`) tra due istanti. */
export type ChiusuraDaCreare = {
  barbiere: string | null;
  inizio: Date;
  fine: Date;
  motivo?: string;
};

export async function leggiAnteprima(
  client: ClientSupabase,
  c: ChiusuraDaCreare,
  segnale?: AbortSignal,
): Promise<AnteprimaChiusura> {
  let richiesta = client.rpc('anteprima_chiusura', {
    barbiere_id: c.barbiere as string,
    inizio: c.inizio.toISOString(),
    fine: c.fine.toISOString(),
  });
  if (segnale) richiesta = richiesta.abortSignal(segnale);
  const { data, error } = await richiesta;
  if (error) throw error;
  return leggiRispostaAnteprima(data);
}

/** Il motivo: facoltativo, al massimo 200 caratteri (`chiusure.motivo`). */
export const lunghezzaMotivo = 200;

/** Il giorno (AAAA-MM-GG, in UTC) di un istante spostato di `giorni`: basta per un intervallo largo. */
function giornoUtc(d: Date, giorni: number): string {
  return new Date(d.getTime() + giorni * 86_400_000).toISOString().slice(0, 10);
}

/**
 * L'id di una chiusura uguale a `c` (stesso barbiere o salone, stesso inizio e stessa fine), se
 * c'è già. Serve dopo una risposta persa: la richiesta può essere arrivata al server e la
 * chiusura essere stata fatta anche se l'app ha visto solo l'errore di rete.
 */
async function chiusuraUguale(client: ClientSupabase, c: ChiusuraDaCreare): Promise<string | null> {
  // Un giorno in più per parte copre qualunque fuso: il confronto vero è sugli istanti.
  const righe = await leggiChiusure(client, giornoUtc(c.inizio, -1), giornoUtc(c.fine, 1));
  const uguale = righe.find(
    (r) =>
      r.barbiereId === c.barbiere &&
      r.inizio.getTime() === c.inizio.getTime() &&
      r.fine.getTime() === c.fine.getTime(),
  );
  return uguale?.id ?? null;
}

/**
 * Chiude e annulla con avviso; restituisce l'id della chiusura. Uno stallo (`40P01`) tra la
 * chiusura e una prenotazione o un'eliminazione dell'account si ripete una volta in silenzio: la
 * transazione intera è stata annullata, quindi ripeterla non chiude due volte.
 *
 * Un errore di rete o il tempo massimo (20 secondi) non dicono se il server ha chiuso: la risposta
 * può essersi persa dopo il commit. L'app guarda allora se la chiusura c'è: se sì è fatta (niente
 * doppione al nuovo tentativo), se no l'errore di rete resta; se non riesce nemmeno a guardare,
 * `esito_incerto` dice di controllare l'elenco prima di riprovare.
 */
export async function chiudiEAnnulla(client: ClientSupabase, c: ChiusuraDaCreare): Promise<string> {
  const argomenti = {
    barbiere_id: c.barbiere as string,
    inizio: c.inizio.toISOString(),
    fine: c.fine.toISOString(),
    motivo: (c.motivo ?? '').trim(),
  };
  for (let tentativo = 1; ; tentativo++) {
    const { data, error } = await client.rpc('chiudi_e_annulla', argomenti);
    if (!error) {
      if (typeof data !== 'string' || !data) throw rifiutoLocale('generico', 'Risposta vuota');
      return data;
    }
    if (error.code === '40P01' && tentativo < 2) continue;
    if (!problemaDiRete(error)) throw error;
    let fatta: string | null;
    try {
      fatta = await chiusuraUguale(client, c);
    } catch {
      throw rifiutoLocale('esito_incerto', 'Non si sa se la chiusura è stata fatta');
    }
    if (fatta) return fatta;
    throw error;
  }
}

export type StatoAvviso = 'riprenotato' | 'avvisato' | 'in_invio' | 'da_chiamare' | 'anonimo';

export type AppuntamentoAnnullato = {
  id: string;
  inizio: Date;
  barbiere: string;
  servizio: string;
  /** Nome e cognome; vuoto per un account eliminato. */
  nome: string | null;
  telefono: string | null;
  conApp: boolean;
  stato: StatoAvviso;
};

export type RiepilogoChiusura = {
  id: string;
  barbiereId: string | null;
  inizio: Date;
  fine: Date;
  motivo: string;
  conteggi: ConteggiChiusura;
  appuntamenti: AppuntamentoAnnullato[];
};

const statiNoti: readonly StatoAvviso[] = [
  'riprenotato',
  'avvisato',
  'in_invio',
  'da_chiamare',
  'anonimo',
];

export function leggiRispostaRiepilogo(dati: unknown): RiepilogoChiusura | null {
  const o = oggetto(dati);
  const id = testo(o?.id);
  const inizio = istante(o?.inizio);
  const fine = istante(o?.fine);
  if (!o || !id || !inizio || !fine) return null;
  const appuntamenti: AppuntamentoAnnullato[] = [];
  for (const r of Array.isArray(o.appuntamenti) ? o.appuntamenti : []) {
    const a = oggetto(r);
    const idA = testo(a?.appuntamento_id);
    const inizioA = istante(a?.inizio);
    if (!a || !idA || !inizioA) continue;
    appuntamenti.push({
      id: idA,
      inizio: inizioA,
      barbiere: testo(a.barbiere) ?? '',
      servizio: testo(a.servizio) ?? '',
      nome: testo(a.nome),
      telefono: testo(a.telefono),
      conApp: a.con_app === true,
      // Uno stato che l'app non conosce si mostra come il più prudente: da chiamare.
      stato: statiNoti.find((s) => s === a.stato) ?? 'da_chiamare',
    });
  }
  return {
    id,
    barbiereId: testo(o.barbiere_id),
    inizio,
    fine,
    motivo: testo(o.motivo) ?? '',
    conteggi: leggiConteggi(o.conteggi) ?? {
      avvisati: 0,
      riprenotato: 0,
      daChiamare: 0,
      anonimi: 0,
    },
    appuntamenti,
  };
}

export async function leggiRiepilogo(
  client: ClientSupabase,
  id: string,
): Promise<RiepilogoChiusura | null> {
  const { data, error } = await client.rpc('riepilogo_chiusura', { chiusura_id: id });
  if (error) {
    // Cancellata da un altro dispositivo (riaperta prima di cominciare): "non trovata".
    // Lo stesso per un indirizzo scritto a mano o rovinato, che non è un uuid (22P02): riprovare non
    // serve.
    if (error.code === '22P02' || (error.code === 'P0001' && error.hint === 'non_trovato'))
      return null;
    throw error;
  }
  return leggiRispostaRiepilogo(data);
}

/** Riapre: "cancellata" se non era cominciata, "accorciata" fino ad adesso se era in corso. */
export async function riapriChiusura(
  client: ClientSupabase,
  id: string,
): Promise<'cancellata' | 'accorciata'> {
  const { data, error } = await client.rpc('riapri_chiusura', { chiusura_id: id });
  if (error) throw error;
  return data === 'accorciata' ? 'accorciata' : 'cancellata';
}

export type Festivita = { giorno: string; nome: string };

export async function leggiFestivita(client: ClientSupabase, anno: number): Promise<Festivita[]> {
  const { data, error } = await client.rpc('festivita_proposte', { anno });
  if (error) throw error;
  const righe: Festivita[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const o = oggetto(r);
    const giorno = testo(o?.giorno);
    const nome = testo(o?.nome);
    if (giorno && nome && /^\d{4}-\d{2}-\d{2}$/.test(giorno)) righe.push({ giorno, nome });
  }
  return righe;
}

// ---------------------------------------------------------------------------------------------
// Periodi, testi e scelte della schermata

/** Le ore scelte con "Solo alcune ore": dalle del primo giorno, alle dell'ultimo (fino a 24:00). */
export type OreChiusura = { dalle: number; alle: number };

export type SceltaChiusura = {
  /** AAAA-MM-GG, primo e ultimo giorno compresi. */
  dal: string;
  al: string;
  /** null: giornate intere. */
  ore: OreChiusura | null;
};

/**
 * I due istanti di una chiusura scelta nel modulo: giornate intere dalla mezzanotte del primo
 * giorno a quella dopo l'ultimo; con le ore, dalle del primo giorno alle dell'ultimo (24:00 è la
 * mezzanotte dopo). null se un'ora non esiste quel giorno (cambio dell'ora) o la fine non è dopo
 * l'inizio.
 */
export function periodoChiusura(
  s: SceltaChiusura,
  fuso: string,
): { inizio: Date; fine: Date } | null {
  const inizio = istanteNelFuso(s.dal, s.ore?.dalle ?? 0, fuso);
  const alle = s.ore?.alle ?? 24 * 60;
  const fine =
    alle >= 24 * 60
      ? istanteNelFuso(aggiungiGiorni(s.al, 1), 0, fuso)
      : istanteNelFuso(s.al, alle, fuso);
  if (!inizio || !fine || fine.getTime() <= inizio.getTime()) return null;
  return { inizio, fine };
}

/** Giorni di calendario da `dal` ad `al` compresi. */
export function giorniTra(dal: string, al: string): number {
  const a = Date.parse(`${dal}T00:00:00Z`);
  const b = Date.parse(`${al}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000) + 1;
}

function plurale(n: number, uno: string, tanti: string): string {
  return `${n} ${n === 1 ? uno : tanti}`;
}

/**
 * Il pulsante della schermata 41: "Chiudi 2 giorni e avvisa 9 clienti", "Chiudi 1 giorno",
 * con le ore "Chiudi quelle ore e avvisa 1 cliente".
 */
export function titoloChiudi(s: SceltaChiusura, clienti: number): string {
  const cosa = s.ore ? 'quelle ore' : plurale(giorniTra(s.dal, s.al), 'giorno', 'giorni');
  return clienti > 0
    ? `Chiudi ${cosa} e avvisa ${plurale(clienti, 'cliente', 'clienti')}`
    : `Chiudi ${cosa}`;
}

/** "Gio 10" (con il mese se `mese`): il giorno nel fuso del salone. */
function giornoCorto(d: Date, fuso: string, mese: boolean): string {
  const p = partiNelFuso(d, fuso);
  return `${siglaGiorno(p.giornoSettimana)} ${p.giorno}${mese ? ` ${nomeMese(p.mese)}` : ''}`;
}

function oraCorta(d: Date, fuso: string): string {
  const p = partiNelFuso(d, fuso);
  return `${p.ore}:${String(p.minuti).padStart(2, '0')}`;
}

/**
 * Il periodo di una chiusura a parole: "Gio 10 – ven 11 dicembre", "Gio 24 dicembre",
 * "Gio 10 dicembre, 15:00 – 19:30", "Gio 10 dicembre 15:00 – ven 11 dicembre 13:00". L'anno solo
 * se non è quello di `oggi`.
 */
export function testoPeriodoChiusura(
  inizio: Date,
  fine: Date,
  fuso: string,
  oggi: string | null,
): string {
  const a = partiNelFuso(inizio, fuso);
  const interi = a.ore === 0 && a.minuti === 0 && oraCorta(fine, fuso) === '0:00';
  // L'ultimo giorno compreso: per le giornate intere quello prima della mezzanotte di fine.
  const ultimo = interi ? new Date(fine.getTime() - 60_000) : fine;
  const b = partiNelFuso(ultimo, fuso);
  const anno = oggi && b.anno !== Number(oggi.slice(0, 4)) ? ` ${b.anno}` : '';
  const stessoGiorno = a.anno === b.anno && a.mese === b.mese && a.giorno === b.giorno;
  const stessoMese = a.anno === b.anno && a.mese === b.mese;
  if (interi) {
    if (stessoGiorno) return `${giornoCorto(inizio, fuso, true)}${anno}`;
    const primo = giornoCorto(inizio, fuso, !stessoMese);
    return `${primo} – ${giornoCorto(ultimo, fuso, true).toLowerCase()}${anno}`;
  }
  if (stessoGiorno) {
    return `${giornoCorto(inizio, fuso, true)}${anno}, ${oraCorta(inizio, fuso)} – ${oraCorta(fine, fuso)}`;
  }
  return `${giornoCorto(inizio, fuso, true)} ${oraCorta(inizio, fuso)} – ${giornoCorto(ultimo, fuso, true).toLowerCase()}${anno} ${oraCorta(fine, fuso)}`;
}

/**
 * La seconda riga di una chiusura nell'elenco: "Luigi assente: 9 clienti avvisati, 2 da
 * chiamare", "Salone chiuso: Natale". Il motivo e i conteggi solo per il proprietario (il
 * barbiere non li riceve dal server).
 */
export function testoRigaChiusura(c: Chiusura, nomeBarbiere: string | null): string {
  const chi = c.barbiereId === null ? 'Salone chiuso' : `${nomeBarbiere ?? 'Barbiere'} assente`;
  const parti = [chi];
  const motivo = c.motivo?.trim();
  if (motivo) parti.push(motivo);
  const n = c.conteggi;
  if (n) {
    const annullati = n.avvisati + n.riprenotato + n.daChiamare + n.anonimi;
    if (annullati === 0) parti.push('nessun appuntamento annullato');
    else {
      const pezzi = [
        n.avvisati + n.riprenotato > 0
          ? `${plurale(n.avvisati + n.riprenotato, 'cliente avvisato', 'clienti avvisati')}`
          : null,
        n.daChiamare > 0 ? `${n.daChiamare} da chiamare` : null,
      ].filter(Boolean);
      parti.push(
        pezzi.length > 0 ? pezzi.join(', ') : plurale(annullati, 'annullato', 'annullati'),
      );
    }
  }
  // Un segno solo tra chi e il resto: il motivo lo scrive il salone e può avere le sue virgole.
  const [primo, ...resto] = parti;
  return resto.length > 0 ? `${primo}: ${resto.join(', ')}` : (primo ?? '');
}

/** "delle 17:30", "dell'1:30": come il postino (servizi/postino/src/testi.ts, `allOra`). */
function delleOra(d: Date, fuso: string): string {
  const p = partiNelFuso(d, fuso);
  return `${p.ore === 1 ? 'dell’' : 'delle '}${oraCorta(d, fuso)}`;
}

/** "oggi", "domani", "giovedì 10 dicembre", "lunedì 4 gennaio 2027": come il postino. */
function giornoDelMessaggio(d: Date, adesso: Date, fuso: string): string {
  const g = giornoNelSalone(d, fuso);
  const o = giornoNelSalone(adesso, fuso);
  if (g && o && g === o) return 'oggi';
  if (g && o && g === aggiungiGiorni(o, 1)) return 'domani';
  const p = partiNelFuso(d, fuso);
  const nome = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'][
    p.giornoSettimana - 1
  ];
  const anno = o && p.anno !== Number(o.slice(0, 4)) ? ` ${p.anno}` : '';
  return `${nome} ${p.giorno} ${nomeMese(p.mese)}${anno}`;
}

/**
 * Cosa legge il cliente (schermata 41, "Cosa leggono"): lo stesso testo del postino per
 * `annullata_per_chiusura` (servizi/postino/src/testi.ts), mai il motivo. Senza appuntamenti un
 * esempio con i dati di adesso.
 */
export function messaggioChiusura(
  a: { inizio: Date; barbiere: string; servizio: string },
  fuso: string,
  adesso: Date,
): { titolo: string; corpo: string } {
  const g = giornoDelMessaggio(a.inizio, adesso, fuso);
  return {
    titolo: 'Appuntamento annullato',
    corpo: `${g.charAt(0).toUpperCase()}${g.slice(1)} ${a.barbiere} non c’è: salta il tuo appuntamento ${delleOra(a.inizio, fuso)} (${a.servizio}). Riprenota dall’app o chiamaci.`,
  };
}

/**
 * Vero se la chiusura è finita, con `adesso` al minuto (`useMinuto`). Riaprendone una in corso il
 * server mette la fine a quell'istante, secondi compresi: conta il minuto, altrimenti fino allo
 * scatto dopo sembrerebbe ancora da riaprire.
 */
export function chiusuraFinita(fine: Date, adesso: Date): boolean {
  return Math.floor(fine.getTime() / 60_000) <= Math.floor(adesso.getTime() / 60_000);
}

/** Le chiusure divise per l'elenco: in corso e prossime (dalla prima), passate (dalla più vicina). */
export function dividiChiusure(
  chiusure: readonly Chiusura[],
  adesso: Date,
): { prossime: Chiusura[]; passate: Chiusura[] } {
  const prossime = chiusure
    .filter((c) => !chiusuraFinita(c.fine, adesso))
    .sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
  const passate = chiusure
    .filter((c) => chiusuraFinita(c.fine, adesso))
    .sort((a, b) => b.inizio.getTime() - a.inizio.getTime());
  return { prossime, passate };
}

/**
 * L'anno delle festività da proporre e se proporle (specifica, "Festività"): a dicembre sempre
 * l'anno dopo. Negli altri mesi prima quest'anno, se da oggi a fine anno non c'è ancora nessuna
 * chiusura del salone (l'app usata per la prima volta a metà anno: senza, le feste che restano non
 * si proporrebbero mai); il server toglie quelle passate. Altrimenti l'anno dopo, solo se non ha
 * ancora nessuna chiusura del salone. `chiusure`: quelle da oggi in poi.
 */
export function festivitaDaProporre(
  oggi: string,
  chiusure: readonly Chiusura[],
  fuso: string,
): number | null {
  const anno = Number(oggi.slice(0, 4));
  if (oggi.slice(5, 7) === '12') return anno + 1;
  const salone = (a: number) =>
    chiusure.some((c) => c.barbiereId === null && partiNelFuso(c.inizio, fuso).anno === a);
  if (!salone(anno)) return anno;
  return salone(anno + 1) ? null : anno + 1;
}

/** Le chiusure si leggono da oggi per questi giorni avanti (`chiusure_salone` ne accetta 400). */
export const giorniLettiAvanti = 399;
/** Le passate si leggono solo aperte, per questi giorni indietro (la pulizia le toglie a 12 mesi). */
export const giorniLettiIndietro = 365;

// ---------------------------------------------------------------------------------------------
// Con TanStack Query

function useIdUtente(): string | null {
  return useSessione().sessione?.user.id ?? null;
}

async function registra<T>(client: QueryClient, idUtente: string, leggi: () => Promise<T>) {
  try {
    const dati = await leggi();
    segnaEsitoLettura(null);
    return dati;
  } catch (errore) {
    segnaEsitoLettura(errore);
    if ((errore as { code?: unknown } | null)?.code === '42501') {
      void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
    }
    throw errore;
  }
}

/** Le chiusure tra due giorni (AAAA-MM-GG). `dal` null: non legge (oggi non ancora noto). */
export function useChiusure(
  intervallo: { dal: string; al: string } | null,
  { abilitata = true }: { abilitata?: boolean } = {},
) {
  const client = useQueryClient();
  const idUtente = useIdUtente();
  return useQuery({
    queryKey: chiaviGestionale.elencoChiusure(
      idUtente ?? '',
      intervallo?.dal ?? '',
      intervallo?.al ?? '',
    ),
    queryFn: () =>
      registra(client, idUtente as string, () =>
        leggiChiusure(supabase(), intervallo?.dal as string, intervallo?.al as string),
      ),
    enabled: abilitata && idUtente !== null && intervallo !== null,
    staleTime: 30_000,
    retry: riprovaSeServe,
  });
}

/** Le chiusure da oggi in poi (in corso comprese): elenco e sezione degli orari, una lettura sola. */
export function useProssimeChiusure(oggi: string | null) {
  return useChiusure(oggi ? { dal: oggi, al: aggiungiGiorni(oggi, giorniLettiAvanti) } : null);
}

/**
 * L'anteprima di una chiusura (schermata 41). Cambiando giorni od ore resta quella di prima
 * (`isPlaceholderData`) finché arriva la nuova; la lettura superata si annulla.
 */
export function useAnteprimaChiusura(c: ChiusuraDaCreare | null) {
  const idUtente = useIdUtente();
  return useQuery({
    queryKey: chiaviGestionale.anteprimaChiusura(
      idUtente ?? '',
      c?.barbiere ?? null,
      c?.inizio.toISOString() ?? '',
      c?.fine.toISOString() ?? '',
    ),
    queryFn: ({ signal }) => leggiAnteprima(supabase(), c as ChiusuraDaCreare, signal),
    enabled: idUtente !== null && c !== null,
    staleTime: 0,
    retry: riprovaSeServe,
    placeholderData: keepPreviousData,
  });
}

/** Il riepilogo di una chiusura: si rilegge a ogni apertura e ogni minuto (riprenotazioni). */
export function useRiepilogoChiusura(id: string) {
  const client = useQueryClient();
  const idUtente = useIdUtente();
  return useQuery({
    queryKey: chiaviGestionale.riepilogoChiusura(idUtente ?? '', id),
    queryFn: () => registra(client, idUtente as string, () => leggiRiepilogo(supabase(), id)),
    enabled: idUtente !== null && id !== '',
    staleTime: 0,
    refetchInterval: 60_000,
    retry: riprovaSeServe,
  });
}

export function useFestivita(anno: number | null) {
  const idUtente = useIdUtente();
  return useQuery({
    queryKey: chiaviGestionale.festivita(idUtente ?? '', anno ?? 0),
    queryFn: () => leggiFestivita(supabase(), anno as number),
    enabled: idUtente !== null && anno !== null,
    staleTime: 60_000,
    retry: riprovaSeServe,
  });
}

/**
 * Dopo una chiusura o una riapertura cambiano l'agenda (appuntamenti annullati, chiusure
 * tratteggiate), gli orari liberi del gestionale e della prenotazione, e le chiusure.
 */
function rileggiDopoChiusure(
  client: QueryClient,
  idUtente: string,
  errore: unknown,
  cancellata: string | null,
) {
  // Il riepilogo di una chiusura appena cancellata è ancora sullo schermo mentre si torna indietro:
  // rileggerlo sarebbe solo un "non trovato" (400) in più.
  const sparito =
    cancellata === null ? null : hashKey(chiaviGestionale.riepilogoChiusura(idUtente, cancellata));
  void client.invalidateQueries({
    queryKey: chiaviGestionale.tutto(idUtente),
    predicate: (q) => q.queryHash !== sparito,
  });
  void client.invalidateQueries({ queryKey: ['salone'] });
  void client.invalidateQueries({ queryKey: ['prenotazione'] });
  if ((errore as { code?: unknown } | null)?.code === '42501') {
    void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
  }
}

function useCambioChiusure<A, R>(
  cambia: (client: ClientSupabase, argomenti: A) => Promise<R>,
  /** L'id della chiusura che dopo il cambio non esiste più. */
  cancellata: (argomenti: A, esito: R | undefined) => string | null = () => null,
) {
  const client = useQueryClient();
  const idUtente = useIdUtente();
  return useMutation({
    mutationFn: (argomenti: A) => {
      if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
      return cambia(supabase(), argomenti);
    },
    onSettled: (esito, errore, argomenti) => {
      if (idUtente)
        rileggiDopoChiusure(client, idUtente, errore ?? null, cancellata(argomenti, esito));
    },
  });
}

export function useChiudiEAnnulla() {
  return useCambioChiusure(chiudiEAnnulla);
}

export function useRiapriChiusura() {
  return useCambioChiusure(riapriChiusura, (id, esito) => (esito === 'cancellata' ? id : null));
}

/**
 * Chiude le festività scelte, una per volta (ognuna è una chiusura del salone con il suo nome e
 * il suo riepilogo). Si ferma al primo errore: quelle già chiuse restano, e la proposta riletta
 * non le mostra più, così "Riprova" chiude solo le altre.
 */
export function useChiudiFestivita() {
  return useCambioChiusure(
    async (c, a: { feste: readonly Festivita[]; fuso: string }): Promise<number> => {
      let chiuse = 0;
      for (const f of a.feste) {
        const periodo = periodoChiusura({ dal: f.giorno, al: f.giorno, ore: null }, a.fuso);
        if (!periodo) continue;
        try {
          await chiudiEAnnulla(c, { barbiere: null, ...periodo, motivo: f.nome });
        } catch (errore) {
          throw Object.assign(errore as object, { chiuse });
        }
        chiuse++;
      }
      return chiuse;
    },
  );
}
