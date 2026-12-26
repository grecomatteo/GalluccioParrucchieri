// Dati del gestionale: le letture dell'agenda con TanStack Query e la cache condivisa di
// src/lib/dati/. Ogni argomento ha il suo file (agenda, appuntamento, orari, operazioni; poi
// clienti, chiusure, serie, orari del salone… con le PR dei prossimi thread). Guida:
// docs/guida/gestionale.md, "Dati dell'agenda".
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { riprovaSeServe } from '@/lib/appuntamenti';
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import type { Json } from '@/lib/database.types';

import { condividiAgenda, dataValida, leggiAgenda, type Agenda } from './agenda';
import { leggiAnnullati } from './annullati';
import { leggiDettaglio } from './appuntamento';
import { attesaRicerca, cercaClienti, testoDaCercare } from './clienti';
import { attesaElenco, leggiElenco, type FiltroClienti } from './elenco-clienti';
import {
  giornataFinita,
  avvisoGiornate,
  leggiFineGiornata,
  leggiGiornateDaConfermare,
  type AvvisoGiornata,
} from './fine-giornata';
import { useMinuto, useOggiNelSalone } from './adesso';
import { chiaviGestionale, type RichiestaAgenda, type RichiestaOrariLiberi } from './chiavi';
import { leggiNumeri, type NumeriSalone, type PeriodoNumeri } from './numeri';
import { segnaEsitoLettura } from './operazioni';
import { leggiOrariLiberiSalone } from './orari';
import { leggiScheda, leggiStoria } from './scheda-cliente';

export * from './accessi';
export { useMinutoSalone } from './adesso';
export * from './agenda';
export * from './apri';
export * from './annullati';
export * from './appuntamento';
export * from './avvisi';
export * from './avvisi-scritti';
export * from './avvisi-testo';
export * from './avvisi-telegram';
export * from './barbieri';
export * from './calendari';
export * from './carta';
export * from './categorie';
export * from './codice-premio';
export * from './collega';
export * from './dettaglio';
export * from './chiavi';
export * from './chiusure';
export * from './clienti';
export * from './contenuti';
export * from './elenco-clienti';
export * from './errori';
export * from './file-foto';
export * from './fine-giornata';
export * from './griglia';
export * from './impostazioni';
export * from './operazioni';
export * from './lavori';
export * from './numeri';
export * from './nuovo';
export * from './orari';
export * from './scheda-cliente';
export * from './serie';
export * from './servizi';
export * from './settimana';
export * from './tempo-reale';
export * from './timbri';
export * from './valori-salone';
export * from './vetrina';

/**
 * Ogni quanto si rilegge l'agenda aperta: il ripiego del tempo reale (T3-03, `tempo-reale.ts`),
 * che rilegge subito solo il pezzo cambiato. Vale anche come freschezza: un giorno letto da meno di un
 * minuto, prelettura compresa, si mostra senza rileggerlo.
 */
export const intervalloAgenda = 60 * 1000;

/**
 * `attiva`: la schermata è in primo piano. Solo allora si rilegge ogni minuto e al ritorno
 * dell'app in primo piano; un'agenda rimasta sotto un'altra schermata non consuma rete né
 * batteria.
 */
export type OpzioniLettura = { attiva: boolean };

/**
 * Ogni lettura del gestionale dice se la rete c'è (per "senza rete si legge e basta") e, se il
 * database risponde "Solo il salone", fa rileggere il ruolo: la guardia porta al menu del cliente.
 */
async function leggiERegistra<T>(
  client: QueryClient,
  idUtente: string,
  leggi: () => Promise<T>,
): Promise<T> {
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

function opzioniAgenda(client: QueryClient, idUtente: string, r: RichiestaAgenda) {
  return {
    queryKey: chiaviGestionale.agenda(idUtente, r),
    queryFn: () => leggiERegistra(client, idUtente, () => leggiAgenda(supabase(), r)),
    structuralSharing: (vecchia: unknown, nuova: unknown) =>
      condividiAgenda(vecchia, nuova as Agenda),
    staleTime: intervalloAgenda,
    retry: riprovaSeServe,
  };
}

/**
 * L'agenda di uno o più giorni (`giorni` da 1 a 7). Cambiando giorno restano i dati del giorno
 * prima (`isPlaceholderData`) finché arriva la lettura nuova: la griglia non lampeggia, i blocchi
 * si attenuano (specifica, "Skeleton"). Con l'agenda attiva si preleggono il periodo prima e
 * quello dopo, così le frecce e lo scorrimento mostrano subito il giorno vicino (cambio di giorno
 * entro 300 ms, regola 16).
 *
 * Con la lettura fallita e i dati di prima (`isError` con `data`), l'agenda mostra "Dati non
 * aggiornati"; `useSoloLettura()` dice se spegnere i pulsanti che scrivono.
 */
export function useAgenda(r: RichiestaAgenda | null, { attiva }: OpzioniLettura) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  const richiesta = r ?? { dal: '' };
  const base = opzioniAgenda(client, idUtente ?? '', richiesta);
  return useQuery({
    ...base,
    // La prelettura parte da qui e non da un effetto sullo stato della lettura: leggere
    // `isSuccess` nell'hook farebbe ridisegnare la schermata solo quando cambia quello (TanStack
    // Query ridisegna per le proprietà lette), e un errore arrivato subito non si vedrebbe.
    queryFn: async () => {
      const agenda = await base.queryFn();
      if (attiva && idUtente) prelegiVicine(client, idUtente, richiesta);
      return agenda;
    },
    enabled: idUtente !== null && r !== null && dataValida(r.dal),
    // Solo i dati dello stesso account: se al suo posto ne entra un altro con l'agenda aperta, i
    // dati di prima non si mostrano nemmeno come segnaposto.
    placeholderData: (prima: Agenda | undefined, letturaPrima) =>
      letturaPrima?.queryKey[1] === idUtente ? prima : undefined,
    refetchInterval: attiva ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
  });
}

/**
 * Il periodo prima e quello dopo, se non sono già in cache da meno di `freschezzaVicine`: la
 * rilettura di ogni minuto riguarda solo il giorno mostrato, e un vicino un po' vecchio si mostra
 * subito e si rilegge appena lo si apre.
 */
const freschezzaVicine = 5 * 60 * 1000;

function prelegiVicine(client: QueryClient, idUtente: string, r: RichiestaAgenda) {
  const passo = r.giorni ?? 1;
  for (const verso of [-1, 1]) {
    const vicina = { ...r, dal: aggiungiGiorni(r.dal, verso * passo) };
    void client.prefetchQuery({
      ...opzioniAgenda(client, idUtente, vicina),
      staleTime: freschezzaVicine,
    });
  }
}

/**
 * Gli annullati di un giorno (filtro "Annullati" dell'elenco), letti solo quando servono
 * (`abilitata`). Sotto la chiave delle agende: le modifiche che rileggono l'agenda rileggono
 * anche questi. Durante il cambio di giorno resta il giorno di prima come segnaposto (la
 * schermata lo scarta se `dal` non è il giorno mostrato).
 */
export function useAnnullati(
  dal: string | null,
  { attiva, abilitata }: OpzioniLettura & { abilitata: boolean },
) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.annullati(idUtente ?? '', dal ?? ''),
    queryFn: () =>
      leggiERegistra(client, idUtente as string, () => leggiAnnullati(supabase(), dal as string)),
    enabled: abilitata && idUtente !== null && dal !== null && dataValida(dal),
    staleTime: intervalloAgenda,
    retry: riprovaSeServe,
    placeholderData: (prima, letturaPrima) =>
      letturaPrima?.queryKey[1] === idUtente ? prima : undefined,
    refetchInterval: attiva && abilitata ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva && abilitata ? 'always' : false,
  });
}

/** I giorni ancora da confermare (e, per il proprietario, gli appuntamenti oltre il limite). */
export function useGiornateDaConfermare({ attiva }: OpzioniLettura) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.daConfermare(idUtente ?? ''),
    queryFn: () =>
      leggiERegistra(client, idUtente as string, () => leggiGiornateDaConfermare(supabase())),
    enabled: idUtente !== null,
    staleTime: intervalloAgenda,
    refetchInterval: attiva ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
    retry: riprovaSeServe,
  });
}

/**
 * Ogni quanto si rileggono i numeri aperti. Non seguono i segnali del tempo reale
 * (`chiaveContieneGiorno` li salta): il conto di un anno a ogni prenotazione sarebbe lavoro sprecato.
 */
const intervalloNumeri = 5 * 60 * 1000;

/**
 * I numeri del salone in un periodo; `dal` è il suo primo giorno (`confiniPeriodo`). Cambiando
 * periodo resta la risposta di prima (`isPlaceholderData`): la schermata ne usa solo il primo
 * giorno del salone, per fermare le frecce, mai i conti sotto il titolo di un altro periodo.
 */
export function useNumeriSalone(
  periodo: PeriodoNumeri,
  dal: string | null,
  { attiva }: OpzioniLettura,
) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.numeri(idUtente ?? '', periodo, dal ?? ''),
    queryFn: () =>
      leggiERegistra(client, idUtente as string, () =>
        leggiNumeri(supabase(), periodo, dal as string),
      ),
    enabled: idUtente !== null && dal !== null && attiva,
    staleTime: intervalloAgenda,
    refetchInterval: attiva ? intervalloNumeri : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
    retry: riprovaSeServe,
    placeholderData: (prima: NumeriSalone | undefined, letturaPrima) =>
      letturaPrima?.queryKey[1] === idUtente ? prima : undefined,
  });
}

/** Gli appuntamenti già iniziati di un giorno, per dire chi è venuto. */
export function useFineGiornata(giorno: string | null, { attiva }: OpzioniLettura) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.fineGiornata(idUtente ?? '', giorno ?? ''),
    queryFn: () =>
      leggiERegistra(client, idUtente as string, () =>
        leggiFineGiornata(supabase(), giorno as string),
      ),
    enabled: idUtente !== null && giorno !== null && dataValida(giorno),
    staleTime: intervalloAgenda,
    refetchInterval: attiva ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
    retry: riprovaSeServe,
  });
}

/**
 * L'avviso dei giorni da confermare, `null` se non c'è niente da dire (o non si sa ancora). La
 * giornata di oggi si legge solo se ha già qualcosa da confermare: serve a sapere se è finita.
 * `scelto` è il giorno scelto in agenda: se è da confermare si apre quello.
 */
export function useAvvisoGiornate(
  fuso: string | undefined,
  attiva: boolean,
  scelto?: string | null,
): AvvisoGiornata | null {
  const oggi = useOggiNelSalone(fuso, attiva);
  const adesso = useMinuto(attiva);
  const giornate = useGiornateDaConfermare({ attiva }).data?.giornate;
  const oggiAperta = oggi !== null && giornate?.some((g) => g.giorno === oggi) === true;
  const diOggi = useFineGiornata(oggiAperta ? oggi : null, { attiva }).data;
  if (!giornate || !oggi) return null;
  return avvisoGiornate(giornate, oggi, oggiAperta && giornataFinita(diOggi, adesso), scelto);
}

/**
 * Il dettaglio di un appuntamento. Si rilegge a ogni apertura (la versione deve essere quella di
 * adesso, o la modifica torna `appuntamento_cambiato`), mostrando subito quello già letto.
 */
export function useDettaglioAppuntamento(id: string | null, { attiva }: OpzioniLettura) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.appuntamento(idUtente ?? '', id ?? ''),
    queryFn: () =>
      leggiERegistra(client, idUtente as string, () => leggiDettaglio(supabase(), id as string)),
    enabled: idUtente !== null && id !== null,
    staleTime: 0,
    refetchInterval: attiva ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
    retry: riprovaSeServe,
  });
}

/**
 * L'elenco dei clienti a pagine. Il testo si cerca 300 ms dopo l'ultima lettera, pulito come in
 * "Chi viene?"; se non basta (una lettera, due cifre) valgono tutti. Mentre si scrive restano i
 * risultati di prima (`isPlaceholderData`), cambiando filtro no: chi non c'entra non si vede mai
 * sotto il filtro nuovo. Letto solo con la schermata in primo piano.
 */
export function useElencoClienti(
  scritto: string,
  filtro: FiltroClienti,
  { attiva }: OpzioniLettura,
) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  const pulito = testoDaCercare(scritto);
  const [cercato, setCercato] = useState(pulito);
  useEffect(() => {
    // Svuotato il campo, tutti subito.
    const t = setTimeout(() => setCercato(pulito), pulito === null ? 0 : attesaElenco);
    return () => clearTimeout(t);
  }, [pulito]);
  const lettura = useInfiniteQuery({
    queryKey: chiaviGestionale.elencoClienti(idUtente ?? '', filtro, cercato ?? ''),
    queryFn: ({ pageParam, signal }) =>
      leggiERegistra(client, idUtente as string, () =>
        leggiElenco(supabase(), { testo: cercato, filtro, dopo: pageParam }, signal),
      ),
    initialPageParam: null as Json,
    getNextPageParam: (ultima) => ultima.dopo,
    enabled: idUtente !== null && attiva,
    staleTime: intervalloAgenda,
    retry: riprovaSeServe,
    placeholderData: (prima, letturaPrima) =>
      letturaPrima?.queryKey[1] === idUtente && letturaPrima.queryKey[3] === filtro
        ? prima
        : undefined,
  });
  return { lettura, cercato };
}

/**
 * La scheda di un cliente. Come il dettaglio, si rilegge a ogni apertura mostrando subito quella
 * già letta; `non_trovato` con i dati in cache vuol dire che nel frattempo il cliente è sparito.
 */
export function useSchedaCliente(id: string | null, { attiva }: OpzioniLettura) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.scheda(idUtente ?? '', id ?? ''),
    queryFn: () =>
      leggiERegistra(client, idUtente as string, () => leggiScheda(supabase(), id as string)),
    enabled: idUtente !== null && id !== null,
    staleTime: 0,
    refetchInterval: attiva ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
    retry: riprovaSeServe,
  });
}

/** Lo storico del cliente a pagine, dal più recente. */
export function useStoriaCliente(id: string | null, { attiva }: OpzioniLettura) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useInfiniteQuery({
    queryKey: chiaviGestionale.storia(idUtente ?? '', id ?? ''),
    queryFn: ({ pageParam }) =>
      leggiERegistra(client, idUtente as string, () =>
        leggiStoria(supabase(), id as string, pageParam),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.primaDi,
    enabled: idUtente !== null && id !== null,
    staleTime: 0,
    refetchInterval: attiva ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
    retry: riprovaSeServe,
  });
}

/** Gli orari liberi di un barbiere in un giorno, per segnare o spostare un appuntamento. */
export function useOrariLiberiSalone(r: RichiestaOrariLiberi | null, { attiva }: OpzioniLettura) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  const richiesta = r ?? { servizio: '', barbiere: '', giorno: '' };
  return useQuery({
    queryKey: chiaviGestionale.orariLiberi(idUtente ?? '', richiesta),
    queryFn: () =>
      leggiERegistra(client, idUtente as string, () =>
        leggiOrariLiberiSalone(supabase(), richiesta),
      ),
    enabled: idUtente !== null && r !== null,
    // Solo per sapere quanto era alta la lista: sono gli orari di un altro giorno, non da toccare.
    placeholderData: keepPreviousData,
    staleTime: intervalloAgenda,
    refetchInterval: attiva ? intervalloAgenda : false,
    refetchOnWindowFocus: attiva ? 'always' : false,
    retry: riprovaSeServe,
  });
}

/**
 * "Chi viene?": cerca 150 ms dopo l'ultima lettera, con il testo pulito (`testoDaCercare`); un
 * testo che non basta non cerca. La ricerca superata da quella della lettera dopo si annulla (il
 * segnale di TanStack Query), e intanto restano i risultati di prima (`isPlaceholderData`): la
 * lista non sparisce a ogni lettera.
 */
export function useCercaClienti(scritto: string) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const pulito = testoDaCercare(scritto);
  const [ultimo, setUltimo] = useState(pulito);
  useEffect(() => {
    if (pulito === null) return;
    const t = setTimeout(() => setUltimo(pulito), attesaRicerca);
    return () => clearTimeout(t);
  }, [pulito]);
  // Un testo che non basta azzera subito, senza aspettare.
  const testo = pulito === null ? null : ultimo;
  const lettura = useQuery({
    queryKey: chiaviGestionale.clienti(idUtente ?? '', testo ?? ''),
    queryFn: ({ signal }) => cercaClienti(supabase(), testo as string, signal),
    enabled: idUtente !== null && testo !== null,
    staleTime: 30_000,
    retry: riprovaSeServe,
    placeholderData: keepPreviousData,
  });
  return {
    /** Il testo dei risultati mostrati (per le lettere in oro), o null. */
    cercato: testo,
    /** Si sta aspettando: l'attesa dopo l'ultima lettera o la risposta. */
    inAttesa: pulito !== null && (pulito !== testo || lettura.isFetching),
    lettura,
    attiva: pulito !== null,
  };
}
