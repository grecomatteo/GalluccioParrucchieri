// Dati della prenotazione con TanStack Query: servizi e regole sono pubblici del salone (chiave
// senza account); orari liberi e primi posti dipendono dagli appuntamenti del cliente (un orario
// che si sovrappone a un suo appuntamento non è libero), quindi hanno l'id dell'account nella
// chiave, come ogni dato personale (docs/guida/architettura.md, "Livello dati").
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { invalidaDopoModifica } from '@/lib/appuntamenti';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import {
  leggiBarbieriServizi,
  leggiRegole,
  leggiServizi,
  type RegolePrenotazione,
} from './catalogo';
import {
  aggiungiGiorni,
  dataLocale,
  giorniPerBlocco,
  leggiOrariLiberi,
  leggiPrimiPostiLiberi,
  type OrarioLibero,
} from './orari';
import { prenota, prenotaConChiunque } from './prenota';

export * from './catalogo';
export * from './errori';
export * from './orari';
export * from './prenota';

/** Gli orari si rileggono ogni minuto finché il passo 2 è aperto (specifica, "Prenotare"). */
export const intervalloOrari = 60 * 1000;

type Scelta = { servizio: string; barbiere: string | null; ignora?: string | null };

export const chiaviPrenotazione = {
  servizi: ['salone', 'servizi'] as const,
  barbieriServizi: ['salone', 'barbieri-servizi'] as const,
  regole: ['salone', 'regole'] as const,
  orari: (idUtente: string, s: Scelta) =>
    [
      'prenotazione',
      'orari',
      idUtente,
      s.servizio,
      s.barbiere ?? 'chiunque',
      s.ignora ?? '',
    ] as const,
  primi: (idUtente: string, s: Scelta) =>
    [
      'prenotazione',
      'primi',
      idUtente,
      s.servizio,
      s.barbiere ?? 'chiunque',
      s.ignora ?? '',
    ] as const,
};

export function useServizi() {
  return useQuery({
    queryKey: chiaviPrenotazione.servizi,
    queryFn: () => leggiServizi(supabase()),
  });
}

export function useBarbieriServizi() {
  return useQuery({
    queryKey: chiaviPrenotazione.barbieriServizi,
    queryFn: () => leggiBarbieriServizi(supabase()),
  });
}

export function useRegole() {
  return useQuery({ queryKey: chiaviPrenotazione.regole, queryFn: () => leggiRegole(supabase()) });
}

type Pagina = { dal: string; orari: OrarioLibero[] };

/**
 * Orari liberi a blocchi di 14 giorni: il primo da oggi, i successivi scorrendo la striscia dei
 * giorni (`fetchNextPage`), mai oltre i giorni prenotabili. `regole` serve a contare i giorni nel
 * fuso del salone; finché non c'è, non si legge.
 */
export function useOrariLiberi(
  scelta: Scelta | null,
  regole: RegolePrenotazione | undefined,
  opzioni: { aggiorna?: boolean } = {},
) {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  return useInfiniteQuery({
    queryKey: chiaviPrenotazione.orari(idUtente ?? '', scelta ?? { servizio: '', barbiere: null }),
    enabled: idUtente !== null && scelta !== null && regole !== undefined,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<Pagina> => {
      const s = scelta as Scelta;
      const r = regole as RegolePrenotazione;
      // Il primo blocco parte da "oggi" del server; il telefono può avere l'ora sbagliata.
      const dal = pageParam ?? dataLocale(new Date(), r.fuso);
      const orari = await leggiOrariLiberi(supabase(), {
        servizio: s.servizio,
        barbiere: s.barbiere,
        dal: pageParam,
        ignora: s.ignora ?? null,
      });
      return { dal, orari };
    },
    getNextPageParam: (ultima) => {
      const r = regole as RegolePrenotazione;
      const prossimo = aggiungiGiorni(ultima.dal, giorniPerBlocco);
      const ultimoGiorno = aggiungiGiorni(dataLocale(new Date(), r.fuso), r.giorniPrenotabili);
      return prossimo <= ultimoGiorno ? prossimo : undefined;
    },
    refetchInterval: opzioni.aggiorna ? intervalloOrari : false,
    staleTime: intervalloOrari,
  });
}

export function usePrimiPostiLiberi(scelta: Scelta | null, opzioni: { aggiorna?: boolean } = {}) {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviPrenotazione.primi(idUtente ?? '', scelta ?? { servizio: '', barbiere: null }),
    enabled: idUtente !== null && scelta !== null,
    queryFn: () => {
      const s = scelta as Scelta;
      return leggiPrimiPostiLiberi(supabase(), {
        servizio: s.servizio,
        barbiere: s.barbiere,
        ignora: s.ignora ?? null,
      });
    },
    refetchInterval: opzioni.aggiorna ? intervalloOrari : false,
    staleTime: intervalloOrari,
  });
}

/** Tutti gli orari delle pagine lette, senza doppioni (due blocchi possono toccarsi). */
export function orariDellePagine(pagine: Pagina[] | undefined): OrarioLibero[] {
  const visti = new Set<string>();
  const orari: OrarioLibero[] = [];
  for (const pagina of pagine ?? []) {
    for (const o of pagina.orari) {
      const chiave = `${o.barbiereId}|${o.inizio.getTime()}`;
      if (visti.has(chiave)) continue;
      visti.add(chiave);
      orari.push(o);
    }
  }
  return orari;
}

type RichiestaPrenotazione = {
  servizio: string;
  inizio: Date;
  /** Il barbiere scelto, oppure i barbieri liberi a quell'ora con "Chiunque" (in ordine). */
  barbieri: string[];
};

/** Prenota; un secondo tocco mentre la prima richiesta è in corso va ignorato dalla schermata. */
export function usePrenota() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (r: RichiestaPrenotazione) => {
      if (r.barbieri.length === 1) {
        const barbiere = r.barbieri[0] as string;
        const id = await prenota(supabase(), { servizio: r.servizio, barbiere, inizio: r.inizio });
        return { id, barbiere };
      }
      return prenotaConChiunque(supabase(), r);
    },
    onSettled: () => invalidaDopoModifica(client),
  });
}
