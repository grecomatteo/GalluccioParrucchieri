// Gli appuntamenti del cliente con TanStack Query. Dopo una prenotazione, uno spostamento o una
// disdetta si invalida tutto ciò che parla di appuntamenti (elenco, card della Home) e gli orari
// liberi: l'orario lasciato torna libero, quello preso sparisce.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type Query,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';

import { adessoServer } from '@/lib/orologio';
import { chiaviSalone, type ProssimoAppuntamento } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { entro, secondiInvio, secondiVerifica } from '@/lib/tempo-massimo';

import {
  annullaAppuntamento,
  spostaConChiunque,
  spostamentoDaVerificare,
  spostamentoRegistrato,
} from './azioni';
import { leggiMieiAppuntamenti, limiteDaRegole, type Appuntamento } from './lettura';

export * from './azioni';
export * from './lettura';
export * from './ridisegna';
export * from './testi';

export const chiaviAppuntamenti = {
  /** Radice comune: comprende anche `['appuntamenti', 'prossimo', idUtente]` della Home. */
  tutti: ['appuntamenti'] as const,
  miei: (idUtente: string) => ['appuntamenti', 'miei', idUtente] as const,
};

/**
 * Dopo ogni cambio: elenco, card della Home e orari liberi si rileggono. `spostato`: il vecchio
 * appuntamento di uno spostamento riuscito, le cui letture il server ormai rifiuta.
 */
export function invalidaDopoModifica(client: QueryClient, spostato?: string): Promise<void> {
  return Promise.all([
    client.invalidateQueries({ queryKey: chiaviAppuntamenti.tutti }),
    client.invalidateQueries({
      queryKey: ['prenotazione'],
      ...(spostato && { predicate: (q) => !ignora(q, spostato) }),
    }),
  ]).then(() => undefined);
}

/** Una lettura di orari liberi fatta "ignorando" quell'appuntamento (`chiaviPrenotazione`). */
const ignora = (q: Query, id: string) => q.queryKey[0] === 'prenotazione' && q.queryKey[5] === id;

/**
 * Subito dopo una prenotazione riuscita: il nuovo appuntamento entra nella cache dei miei
 * appuntamenti, costruito con i dati che la schermata già ha, e la cache resta da rileggere.
 * Così la conferma lo mostra subito, anche se la rilettura è lenta o fallisce (la rete cade dopo
 * la prenotazione); appena la rilettura riesce, valgono i dati del server. Se la cache non c'era,
 * si lascia leggere al server l'elenco intero: un elenco con il solo nuovo sembrerebbe completo.
 */
export function ricordaAppenaPrenotato(client: QueryClient, idUtente: string, nuovo: Appuntamento) {
  const chiave = chiaviAppuntamenti.miei(idUtente);
  if (client.getQueryData(chiave) === undefined) return;
  client.setQueryData<Appuntamento[]>(chiave, (vecchi) => [
    ...(vecchi ?? []).filter((a) => a.id !== nuovo.id),
    nuovo,
  ]);
  void client.invalidateQueries({ queryKey: chiave, refetchType: 'none' });
  ricordaProssimo(client, idUtente, nuovo);
}

/**
 * Ciò che la schermata sa già dell'appuntamento appena prenotato o spostato: viaggia con la
 * richiesta, così la cache si aggiorna nel `onSuccess` dell'hook anche se la schermata non c'è più
 * (TanStack Query non chiama le callback di `mutate` di un componente smontato).
 */
export type DatiPerCache = {
  servizio: { id: string; nome: string; durataMinuti: number; prezzoCentesimi: number };
  /** I nomi dei barbieri, per quello che il server assegna con "Chiunque". */
  nomiBarbieri: ReadonlyMap<string, string>;
  oreLimite: number | null | undefined;
  /**
   * Minuti di ogni barbiere all'orario scelto, dalle fini degli orari liberi (0040: la durata può
   * cambiare da barbiere a barbiere). Senza, la durata del servizio.
   */
  durate?: ReadonlyMap<string, number>;
};

/** Il nuovo appuntamento nella forma dell'elenco, con il prezzo del listino di adesso. */
export function appuntamentoAppenaFatto(
  d: DatiPerCache,
  nuovo: { id: string; barbiere: string; inizio: Date; sostituisceId: string | null },
): Appuntamento {
  return {
    id: nuovo.id,
    inizio: nuovo.inizio,
    fine: new Date(
      nuovo.inizio.getTime() + (d.durate?.get(nuovo.barbiere) ?? d.servizio.durataMinuti) * 60_000,
    ),
    stato: 'prenotato',
    motivo: null,
    spostato: nuovo.sostituisceId !== null,
    sostituisceId: nuovo.sostituisceId,
    prezzoCentesimi: d.servizio.prezzoCentesimi,
    servizio: { id: d.servizio.id, nome: d.servizio.nome, attivo: true },
    barbiere: {
      id: nuovo.barbiere,
      nome: d.nomiBarbieri.get(nuovo.barbiere) ?? 'Barbiere',
      attivo: true,
    },
    modificabileFino: limiteDaRegole(nuovo.inizio, d.oreLimite),
  };
}

/**
 * Anche la card della Home ha la sua cache: se la rilettura non riesce (rete caduta subito dopo)
 * deve mostrare il nuovo appuntamento, non il niente o uno che viene dopo. Senza cache la legge
 * il server.
 */
function ricordaProssimo(client: QueryClient, idUtente: string, nuovo: Appuntamento) {
  const chiave = chiaviSalone.prossimoAppuntamento(idUtente);
  const ora = client.getQueryData<ProssimoAppuntamento | null>(chiave);
  if (ora === undefined) return;
  // Spostato proprio quello della card: il prossimo ora è il primo dell'elenco aggiornato (il
  // nuovo può essere andato dopo un altro appuntamento).
  if (ora && nuovo.sostituisceId !== null && ora.id === nuovo.sostituisceId) {
    client.setQueryData<ProssimoAppuntamento | null>(chiave, primoDaMiei(client, idUtente));
  } else if (ora && ora.id !== nuovo.id && ora.inizio <= nuovo.inizio) {
    return;
  } else {
    client.setQueryData<ProssimoAppuntamento | null>(chiave, comeProssimo(nuovo));
  }
  void client.invalidateQueries({ queryKey: chiave, refetchType: 'none' });
}

/** Il primo appuntamento prenotato non ancora finito della cache dell'elenco, per la Home. */
function primoDaMiei(client: QueryClient, idUtente: string): ProssimoAppuntamento | null {
  const adesso = adessoServer().getTime();
  const primo = client
    .getQueryData<Appuntamento[]>(chiaviAppuntamenti.miei(idUtente))
    ?.filter((a) => a.stato === 'prenotato' && a.fine.getTime() > adesso)
    .sort((x, y) => x.inizio.getTime() - y.inizio.getTime())[0];
  return primo ? comeProssimo(primo) : null;
}

/** Un appuntamento dell'elenco nella forma della card della Home. */
function comeProssimo(a: Appuntamento): ProssimoAppuntamento {
  return {
    id: a.id,
    inizio: a.inizio,
    fine: a.fine,
    servizio: a.servizio.nome,
    barbiere: a.barbiere.nome,
    prezzoCentesimi: a.prezzoCentesimi,
    servizioAttivo: a.servizio.attivo,
  };
}

/**
 * Nuovi tentativi solo quando possono servire (rete, server occupato). Un rifiuto del database
 * (`P0001` con un codice, `42501` senza accesso, `PGRST301`/`PGRST303` token scaduto) darebbe lo
 * stesso esito: si mostra subito.
 */
export function riprovaSeServe(tentativi: number, errore: unknown): boolean {
  const codice = (errore as { code?: unknown } | null)?.code;
  if (['P0001', '42501', '23P01', 'PGRST301', 'PGRST303'].includes(codice as string)) return false;
  return tentativi < 2;
}

export function useMieiAppuntamenti() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviAppuntamenti.miei(idUtente ?? ''),
    queryFn: () => leggiMieiAppuntamenti(supabase()),
    enabled: idUtente !== null,
    retry: riprovaSeServe,
  });
}

/**
 * Disdetta. Anche se il server rifiuta, si rilegge: il rifiuto dice che i dati erano vecchi. Le
 * riletture partono senza essere aspettate: l'esito arriva alla schermata subito.
 */
/** Errori dopo i quali la disdetta può essere arrivata al server anche se la risposta no. */
function forseArrivata(errore: unknown): boolean {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown };
  if (['42501', 'PGRST301', 'PGRST303'].includes(e.code as string)) return false;
  if (e.code === 'P0001') return e.hint === 'non_annullabile';
  return true;
}

/**
 * Disdice. Se la risposta si perde (rete) o il secondo tentativo trova l'appuntamento già
 * annullato, si rilegge l'elenco: se risulta disdetto dal cliente, è un successo, come per la
 * prenotazione (`prenotazioneRegistrata`). Dopo il successo la cache lo segna subito come
 * disdetto, così l'elenco non lo mostra fra i prossimi neanche se la rilettura fallisce.
 */
export function useAnnulla() {
  const client = useQueryClient();
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? '';
  return useMutation({
    mutationFn: async (id: string) => {
      try {
        await entro(secondiInvio, (segnale) => annullaAppuntamento(supabase(), id, segnale));
      } catch (errore) {
        if (!forseArrivata(errore)) throw errore;
        const letti = await entro(secondiVerifica, () => leggiMieiAppuntamenti(supabase())).catch(
          () => null,
        );
        const ora = letti?.find((a) => a.id === id);
        if (ora?.stato === 'annullato' && ora.motivo === 'disdetta_cliente') return;
        throw errore;
      }
    },
    // La notifica "disdetto" si zittisce solo dove l'esito si vede (callback di `mutate` del
    // dettaglio): se la schermata non c'è più, la notifica deve arrivare.
    onSuccess: (_risposta, id) => {
      client.setQueryData<Appuntamento[]>(chiaviAppuntamenti.miei(idUtente), (vecchi) =>
        vecchi?.map((a) =>
          a.id === id
            ? { ...a, stato: 'annullato', motivo: 'disdetta_cliente', modificabileFino: null }
            : a,
        ),
      );
      // La card della Home non deve mostrarlo ancora se la rilettura non riesce: passa al
      // prossimo dopo, preso dall'elenco appena aggiornato (o a nessuno).
      const prossimo = chiaviSalone.prossimoAppuntamento(idUtente);
      if (client.getQueryData<ProssimoAppuntamento | null>(prossimo)?.id === id) {
        client.setQueryData<ProssimoAppuntamento | null>(prossimo, primoDaMiei(client, idUtente));
      }
    },
    onSettled: () => {
      void invalidaDopoModifica(client);
    },
  });
}

export function useSposta() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    /** `barbieri`: quelli liberi a quell'ora, nell'ordine in cui provarli (uno solo se scelto). */
    mutationFn: async (p: {
      id: string;
      inizio: Date;
      barbieri: string[];
      perCache?: DatiPerCache;
    }) => {
      try {
        return await entro(secondiInvio, (segnale) => spostaConChiunque(supabase(), p, segnale));
      } catch (errore) {
        // Risposta persa dopo uno spostamento riuscito: il cliente deve vedere il successo.
        if (spostamentoDaVerificare(errore)) {
          const registrato = await spostamentoRegistrato(supabase(), p.id);
          if (registrato) return registrato;
        }
        throw errore;
      }
    },
    // Una lettura degli orari in corso (o che riproverebbe tra poco, tornata la rete) arriverebbe
    // al server a spostamento fatto, e lui la rifiuterebbe (0.3.0-P24): si ferma prima di spostare.
    // Se lo spostamento non riesce, `onSettled` rilegge tutto.
    onMutate: (p) => client.cancelQueries({ predicate: (q) => ignora(q, p.id) }),
    // Le letture degli orari fatte "ignorando" il vecchio appuntamento non valgono più: ora è
    // annullato e il server le rifiuterebbe (`non_trovato`). Quelle del passo ancora aperto restano
    // ferme: tolte sotto i suoi occhi, il primo disegno le farebbe ripartire (0.3.0-P24). Il
    // vecchio si segna subito come spostato: l'elenco non lo mostra anche se la rilettura fallisce.
    // Il nuovo entra subito nella cache (anche quella della Home), anche se la schermata è già
    // smontata. La notifica "spostato" si zittisce solo nella callback di `mutate` del passo.
    onSuccess: (nuovo, p) => {
      client.removeQueries({
        type: 'inactive',
        predicate: (q) => ignora(q, p.id),
      });
      if (!idUtente) return;
      client.setQueryData<Appuntamento[]>(chiaviAppuntamenti.miei(idUtente), (vecchi) =>
        vecchi?.map((a) =>
          a.id === p.id
            ? { ...a, stato: 'annullato', motivo: 'spostato', modificabileFino: null }
            : a,
        ),
      );
      if (p.perCache) {
        ricordaAppenaPrenotato(
          client,
          idUtente,
          appuntamentoAppenaFatto(p.perCache, { ...nuovo, inizio: p.inizio, sostituisceId: p.id }),
        );
      }
    },
    onSettled: (nuovo, _errore, p) => {
      void invalidaDopoModifica(client, nuovo ? p.id : undefined);
    },
  });
}

/**
 * Per le schermate che aprono un appuntamento per id (conferma, dettaglio): se la cache non lo
 * contiene, la si rilegge una volta anche se è fresca. Può essere di prima che il salone lo creasse
 * o che arrivasse la notifica che lo apre; senza, la schermata aspetterebbe per sempre.
 */
export function useRileggiSeManca(
  miei: ReturnType<typeof useMieiAppuntamenti>,
  trovato: boolean,
): void {
  const daRileggere = !trovato && miei.data !== undefined && !miei.isFetchedAfterMount;
  const { refetch, isFetching } = miei;
  useEffect(() => {
    if (daRileggere && !isFetching) void refetch();
  }, [daRileggere, isFetching, refetch]);
}
