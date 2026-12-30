// Le modifiche dello staff all'agenda: solo con le funzioni `salone_*` (0032, 0033), che seguono
// l'ordine dei lock, decidono i messaggi al cliente e scrivono il registro. Qui le chiamate, la
// regola "senza rete si legge e basta" e l'aggiornamento della cache dopo ogni modifica.
import {
  onlineManager,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { problemaDiRete } from '@/lib/accesso/errori';
import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import type { Agenda, StatoAppuntamento } from './agenda';
import { chiaviGestionale } from './chiavi';
import { rifiutoLocale } from './errori';

// --- Senza rete ---------------------------------------------------------------------------
//
// Sul telefono nessuno dice all'app se la rete c'è (niente NetInfo): lo dice l'ultima lettura del
// gestionale. Se è fallita per la rete, l'agenda mostra i dati di prima con "Dati non aggiornati",
// i pulsanti che scrivono si spengono e una scrittura viene rifiutata prima di partire: nessuna
// modifica in coda, che al ritorno della rete potrebbe sovrapporsi a una prenotazione (specifica,
// "Senza rete"). Sul sito vale anche quello che dice il browser.

let senzaRete = false;
const ascoltatori = new Set<() => void>();

function avvisa() {
  for (const a of ascoltatori) a();
}

/** Registra l'esito di una lettura del gestionale: riuscita o fallita per la rete. */
export function segnaEsitoLettura(errore: unknown | null): void {
  const nuovo = errore !== null && problemaDiRete(errore as Parameters<typeof problemaDiRete>[0]);
  // Un errore che non è di rete (permessi, dati) non dice niente sulla rete: resta com'era.
  if (errore !== null && !nuovo) return;
  if (nuovo === senzaRete) return;
  senzaRete = nuovo;
  avvisa();
}

function iscrivi(ascolta: () => void) {
  ascoltatori.add(ascolta);
  const smetti = onlineManager.subscribe(ascolta);
  return () => {
    ascoltatori.delete(ascolta);
    smetti();
  };
}

/** true se adesso il gestionale si può solo guardare. */
export function soloLettura(): boolean {
  return senzaRete || !onlineManager.isOnline();
}

/** Per spegnere i pulsanti che scrivono, con il motivo ("Senza rete…"). */
export function useSoloLettura(): boolean {
  return useSyncExternalStore(iscrivi, soloLettura, soloLettura);
}

/** Solo per i test. */
export function azzeraStatoRete(): void {
  senzaRete = false;
  avvisa();
}

// --- Le chiamate --------------------------------------------------------------------------

/** Chi viene: uno solo dei tre modi che accetta `salone_nuovo_appuntamento`. */
export type ChiViene =
  | { tipo: 'app'; clienteId: string }
  | { tipo: 'senza_app'; schedaId: string }
  | {
      tipo: 'nuovo';
      nome: string;
      cognome?: string | null;
      telefono?: string | null;
      /** Dopo "No, è un'altra persona" al telefono già noto (`telefono_esistente`). */
      creaComunque?: boolean;
    };

export type NuovoAppuntamentoSalone = {
  chi: ChiViene;
  servizioId: string;
  barbiereId: string;
  inizio: Date;
  /** Dopo la conferma "Lo segniamo lo stesso?" (`fuori_orario`). */
  fuoriOrarioOk?: boolean;
};

export type ModificaAppuntamentoSalone = {
  id: string;
  /** `versione` del dettaglio letto: se nel frattempo è cambiato, `appuntamento_cambiato`. */
  versione: string;
  inizio: Date;
  barbiereId: string;
  servizioId: string;
  fuoriOrarioOk?: boolean;
};

export type AnnullaAppuntamentoSalone = { id: string; versione: string };
export type SegnaMancatoSalone = { id: string; mancato: boolean };

// I tipi generati segnano come obbligatori anche gli argomenti che la funzione accetta vuoti:
// `salone_nuovo_appuntamento` vuole proprio null nei due modi non usati.
const vuoto = null as unknown as string;

export async function nuovoAppuntamentoSalone(
  client: ClientSupabase,
  p: NuovoAppuntamentoSalone,
): Promise<string> {
  const { chi } = p;
  const { data, error } = await client.rpc('salone_nuovo_appuntamento', {
    cliente_id: chi.tipo === 'app' ? chi.clienteId : vuoto,
    cliente_senza_app_id: chi.tipo === 'senza_app' ? chi.schedaId : vuoto,
    nuovo_cliente:
      chi.tipo === 'nuovo'
        ? {
            nome: chi.nome.trim(),
            cognome: chi.cognome?.trim() || null,
            telefono: chi.telefono?.trim() || null,
            crea_comunque: chi.creaComunque === true,
          }
        : null,
    servizio_id: p.servizioId,
    barbiere_id: p.barbiereId,
    inizio: p.inizio.toISOString(),
    fuori_orario_ok: p.fuoriOrarioOk === true,
  });
  if (error) throw error;
  if (typeof data !== 'string' || !data) throw new Error('Appuntamento senza risposta');
  return data;
}

export async function modificaAppuntamentoSalone(
  client: ClientSupabase,
  p: ModificaAppuntamentoSalone,
): Promise<void> {
  const { error } = await client.rpc('salone_modifica_appuntamento', {
    appuntamento_id: p.id,
    versione: p.versione,
    inizio: p.inizio.toISOString(),
    barbiere_id: p.barbiereId,
    servizio_id: p.servizioId,
    fuori_orario_ok: p.fuoriOrarioOk === true,
  });
  if (error) throw error;
}

export async function annullaAppuntamentoSalone(
  client: ClientSupabase,
  p: AnnullaAppuntamentoSalone,
): Promise<void> {
  const { error } = await client.rpc('salone_annulla_appuntamento', {
    appuntamento_id: p.id,
    versione: p.versione,
  });
  if (error) throw error;
}

export async function segnaMancatoSalone(
  client: ClientSupabase,
  p: SegnaMancatoSalone,
): Promise<void> {
  const { error } = await client.rpc('salone_segna_mancato', {
    appuntamento_id: p.id,
    mancato: p.mancato,
  });
  if (error) throw error;
}

// --- La cache dopo una modifica -----------------------------------------------------------

/**
 * Cambia un appuntamento in ogni agenda già letta, subito: il blocco annullato sparisce e il
 * "non venuto" si vede senza aspettare la rilettura. La rilettura parte comunque dopo.
 */
function cambiaNelleAgende(
  client: QueryClient,
  idUtente: string,
  id: string,
  cambia: (stato: StatoAppuntamento) => StatoAppuntamento | null,
) {
  // Sotto le agende ci sono anche gli annullati del giorno e la fine giornata, che
  // hanno un'altra forma: si saltano, altrimenti l'errore qui farebbe dire "Qualcosa non ha
  // funzionato" a un annullamento già riuscito.
  client.setQueriesData<Agenda>({ queryKey: chiaviGestionale.agende(idUtente) }, (agenda) => {
    if (!Array.isArray(agenda?.appuntamenti)) return agenda;
    if (!agenda.appuntamenti.some((a) => a.id === id)) return agenda;
    const appuntamenti = agenda.appuntamenti.flatMap((a) => {
      if (a.id !== id) return [a];
      const stato = cambia(a.stato);
      return stato === null ? [] : [{ ...a, stato }];
    });
    return { ...agenda, appuntamenti };
  });
}

/**
 * Dopo ogni modifica, riuscita o no, si rileggono le agende, il dettaglio e gli orari liberi: un
 * rifiuto come `appuntamento_cambiato` dice proprio che i dati sullo schermo erano vecchi, e dopo
 * un errore di rete la modifica potrebbe essere arrivata lo stesso (risposta persa). Si rileggono
 * subito solo le letture in uso (il giorno mostrato e i due vicini); le altre alla prossima
 * apertura. Le riletture non si aspettano: l'esito arriva alla schermata subito.
 */
function rileggiDopo(client: QueryClient, idUtente: string, id: string | null, errore: unknown) {
  void client.invalidateQueries({ queryKey: chiaviGestionale.agende(idUtente) });
  void client.invalidateQueries({ queryKey: chiaviGestionale.tuttiOrariLiberi(idUtente) });
  void client.invalidateQueries({ queryKey: chiaviGestionale.tutteAnteprimeSerie(idUtente) });
  // "Chi viene?": i tagli contati cambiano, e un cliente sparito (`non_trovato`) non va riproposto.
  void client.invalidateQueries({ queryKey: chiaviGestionale.tuttiClienti(idUtente) });
  void client.invalidateQueries({ queryKey: chiaviGestionale.elenchiClienti(idUtente) });
  void client.invalidateQueries({ queryKey: chiaviGestionale.schede(idUtente) });
  // Senza un appuntamento preciso (timbri, premi, collegamenti) può essere cambiato qualunque
  // dettaglio: la carta e il nome del cliente si leggono lì.
  void client.invalidateQueries({
    queryKey: id
      ? chiaviGestionale.appuntamento(idUtente, id)
      : chiaviGestionale.dettagli(idUtente),
  });
  // "Solo il salone": il ruolo è cambiato mentre l'app era aperta. Riletto il ruolo, la guardia
  // del gestionale porta al menu del cliente.
  if ((errore as { code?: unknown } | null)?.code === '42501') {
    void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
  }
}

function fermaSenzaRete() {
  if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
}

type Effetti<P, R> = {
  id: (p: P) => string | null;
  subito?: (client: QueryClient, idUtente: string, p: P, risposta: R) => void;
};

/** Una modifica del gestionale: ferma senza rete e, dopo, rilegge quello che serve. */
export function useOperazione<P, R>(
  chiama: (c: ClientSupabase, p: P) => Promise<R>,
  effetti: Effetti<P, R>,
) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (p: P) => {
      fermaSenzaRete();
      return chiama(supabase(), p);
    },
    onSuccess: (r, p) => {
      if (idUtente) effetti.subito?.(client, idUtente, p, r);
    },
    onSettled: (_r, errore, p) => {
      // Anche dopo un rifiuto "senza rete" prima di partire: se la rete è tornata, la rilettura
      // riesce e riaccende i pulsanti.
      if (idUtente) rileggiDopo(client, idUtente, effetti.id(p), errore ?? null);
    },
  });
}

/** Segna un appuntamento nuovo; restituisce il suo id. */
export function useNuovoAppuntamentoSalone() {
  return useOperazione(nuovoAppuntamentoSalone, { id: () => null });
}

/** Sposta (ora, giorno, barbiere) e/o cambia il servizio di un appuntamento prenotato. */
export function useModificaAppuntamentoSalone() {
  return useOperazione(modificaAppuntamentoSalone, { id: (p) => p.id });
}

export function useAnnullaAppuntamentoSalone() {
  return useOperazione(annullaAppuntamentoSalone, {
    id: (p) => p.id,
    // L'agenda non mostra gli annullati: il blocco sparisce subito.
    subito: (client, idUtente, p) => cambiaNelleAgende(client, idUtente, p.id, () => null),
  });
}

/** "Non venuto" (`mancato: true`) ed "Era venuto" (`false`). */
export function useSegnaMancatoSalone() {
  return useOperazione(segnaMancatoSalone, {
    id: (p) => p.id,
    subito: (client, idUtente, p) =>
      cambiaNelleAgende(client, idUtente, p.id, () => (p.mancato ? 'mancato' : 'prenotato')),
  });
}
