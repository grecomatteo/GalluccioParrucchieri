// Calendari collegati (schermata 39, migrazione 0088): un indirizzo privato in sola lettura che
// Google, Apple o Outlook rileggono quando decidono loro. Il gettone dell'indirizzo esce dal
// database una volta sola, quando il calendario nasce o si rigenera: chi ce l'ha legge l'agenda,
// quindi non va in cache, nei log né in un parametro di navigazione. Per questo le operazioni che
// lo ricevono non usano `useMutation`, che terrebbe la risposta nella sua cache.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { problemaDiRete } from '@/lib/accesso/errori';
import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale } from './errori';
import { segnaEsitoLettura, soloLettura } from './operazioni';

export type CalendarioCollegato = {
  id: string;
  nome: string;
  /** Tutto il salone; altrimenti solo gli appuntamenti della propria scheda barbiere. */
  tutto: boolean;
  mostraNome: boolean;
  creatoIl: string;
};

export type MieiCalendari = {
  calendari: CalendarioCollegato[];
  puoTutto: boolean;
  puoSuoi: boolean;
  massimo: number;
};

/** Appena nato o rigenerato: l'indirizzo si mostra e poi si dimentica. */
export type CalendarioNuovo = { calendario: CalendarioCollegato; indirizzo: string };

export const lunghezzaNomeCalendario = 30;

// --- Lettura ------------------------------------------------------------------------------

type Oggetto = Record<string, unknown>;
const oggetto = (v: unknown): Oggetto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Oggetto) : null;

function calendarioDa(v: unknown): CalendarioCollegato | null {
  const o = oggetto(v);
  if (!o || typeof o.id !== 'string' || !o.id || typeof o.nome !== 'string') return null;
  return {
    id: o.id,
    nome: o.nome,
    tutto: o.tutto === true,
    mostraNome: o.mostra_nome === true,
    creatoIl: typeof o.creato_il === 'string' ? o.creato_il : '',
  };
}

/** Una riga illeggibile è un guasto: un calendario taciuto continuerebbe a mostrare l'agenda. */
export function daJsonCalendari(json: unknown): MieiCalendari {
  const o = oggetto(json);
  const calendari = Array.isArray(o?.calendari) ? o.calendari.map(calendarioDa) : null;
  if (!o || !calendari || calendari.includes(null)) {
    throw new Error('miei_calendari: risposta illeggibile');
  }
  return {
    calendari: calendari as CalendarioCollegato[],
    puoTutto: o.puo_tutto === true,
    puoSuoi: o.puo_suoi === true,
    massimo: typeof o.massimo === 'number' ? o.massimo : 5,
  };
}

const gettoneValido = /^[A-Za-z0-9_-]{32,128}$/;

/** L'indirizzo che il calendario esterno rilegge. */
export function indirizzoCalendario(base: string, gettone: string): string {
  return `${base.replace(/\/+$/, '')}/rest/v1/rpc/calendario?g=${gettone}`;
}

export function daJsonNuovo(json: unknown, base: string): CalendarioNuovo {
  const o = oggetto(json);
  const calendario = calendarioDa(o?.calendario);
  const gettone = o?.gettone;
  // Il gettone non si scrive mai nell'errore.
  if (!calendario || typeof gettone !== 'string' || !gettoneValido.test(gettone)) {
    throw new Error('Calendario: risposta illeggibile');
  }
  return { calendario, indirizzo: indirizzoCalendario(base, gettone) };
}

// --- Aprire il calendario giusto ----------------------------------------------------------

export type TipoCalendario = 'google' | 'apple' | 'outlook' | 'altro';
/** `web-telefono`: il sito in una finestra stretta, dove Google non offre l'aggiunta. */
export type Dispositivo = 'ios' | 'android' | 'web' | 'web-telefono';

export const tipiCalendario: readonly {
  tipo: TipoCalendario;
  titolo: string;
  /** Il nome proposto. */
  nome: string;
  dove: string;
}[] = [
  { tipo: 'google', titolo: 'Google Calendar', nome: 'Google', dove: 'Si aggiunge dal computer' },
  { tipo: 'apple', titolo: 'Calendario Apple', nome: 'iPhone', dove: 'iPhone, iPad, Mac' },
  { tipo: 'outlook', titolo: 'Outlook', nome: 'Outlook', dove: 'Con l’indirizzo da incollare' },
  { tipo: 'altro', titolo: 'Un altro calendario', nome: '', dove: 'Con l’indirizzo da incollare' },
];

const webcal = (indirizzo: string) => indirizzo.replace(/^https?:/, 'webcal:');

/**
 * Cosa fare con l'indirizzo su questo dispositivo: un collegamento che apre il calendario già
 * pronto, quando c'è, e le parole per chi deve incollarlo. Google aggiunge un calendario
 * dall'indirizzo solo dal computer, non dalle sue app; Outlook non documenta un collegamento.
 */
export function comeAggiungere(
  tipo: TipoCalendario,
  dispositivo: Dispositivo,
  indirizzo: string,
): { apri: { titolo: string; url: string } | null; spiegazione: string } {
  if (tipo === 'apple' && dispositivo !== 'android') {
    return {
      apri: { titolo: 'Apri Calendario', url: webcal(indirizzo) },
      spiegazione:
        dispositivo === 'ios'
          ? 'Si apre Calendario: conferma l’iscrizione.'
          : dispositivo === 'web-telefono'
            ? 'Su iPhone si apre Calendario: conferma l’iscrizione.'
            : 'Su un Mac si apre Calendario: conferma l’iscrizione. Per l’iPhone fallo dall’app sul telefono.',
    };
  }
  if (tipo === 'google' && dispositivo === 'web') {
    return {
      apri: {
        titolo: 'Apri Google Calendar',
        url: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal(indirizzo))}`,
      },
      spiegazione:
        'Conferma l’aggiunta in Google Calendar, dal computer. Poi lo vedi anche sul telefono.',
    };
  }
  const spiegazioni: Record<TipoCalendario, string> = {
    google:
      'Copia l’indirizzo e aprilo sul computer: in Google Calendar scegli Altri calendari, poi Da URL. Dopo lo vedi anche sul telefono.',
    apple:
      'Copia l’indirizzo e aprilo sull’iPhone: in Calendario aggiungi un calendario con iscrizione e incollalo.',
    outlook:
      'Copia l’indirizzo: in Outlook sul web scegli Aggiungi calendario, poi quello dal web, e incollalo.',
    altro:
      'Copia l’indirizzo e incollalo dove il tuo calendario fa aggiungere un altro calendario.',
  };
  return { apri: null, spiegazione: spiegazioni[tipo] };
}

/** "Solo i tuoi appuntamenti, senza i nomi dei clienti". */
export function descrizioneCalendario(c: CalendarioCollegato): string {
  const cosa = c.tutto ? 'Tutto il salone' : 'Solo i tuoi appuntamenti';
  return `${cosa}, ${c.mostraNome ? 'con' : 'senza'} i nomi dei clienti`;
}

/** Il nome proposto, con un numero se c'è già: "iPhone 2". */
export function nomeLibero(proposto: string, calendari: readonly CalendarioCollegato[]): string {
  if (!proposto) return '';
  const presi = new Set(calendari.map((c) => c.nome.trim().toLowerCase()));
  let nome = proposto;
  for (let i = 2; presi.has(nome.toLowerCase()); i += 1) nome = `${proposto} ${i}`;
  return nome;
}

/** L'errore da scrivere sotto il nome; `null` se va bene. */
export function erroreNomeCalendario(nome: string): string | null {
  const n = [...nome.trim()].length;
  if (n === 0) return 'Scrivi un nome per riconoscerlo.';
  return n > lunghezzaNomeCalendario ? `Al massimo ${lunghezzaNomeCalendario} caratteri.` : null;
}

// --- Operazioni ---------------------------------------------------------------------------

export type NuovoCalendario = { nome: string; tutto: boolean; mostraNome: boolean };
export type ModificaCalendario = { id: string; nome: string; mostraNome: boolean };

const base = () => process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';

async function chiama(risposta: PromiseLike<{ data: unknown; error: unknown }>): Promise<unknown> {
  const { data, error } = await risposta;
  if (error) throw error;
  return data;
}

export const leggiCalendari = async (c: ClientSupabase) =>
  daJsonCalendari(await chiama(c.rpc('miei_calendari')));

export const collegaCalendario = async (c: ClientSupabase, p: NuovoCalendario) =>
  daJsonNuovo(
    await chiama(
      c.rpc('collega_calendario', {
        nome: p.nome.trim(),
        tutto: p.tutto,
        mostra_nome: p.mostraNome,
      }),
    ),
    base(),
  );

export const rigeneraCalendario = async (c: ClientSupabase, id: string) =>
  daJsonNuovo(await chiama(c.rpc('rigenera_calendario', { id })), base());

export const cambiaCalendario = async (c: ClientSupabase, p: ModificaCalendario) => {
  await chiama(
    c.rpc('cambia_calendario', { id: p.id, nome: p.nome.trim(), mostra_nome: p.mostraNome }),
  );
};

export const scollegaCalendario = async (c: ClientSupabase, id: string) => {
  await chiama(c.rpc('scollega_calendario', { id }));
};

export type AzioneCalendario = 'collega' | 'rigenera' | 'cambia' | 'scollega';
export type ErroreCalendario = {
  testo: string;
  /** Il calendario può essere nato, o l'indirizzo cambiato, senza che la risposta sia arrivata. */
  incerto: boolean;
};

/**
 * L'errore di un'operazione. Un collegamento interrotto può essere riuscito senza che l'indirizzo sia
 * arrivato: non si ripete da solo (ne nascerebbe un altro), si guarda l'elenco e si rigenera.
 */
export function erroreCalendario(errore: unknown, azione: AzioneCalendario): ErroreCalendario {
  const e = (errore ?? {}) as Parameters<typeof problemaDiRete>[0] & { code?: unknown };
  const certo = (testo: string) => ({ testo, incerto: false });
  if (e?.code === 'senza_rete')
    return certo('Senza rete non si può. Riprova quando torna la connessione.');
  const definitivo = e?.code === 'P0001' || e?.code === '42501';
  if (azione === 'collega' && !definitivo) {
    return {
      testo:
        'La risposta non è arrivata e il calendario può essere nato lo stesso. Guarda l’elenco: se c’è, aprilo e tocca Rigenera l’indirizzo.',
      incerto: true,
    };
  }
  if (azione === 'rigenera' && !definitivo) {
    return {
      testo:
        'La risposta non è arrivata: l’indirizzo di prima può aver già smesso di funzionare. Rigeneralo di nuovo per averne uno che vale.',
      incerto: true,
    };
  }
  if (problemaDiRete(e)) return certo('Connessione assente o lenta. Riprova.');
  const { titolo, testo } = erroreDelSalone(errore);
  return certo(`${titolo}. ${testo}`);
}

export function useCalendari({ attiva }: { attiva: boolean }) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const client = useQueryClient();
  const lettura = useQuery({
    queryKey: chiaviGestionale.calendari(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiCalendari(supabase());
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
    enabled: idUtente !== null && attiva,
    staleTime: 0,
    retry: riprovaSeServe,
  });
  /** Fa un'operazione e rilegge l'elenco, riuscita o no. La risposta resta solo a chi chiama. */
  const esegui = useCallback(
    async <R>(operazione: (c: ClientSupabase) => Promise<R>): Promise<R> => {
      try {
        // Dentro il `try`: anche un rifiuto senza rete rilegge, e se la rete è tornata si riparte.
        if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
        return await operazione(supabase());
      } finally {
        void client.invalidateQueries({ queryKey: chiaviGestionale.calendari(idUtente ?? '') });
      }
    },
    [client, idUtente],
  );
  return { lettura, esegui };
}
