// Dati della prenotazione con TanStack Query: servizi e regole sono pubblici del salone (chiave
// senza account); orari liberi e primi posti dipendono dagli appuntamenti del cliente (un orario
// che si sovrappone a un suo appuntamento non è libero), quindi hanno l'id dell'account nella
// chiave, come ogni dato personale (docs/guida/architettura.md, "Livello dati").
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  appuntamentoAppenaFatto,
  invalidaDopoModifica,
  ricordaAppenaPrenotato,
  riprovaSeServe,
  type DatiPerCache,
} from '@/lib/appuntamenti';
import { adessoServer } from '@/lib/orologio';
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
import { erroreDaVerificare, prenota, prenotaConChiunque, prenotazioneRegistrata } from './prenota';

/** Oltre queste pagine lette, l'aggiornamento ogni minuto si ferma (restano primo piano e cambi). */
const pagineAggiornateOgniMinuto = 3;

export * from './catalogo';
export * from './errori';
export * from './orari';
export * from './prenota';
export * from './testi';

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

type Pagina = {
  /** Primo giorno del blocco nel calendario del salone (stimato con l'ora del server). */
  dal: string;
  orari: OrarioLibero[];
  /** Il server ha rifiutato il blocco (oltre i giorni che accetta): non si va avanti. */
  ultima?: boolean;
};

/** Oggi nel calendario del salone, con l'ora del server (src/lib/orologio.ts). */
function oggiSalone(fuso: string): string {
  return dataLocale(adessoServer(), fuso);
}

/**
 * Orari liberi a blocchi di 14 giorni: il primo da oggi, i successivi scorrendo la striscia dei
 * giorni (`fetchNextPage`), mai oltre i giorni prenotabili. `regole` serve a contare i giorni nel
 * fuso del salone; finché non c'è, non si legge.
 *
 * Il primo blocco non manda `dal`: il server usa il suo "oggi", giusto anche se il telefono ha
 * l'ora sbagliata. I successivi contano i giorni con l'ora del server (`adessoServer`) e si
 * sovrappongono di un giorno al blocco prima, così uno scarto residuo (sul sito, o prima della
 * prima risposta) non fa mai sparire un giorno; i doppioni li toglie `orariDellePagine`. Un blocco
 * che il server rifiuta (`parametri_non_validi`: data prima del suo oggi o troppo avanti) chiude
 * la lettura invece di dare errore.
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
      const richiesta = {
        servizio: s.servizio,
        barbiere: s.barbiere,
        ignora: s.ignora ?? null,
        fuso: r.fuso,
      };
      if (pageParam === null) {
        const orari = await leggiOrariLiberi(supabase(), { ...richiesta, dal: null });
        return { dal: oggiSalone(r.fuso), orari };
      }
      try {
        const orari = await leggiOrariLiberi(supabase(), { ...richiesta, dal: pageParam });
        return { dal: pageParam, orari };
      } catch (errore) {
        if ((errore as { hint?: unknown } | null)?.hint === 'parametri_non_validi') {
          return { dal: pageParam, orari: [], ultima: true };
        }
        throw errore;
      }
    },
    getNextPageParam: (ultima) => {
      if (ultima.ultima) return undefined;
      const r = regole as RegolePrenotazione;
      const prossimo = aggiungiGiorni(ultima.dal, giorniPerBlocco - 1);
      const ultimoGiorno = aggiungiGiorni(oggiSalone(r.fuso), r.giorniPrenotabili);
      return prossimo <= ultimoGiorno ? prossimo : undefined;
    },
    refetchInterval: (query) =>
      opzioni.aggiorna && (query.state.data?.pages.length ?? 0) <= pagineAggiornateOgniMinuto
        ? intervalloOrari
        : false,
    staleTime: intervalloOrari,
    retry: riprovaSeServe,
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
    retry: riprovaSeServe,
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
  /** Per mettere subito il nuovo appuntamento nella cache (conferma e card della Home). */
  perCache?: DatiPerCache;
};

/** Prenota; un secondo tocco mentre la prima richiesta è in corso va ignorato dalla schermata. */
export function usePrenota() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (r: RichiestaPrenotazione) => {
      try {
        if (r.barbieri.length === 1) {
          const barbiere = r.barbieri[0] as string;
          const id = await prenota(supabase(), {
            servizio: r.servizio,
            barbiere,
            inizio: r.inizio,
          });
          return { id, barbiere };
        }
        return await prenotaConChiunque(supabase(), r);
      } catch (errore) {
        // Risposta persa dopo un inserimento riuscito: il cliente deve vedere il successo.
        if (erroreDaVerificare(errore)) {
          const registrata = await prenotazioneRegistrata(supabase(), r);
          if (registrata) return registrata;
        }
        throw errore;
      }
    },
    // Il nuovo appuntamento entra subito nella cache, anche se il cliente ha già lasciato il
    // passo: la conferma e la card della Home lo mostrano anche se la rilettura fallisce. La
    // notifica di conferma invece si zittisce solo dove l'esito si vede (callback di `mutate`).
    onSuccess: ({ id, barbiere }, r) => {
      if (!idUtente || !r.perCache) return;
      ricordaAppenaPrenotato(
        client,
        idUtente,
        appuntamentoAppenaFatto(r.perCache, {
          id,
          barbiere,
          inizio: r.inizio,
          sostituisceId: null,
        }),
      );
    },
    // Senza aspettare le riletture: la conferma non dipende da letture che non le servono.
    onSettled: () => {
      void invalidaDopoModifica(client);
    },
  });
}
