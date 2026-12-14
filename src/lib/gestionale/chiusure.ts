// Chiusure e assenze (schermate 38, 41, 42) sopra le funzioni della migrazione 0035: l'elenco
// (`chiusure_salone`, il motivo solo al proprietario), l'anteprima prima di chiudere
// (`anteprima_chiusura`: chi è coinvolto, quante email partono oggi e quante domani per il budget
// del postino), la chiusura che annulla e avvisa in una transazione (`chiudi_e_annulla`), il
// riepilogo (`riepilogo_chiusura`), la riapertura (`riapri_chiusura`) e le festività dell'anno dopo
// (`festivita_proposte`). Annulla e avvisa è l'unica scelta (T3-02). Il motivo può essere un dato
// sanitario: non compare mai nei messaggi ai clienti né nell'agenda, e il barbiere non lo vede.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { partiNelFuso } from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale, type ErroreSalone } from './errori';
import { segnaEsitoLettura, soloLettura } from './operazioni';
import { rileggiDopoServizi } from './servizi';

// ---------------------------------------------------------------------------------------------
// Tipi

export type Chiusura = {
  id: string;
  /** null: tutto il salone. */
  barbiereId: string | null;
  inizio: Date;
  fine: Date;
  /** Solo per il proprietario; vuoto se non scritto. */
  motivo: string | null;
};

export type AppuntamentoCoinvolto = {
  id: string;
  barbiereId: string;
  barbiere: string;
  inizio: Date;
  servizio: string;
  /** Nome breve: "Anna R.". */
  cliente: string;
  conApp: boolean;
};

export type AnteprimaChiusura = {
  appuntamenti: AppuntamentoCoinvolto[];
  totale: number;
  senzaApp: number;
  /** Email che partono oggi e quelle rimandate a domani mattina per il budget del giorno. */
  emailOggi: number;
  emailDomani: number;
};

export type StatoAvviso = 'riprenotato' | 'avvisato' | 'in_invio' | 'da_chiamare' | 'anonimo';

export type RigaRiepilogo = {
  id: string;
  inizio: Date;
  barbiere: string;
  servizio: string;
  /** Nome intero (il proprietario deve poter telefonare); null per un account eliminato. */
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
  conteggi: { avvisati: number; riprenotato: number; daChiamare: number; anonimi: number };
  appuntamenti: RigaRiepilogo[];
};

export type Festivita = { giorno: string; nome: string };

/** Cosa chiudere: un barbiere (o il salone) da un istante a un altro. */
export type RichiestaChiusura = {
  barbiere: string | null;
  inizio: Date;
  fine: Date;
};

// ---------------------------------------------------------------------------------------------
// Lettura difensiva dei JSON del database

const oggetto = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const testo = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numero = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0;
const data = (v: unknown): Date | null => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? null : new Date(t);
};
const elenco = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function leggiChiusura(v: unknown): Chiusura | null {
  const o = oggetto(v);
  const id = testo(o?.id);
  const inizio = data(o?.inizio);
  const fine = data(o?.fine);
  if (!o || !id || !inizio || !fine) return null;
  return { id, barbiereId: testo(o.barbiere_id), inizio, fine, motivo: testo(o.motivo) };
}

export function leggiAnteprima(v: unknown): AnteprimaChiusura {
  const o = oggetto(v) ?? {};
  const appuntamenti = elenco(o.appuntamenti).flatMap((r): AppuntamentoCoinvolto[] => {
    const a = oggetto(r);
    const id = testo(a?.id);
    const inizio = data(a?.inizio);
    if (!a || !id || !inizio) return [];
    return [
      {
        id,
        barbiereId: testo(a.barbiere_id) ?? '',
        barbiere: testo(a.barbiere)?.trim() || 'Barbiere',
        inizio,
        servizio: testo(a.servizio)?.trim() || 'Servizio',
        cliente: testo(a.cliente)?.trim() || 'Cliente',
        conApp: a.con_app === true,
      },
    ];
  });
  return {
    appuntamenti,
    totale: Math.max(numero(o.totale), appuntamenti.length),
    senzaApp: numero(o.senza_app),
    emailOggi: numero(o.email_oggi),
    emailDomani: numero(o.email_domani),
  };
}

const statiAvviso: readonly StatoAvviso[] = [
  'riprenotato',
  'avvisato',
  'in_invio',
  'da_chiamare',
  'anonimo',
];

export function leggiRiepilogo(v: unknown): RiepilogoChiusura | null {
  const o = oggetto(v);
  const id = testo(o?.id);
  const inizio = data(o?.inizio);
  const fine = data(o?.fine);
  if (!o || !id || !inizio || !fine) return null;
  const c = oggetto(o.conteggi) ?? {};
  return {
    id,
    barbiereId: testo(o.barbiere_id),
    inizio,
    fine,
    motivo: testo(o.motivo)?.trim() ?? '',
    conteggi: {
      avvisati: numero(c.avvisati),
      riprenotato: numero(c.riprenotato),
      daChiamare: numero(c.da_chiamare),
      anonimi: numero(c.anonimi),
    },
    appuntamenti: elenco(o.appuntamenti).flatMap((r): RigaRiepilogo[] => {
      const a = oggetto(r);
      const idA = testo(a?.appuntamento_id);
      const inizioA = data(a?.inizio);
      if (!a || !idA || !inizioA) return [];
      const stato = statiAvviso.find((s) => s === a.stato) ?? 'da_chiamare';
      return [
        {
          id: idA,
          inizio: inizioA,
          barbiere: testo(a.barbiere)?.trim() || 'Barbiere',
          servizio: testo(a.servizio)?.trim() || 'Servizio',
          nome: testo(a.nome)?.trim() || null,
          telefono: testo(a.telefono)?.trim() || null,
          conApp: a.con_app === true,
          stato,
        },
      ];
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Date nel fuso del salone

/** "2026-12-10" + 570 minuti → l'istante delle 9:30 di quel giorno nel fuso del salone. */
export function istanteNelFuso(giorno: string, minuti: number, fuso: string): Date {
  const [anno, mese, g] = giorno.split('-').map(Number) as [number, number, number];
  const voluto = Date.UTC(anno, mese - 1, g, 0, minuti);
  // Due passaggi: lo scarto del fuso a quell'ora (anche nei giorni del cambio dell'ora).
  let istante = voluto;
  for (let i = 0; i < 2; i++) {
    const p = partiNelFuso(new Date(istante), fuso);
    const letto = Date.UTC(p.anno, p.mese - 1, p.giorno, p.ore, p.minuti);
    istante += voluto - letto;
  }
  return new Date(istante);
}

/** Il giorno di calendario (AAAA-MM-GG) di un istante nel fuso del salone. */
export function giornoNelFuso(istante: Date, fuso: string): string {
  const p = partiNelFuso(istante, fuso);
  return `${p.anno}-${String(p.mese).padStart(2, '0')}-${String(p.giorno).padStart(2, '0')}`;
}

/** Il periodo da chiudere: giornate intere (dalla mezzanotte del primo alla mezzanotte dopo l'ultimo) o alcune ore. */
export function periodoDaChiudere(
  dal: string,
  al: string,
  ore: { inizio: number; fine: number } | null,
  fuso: string,
): { inizio: Date; fine: Date } {
  if (ore)
    return {
      inizio: istanteNelFuso(dal, ore.inizio, fuso),
      fine: istanteNelFuso(al, ore.fine, fuso),
    };
  const [a, m, g] = al.split('-').map(Number) as [number, number, number];
  const dopo = new Date(Date.UTC(a, m - 1, g + 1)).toISOString().slice(0, 10);
  return { inizio: istanteNelFuso(dal, 0, fuso), fine: istanteNelFuso(dopo, 0, fuso) };
}

// ---------------------------------------------------------------------------------------------
// Testi

const giorniCorti = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'] as const;
const giorniLunghi = [
  'lunedì',
  'martedì',
  'mercoledì',
  'giovedì',
  'venerdì',
  'sabato',
  'domenica',
] as const;
const mesi = [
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
] as const;

const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ora = (p: { ore: number; minuti: number }) => `${p.ore}:${String(p.minuti).padStart(2, '0')}`;

/** "gio 10" / "giovedì 10 dicembre". */
function nomeGiorno(istante: Date, fuso: string, lungo: boolean, conMese: boolean): string {
  const p = partiNelFuso(istante, fuso);
  const nome = (lungo ? giorniLunghi : giorniCorti)[p.giornoSettimana - 1];
  return `${nome} ${p.giorno}${conMese ? ` ${mesi[p.mese - 1]}` : ''}`;
}

/** Una chiusura copre giornate intere se comincia e finisce a mezzanotte. */
export function giornateIntere(inizio: Date, fine: Date, fuso: string): boolean {
  const a = partiNelFuso(inizio, fuso);
  const b = partiNelFuso(fine, fuso);
  return a.ore === 0 && a.minuti === 0 && b.ore === 0 && b.minuti === 0;
}

/** Quante giornate tocca (per il pulsante "Chiudi 2 giorni"). */
export function giorniToccati(inizio: Date, fine: Date, fuso: string): number {
  const primo = giornoNelFuso(inizio, fuso);
  const ultimo = giornoNelFuso(new Date(fine.getTime() - 1), fuso);
  return Math.round((Date.parse(ultimo) - Date.parse(primo)) / 86_400_000) + 1;
}

/**
 * "Gio 10 – ven 11 dicembre", "Giovedì 10 dicembre", "Giovedì 10 dicembre, 9:00 – 13:00",
 * "24 – 28 dicembre" no: sempre con il giorno, che è quello che si guarda.
 */
export function testoPeriodo(inizio: Date, fine: Date, fuso: string): string {
  const intere = giornateIntere(inizio, fine, fuso);
  const ultimo = intere ? new Date(fine.getTime() - 1) : fine;
  const a = partiNelFuso(inizio, fuso);
  const b = partiNelFuso(ultimo, fuso);
  const stessoGiorno = a.anno === b.anno && a.mese === b.mese && a.giorno === b.giorno;
  if (stessoGiorno) {
    const giorno = maiuscola(nomeGiorno(inizio, fuso, true, true));
    return intere ? giorno : `${giorno}, ${ora(a)} – ${ora(partiNelFuso(fine, fuso))}`;
  }
  const stessoMese = a.anno === b.anno && a.mese === b.mese;
  const primo = maiuscola(nomeGiorno(inizio, fuso, false, !stessoMese));
  const secondo = nomeGiorno(ultimo, fuso, false, true);
  if (intere) return `${primo} – ${secondo}`;
  return `${primo} ${ora(a)} – ${secondo} ${ora(partiNelFuso(fine, fuso))}`;
}

/** "Luigi G. assente" o "Salone chiuso". */
export function chiManca(barbiere: string | null): string {
  return barbiere ? `${barbiere} assente` : 'Salone chiuso';
}

/** "9 clienti avvisati, 2 da chiamare". */
export function testoConteggi(c: RiepilogoChiusura['conteggi']): string {
  const totale = c.avvisati + c.riprenotato + c.daChiamare;
  if (totale === 0) return 'Nessun appuntamento annullato';
  const parti = [`${totale} ${totale === 1 ? 'cliente avvisato' : 'clienti avvisati'}`];
  if (c.daChiamare > 0) parti.push(`${c.daChiamare} da chiamare`);
  return parti.join(', ');
}

/** Il pulsante: "Chiudi 2 giorni e avvisa 9 clienti", "Chiudi il pomeriggio", "Chiudi 1 giorno". */
export function testoPulsanteChiudi(giorni: number, intere: boolean, clienti: number): string {
  const cosa = intere
    ? `Chiudi ${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}`
    : 'Chiudi quelle ore';
  if (clienti === 0) return cosa;
  return `${cosa} e avvisa ${clienti} ${clienti === 1 ? 'cliente' : 'clienti'}`;
}

/** "9 appuntamenti in quei giorni", "1 appuntamento in quelle ore". */
export function testoCoinvolti(totale: number, intere: boolean): string {
  const dove = intere ? 'in quei giorni' : 'in quelle ore';
  if (totale === 0) return `Nessun appuntamento ${dove}`;
  return `${totale} ${totale === 1 ? 'appuntamento' : 'appuntamenti'} ${dove}`;
}

/** Il budget delle email: "12 riceveranno la notifica subito e l'email domani mattina". */
export function testoEmailDomani(n: number): string | null {
  if (n <= 0) return null;
  return n === 1
    ? '1 riceverà la notifica subito e l’email domani mattina.'
    : `${n} riceveranno la notifica subito e l’email domani mattina.`;
}

/** Chi è senza app non riceve niente: va chiamato. */
export function testoSenzaApp(n: number): string | null {
  if (n <= 0) return null;
  return n === 1
    ? '1 cliente non ha l’app: lo trovi da chiamare nel riepilogo.'
    : `${n} clienti non hanno l’app: li trovi da chiamare nel riepilogo.`;
}

/**
 * Il messaggio che leggono i clienti, come lo scrive il postino (`servizi/postino/src/testi.ts`,
 * tipo `annullata_per_chiusura`): mai il motivo.
 */
export function anteprimaMessaggio(a: AppuntamentoCoinvolto, fuso: string, adesso: Date): string {
  const giorno = giornoPerMessaggio(a.inizio, adesso, fuso);
  const p = partiNelFuso(a.inizio, fuso);
  const delle = `${p.ore === 1 ? 'dell’' : 'delle '}${ora(p)}`;
  return `${maiuscola(giorno)} ${a.barbiere} non c’è: salta il tuo appuntamento ${delle} (${a.servizio}). Riprenota dall’app o chiamaci.`;
}

function giornoPerMessaggio(istante: Date, adesso: Date, fuso: string): string {
  const oggi = giornoNelFuso(adesso, fuso);
  const quello = giornoNelFuso(istante, fuso);
  const distanza = Math.round((Date.parse(quello) - Date.parse(oggi)) / 86_400_000);
  if (distanza === 0) return 'oggi';
  if (distanza === 1) return 'domani';
  const p = partiNelFuso(istante, fuso);
  const anno = p.anno !== partiNelFuso(adesso, fuso).anno ? ` ${p.anno}` : '';
  return `${giorniLunghi[p.giornoSettimana - 1]} ${p.giorno} ${mesi[p.mese - 1]}${anno}`;
}

/** "gio" e "9:30" per le righe del riepilogo. */
export function giornoEOraRiga(istante: Date, fuso: string): { giorno: string; ora: string } {
  const p = partiNelFuso(istante, fuso);
  return { giorno: giorniCorti[p.giornoSettimana - 1]!, ora: ora(p) };
}

export const testiStato: Record<StatoAvviso, string> = {
  riprenotato: 'Ha riprenotato',
  avvisato: 'Avvisato',
  in_invio: 'Avviso in partenza',
  da_chiamare: 'Da chiamare',
  anonimo: 'Account eliminato',
};

/** "1 gennaio · Capodanno" per le festività. */
export function testoFestivita(f: Festivita): string {
  const [a, m, g] = f.giorno.split('-').map(Number) as [number, number, number];
  const settimana = new Date(Date.UTC(a, m - 1, g)).getUTCDay();
  const nome = giorniLunghi[(settimana + 6) % 7];
  return `${maiuscola(nome!)} ${g} ${mesi[m - 1]} · ${f.nome}`;
}

export const aiutoMotivo =
  'Facoltativo, lo vedi solo tu. Non serve scrivere il motivo: basta “Assenza”.';
export const lunghezzaMotivo = 200;

// ---------------------------------------------------------------------------------------------
// Chiamate

export async function leggiChiusure(
  client: ClientSupabase,
  dal: string,
  al: string,
): Promise<Chiusura[]> {
  const { data: dati, error } = await client.rpc('chiusure_salone', { dal, al });
  if (error) throw error;
  return elenco(dati).flatMap((v) => leggiChiusura(v) ?? []);
}

export async function anteprimaChiusura(
  client: ClientSupabase,
  r: RichiestaChiusura,
): Promise<AnteprimaChiusura> {
  const { data: dati, error } = await client.rpc('anteprima_chiusura', {
    barbiere_id: r.barbiere as string,
    inizio: r.inizio.toISOString(),
    fine: r.fine.toISOString(),
  });
  if (error) throw error;
  return leggiAnteprima(dati);
}

const stallo = (e: unknown) => (e as { code?: unknown } | null)?.code === '40P01';

/**
 * Chiude e annulla in una transazione. Uno stallo con una prenotazione o un'eliminazione
 * dell'account in quell'istante (`40P01`, raro: l'ordine dei lock lo evita) si ripete una volta
 * senza dire niente; la transazione fallita non ha lasciato niente.
 */
export async function chiudiEAnnulla(
  client: ClientSupabase,
  r: RichiestaChiusura & { motivo: string },
): Promise<string> {
  const argomenti = {
    barbiere_id: r.barbiere as string,
    inizio: r.inizio.toISOString(),
    fine: r.fine.toISOString(),
    motivo: r.motivo.trim(),
  };
  let esito = await client.rpc('chiudi_e_annulla', argomenti);
  if (esito.error && stallo(esito.error)) esito = await client.rpc('chiudi_e_annulla', argomenti);
  if (esito.error) throw esito.error;
  const id = testo(esito.data);
  if (!id) throw rifiutoLocale('risposta_non_valida', 'Risposta non valida');
  return id;
}

export async function leggiRiepilogoChiusura(
  client: ClientSupabase,
  id: string,
): Promise<RiepilogoChiusura | null> {
  const { data: dati, error } = await client.rpc('riepilogo_chiusura', { chiusura_id: id });
  if (error) {
    if ((error as { hint?: unknown }).hint === 'non_trovato') return null;
    throw error;
  }
  return leggiRiepilogo(dati);
}

export async function riapriChiusura(
  client: ClientSupabase,
  id: string,
): Promise<'cancellata' | 'accorciata'> {
  const { data: dati, error } = await client.rpc('riapri_chiusura', { chiusura_id: id });
  if (error) throw error;
  return dati === 'accorciata' ? 'accorciata' : 'cancellata';
}

export async function leggiFestivita(client: ClientSupabase, anno: number): Promise<Festivita[]> {
  const { data: dati, error } = await client.rpc('festivita_proposte', { anno });
  if (error) throw error;
  return elenco(dati).flatMap((v): Festivita[] => {
    const o = oggetto(v);
    const giorno = testo(o?.giorno);
    if (!o || !giorno || !/^\d{4}-\d{2}-\d{2}$/.test(giorno)) return [];
    return [{ giorno, nome: testo(o.nome)?.trim() || 'Festa' }];
  });
}

/**
 * Le festività scelte come chiusure di tutto il salone, una giornata intera ciascuna, una dopo
 * l'altra (ognuna con il suo riepilogo). Si ferma al primo errore e dice quante ne ha chiuse.
 */
export async function chiudiFestivita(
  client: ClientSupabase,
  giorni: readonly string[],
  fuso: string,
): Promise<number> {
  let chiuse = 0;
  for (const giorno of giorni) {
    const { inizio, fine } = periodoDaChiudere(giorno, giorno, null, fuso);
    try {
      await chiudiEAnnulla(client, { barbiere: null, inizio, fine, motivo: '' });
    } catch (errore) {
      throw Object.assign(errore as object, { chiuse });
    }
    chiuse += 1;
  }
  return chiuse;
}

// ---------------------------------------------------------------------------------------------
// Errori

export type ErroreChiusura =
  | { azione: 'periodo'; testo: string; codice: string }
  | { azione: 'ricarica'; titolo: string; testo: string; codice: string }
  | (ErroreSalone & { azione: Exclude<ErroreSalone['azione'], 'ricarica'> });

export function erroreChiusura(errore: unknown): ErroreChiusura {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown };
  const hint = e.code === 'P0001' && typeof e.hint === 'string' ? e.hint : null;
  if (hint === 'parametri_non_validi') {
    return {
      azione: 'periodo',
      testo:
        'Controlla le date: la fine dopo l’inizio e non già passata, al massimo un anno, a partire da non più di 7 giorni fa.',
      codice: hint,
    };
  }
  if (hint === 'non_trovato' || hint === 'gia_finita') {
    return {
      azione: 'ricarica',
      titolo:
        hint === 'gia_finita' ? 'Questa chiusura è già finita' : 'Qualcosa è cambiato intanto',
      testo: 'Ti mostriamo le chiusure come sono adesso.',
      codice: hint,
    };
  }
  if (hint === 'riprova') {
    return {
      azione: 'generico',
      titolo: 'Stanno arrivando prenotazioni in quei giorni',
      testo: 'Non abbiamo chiuso niente: riprova tra poco.',
      codice: hint,
    };
  }
  const s = erroreDelSalone(errore);
  return s.azione === 'ricarica'
    ? { azione: 'ricarica', titolo: s.titolo, testo: s.testo, codice: s.codice }
    : (s as ErroreChiusura);
}

export const testoSenzaReteChiusure =
  'Senza rete: le chiusure si guardano e basta. Si chiude e si riapre quando torna la connessione.';

// ---------------------------------------------------------------------------------------------
// Hook

/** Quanti giorni indietro e avanti legge l'elenco: le passate recenti e un anno davanti. */
export const giorniIndietro = 30;
export const giorniAvanti = 365;

function controllaRete() {
  if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
}

function conEsito<T>(lettura: () => Promise<T>): () => Promise<T> {
  return async () => {
    try {
      const r = await lettura();
      segnaEsitoLettura(null);
      return r;
    } catch (errore) {
      segnaEsitoLettura(errore);
      throw errore;
    }
  };
}

/** Le chiusure da `giorniIndietro` fa a `giorniAvanti` da oggi (giorni del salone). */
export function useChiusure(oggi: string | null) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const dal = oggi ? spostaGiorno(oggi, -giorniIndietro) : '';
  const al = oggi ? spostaGiorno(oggi, giorniAvanti) : '';
  return useQuery({
    queryKey: [...chiaviGestionale.chiusure(idUtente ?? ''), 'elenco', dal, al],
    queryFn: conEsito(() => leggiChiusure(supabase(), dal, al)),
    enabled: idUtente !== null && oggi !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

export function spostaGiorno(giorno: string, n: number): string {
  const [a, m, g] = giorno.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, g + n)).toISOString().slice(0, 10);
}

/** L'anteprima di una chiusura possibile; null finché il modulo non ha un periodo valido. */
export function useAnteprimaChiusura(r: RichiestaChiusura | null) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: [
      ...chiaviGestionale.chiusure(idUtente ?? ''),
      'anteprima',
      r?.barbiere ?? 'salone',
      r?.inizio.toISOString() ?? '',
      r?.fine.toISOString() ?? '',
    ],
    queryFn: () => anteprimaChiusura(supabase(), r!),
    enabled: idUtente !== null && r !== null,
    staleTime: 0,
    retry: riprovaSeServe,
    placeholderData: (prima) => prima,
  });
}

export function useRiepilogoChiusura(id: string | null) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: [...chiaviGestionale.chiusure(idUtente ?? ''), 'riepilogo', id ?? ''],
    queryFn: conEsito(() => leggiRiepilogoChiusura(supabase(), id!)),
    enabled: idUtente !== null && !!id,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

export function useFestivita(anno: number | null) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: [...chiaviGestionale.chiusure(idUtente ?? ''), 'festivita', anno ?? 0],
    queryFn: () => leggiFestivita(supabase(), anno!),
    enabled: idUtente !== null && anno !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

/** Dopo ogni chiusura o riapertura: agenda, orari liberi, prenotazione del cliente, chiusure. */
function useDopoChiusura() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return (errore: unknown) => {
    if (idUtente) rileggiDopoServizi(client, idUtente, errore ?? null);
  };
}

export function useChiudi() {
  const dopo = useDopoChiusura();
  return useMutation({
    mutationFn: (r: RichiestaChiusura & { motivo: string }) => {
      controllaRete();
      return chiudiEAnnulla(supabase(), r);
    },
    onSettled: (_r, errore) => dopo(errore),
  });
}

export function useRiapri() {
  const dopo = useDopoChiusura();
  return useMutation({
    mutationFn: (id: string) => {
      controllaRete();
      return riapriChiusura(supabase(), id);
    },
    onSettled: (_r, errore) => dopo(errore),
  });
}

export function useChiudiFestivita() {
  const dopo = useDopoChiusura();
  return useMutation({
    mutationFn: ({ giorni, fuso }: { giorni: readonly string[]; fuso: string }) => {
      controllaRete();
      return chiudiFestivita(supabase(), giorni, fuso);
    },
    onSettled: (_r, errore) => dopo(errore),
  });
}
