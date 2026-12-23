// I barbieri dal gestionale (PR 20b): elenco, modulo, foto e servizi che fa. Legge gli stessi dati
// di "Servizi e prezzi" (`useServiziDelSalone`, una chiave di cache sola: servizi e barbieri si
// cambiano a vicenda). Scrive con l'aggiornamento diretto di `barbieri` (policy del proprietario,
// colonne nome, foto, ordine e attivo), con `salva_servizi_barbiere` (0041) e con lo Storage.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import * as Crypto from 'expo-crypto';

import { problemaDiRete } from '@/lib/accesso/errori';
import type { ErroreLike } from '@/lib/prenotazione/errori';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale, type ErroreSalone } from './errori';
import { soloLettura } from './operazioni';
import {
  pulisciNome,
  rileggiDopoServizi,
  type BarbiereDelSalone,
  type BarbiereDelServizio,
  type ServizioDelSalone,
} from './servizi';

/** Il nome di un barbiere: da 1 a 60 caratteri (`barbieri.nome`, migrazione 0003). */
export const lunghezzaNomeBarbiere = 60;

export const bucketFoto = 'salone-pubblico';

/** Lato della foto caricata, in pixel: le misure ridotte le fa poi il server (`urlFoto`). */
export const latoFotoCaricata = 1024;

export type FotoScelta = {
  /** Indirizzo locale della foto pronta (quadrata, 1024), per l'anteprima e il caricamento. */
  uri: string;
  /** WebP; JPEG solo dove il browser non sa scrivere WebP (Safari). */
  formato: 'webp' | 'jpeg';
};

/** Un servizio che il barbiere fa, con la sua durata (vuota = quella del servizio). */
export type ServizioDelBarbiere = { id: string; durataMinuti: number | null };

/** I servizi attivi che fa, nell'ordine del salone. */
export function serviziDelBarbiere(
  barbiere: string,
  servizi: readonly ServizioDelSalone[],
): { servizio: ServizioDelSalone; durataMinuti: number }[] {
  return servizi
    .filter((s) => s.attivo)
    .flatMap((servizio) => {
      const suo = servizio.barbieri.find((b) => b.id === barbiere);
      return suo ? [{ servizio, durataMinuti: suo.durataMinuti ?? servizio.durataMinuti }] : [];
    });
}

/** "Taglio, Barba e Colore", "Nessun servizio"; oltre tre: "Taglio, Barba e altri 3". */
export function testoServiziDelBarbiere(
  barbiere: string,
  servizi: readonly ServizioDelSalone[],
): string {
  const nomi = serviziDelBarbiere(barbiere, servizi).map((s) => s.servizio.nome);
  if (nomi.length === 0) return 'Nessun servizio';
  if (nomi.length === 1) return nomi[0] ?? '';
  if (nomi.length <= 3) return `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}`;
  return `${nomi.slice(0, 2).join(', ')} e altri ${nomi.length - 2}`;
}

/** Perché i clienti non lo prenotano, o null: disattivato, o attivo ma senza servizi. */
export function motivoNonPrenotabile(
  barbiere: BarbiereDelSalone,
  servizi: readonly ServizioDelSalone[],
): string | null {
  if (!barbiere.attivo) return 'Disattivato: i clienti non lo vedono';
  if (serviziDelBarbiere(barbiere.id, servizi).length === 0)
    return 'Nessun servizio: i clienti non lo prenotano';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Il modulo

export type ValoriModuloBarbiere = {
  nome: string;
  attivo: boolean;
  /**
   * La foto: `percorso` quella salvata (o nessuna), `nuova` una scelta adesso e non ancora
   * caricata, `tolta` nessuna foto (quella salvata si cancella dopo il salvataggio).
   */
  foto:
    | { tipo: 'percorso'; percorso: string | null }
    | { tipo: 'nuova'; foto: FotoScelta }
    | { tipo: 'tolta' };
  /** I servizi attivi che fa, con la sua durata (vuota = quella del servizio). */
  servizi: ReadonlyMap<string, number | null>;
};

export type CampoBarbiere = 'nome' | 'servizi' | 'foto';

/** Il modulo di partenza: quello del barbiere, o uno nuovo che fa tutti i servizi attivi. */
export function valoriInizialiBarbiere(
  barbiere: BarbiereDelSalone | null,
  servizi: readonly ServizioDelSalone[],
): ValoriModuloBarbiere {
  const attivi = servizi.filter((s) => s.attivo);
  if (!barbiere) {
    return {
      nome: '',
      attivo: true,
      foto: { tipo: 'percorso', percorso: null },
      servizi: new Map(attivi.map((s) => [s.id, null])),
    };
  }
  return {
    nome: barbiere.nome,
    attivo: barbiere.attivo,
    foto: { tipo: 'percorso', percorso: barbiere.fotoPercorso },
    servizi: new Map(
      attivi.flatMap((s) => {
        const suo = s.barbieri.find((b) => b.id === barbiere.id);
        return suo ? [[s.id, suo.durataMinuti] as const] : [];
      }),
    ),
  };
}

/** Quello che parte verso il database, già controllato. */
export type DatiBarbiere = {
  /** Vuoto per un barbiere nuovo. */
  id: string | null;
  nome: string;
  attivo: boolean;
  foto: ValoriModuloBarbiere['foto'];
  /** I servizi attivi che fa, nell'ordine del salone; durata vuota = quella del servizio. */
  servizi: ServizioDelBarbiere[];
};

export type EsitoModuloBarbiere =
  | { dati: DatiBarbiere; errori: null }
  | { dati: null; errori: Partial<Record<CampoBarbiere, string>> };

/** Gli stessi controlli del database prima di partire; una durata uguale a quella del servizio va vuota. */
export function validaBarbiere(
  id: string | null,
  v: ValoriModuloBarbiere,
  servizi: readonly ServizioDelSalone[],
): EsitoModuloBarbiere {
  const nome = pulisciNome(v.nome);
  if (nome.length === 0) return { dati: null, errori: { nome: 'Scrivi il nome del barbiere.' } };
  if (nome.length > lunghezzaNomeBarbiere)
    return { dati: null, errori: { nome: `Al massimo ${lunghezzaNomeBarbiere} caratteri.` } };
  return {
    dati: {
      id,
      nome,
      attivo: v.attivo,
      foto: v.foto,
      servizi: servizi
        .filter((s) => s.attivo && v.servizi.has(s.id))
        .map((s) => {
          const durata = v.servizi.get(s.id) ?? null;
          return { id: s.id, durataMinuti: durata === s.durataMinuti ? null : durata };
        }),
    },
    errori: null,
  };
}

/** I servizi attivi che fa adesso nel database, nella stessa forma di `DatiBarbiere.servizi`. */
export function serviziSalvati(
  barbiere: string,
  servizi: readonly ServizioDelSalone[],
): ServizioDelBarbiere[] {
  return servizi.flatMap((s) => {
    if (!s.attivo) return [];
    const suo: BarbiereDelServizio | undefined = s.barbieri.find((b) => b.id === barbiere);
    return suo ? [{ id: s.id, durataMinuti: suo.durataMinuti }] : [];
  });
}

function stessiServizi(a: readonly ServizioDelBarbiere[], b: readonly ServizioDelBarbiere[]) {
  if (a.length !== b.length) return false;
  const perId = new Map(b.map((s) => [s.id, s.durataMinuti]));
  return a.every((s) => perId.has(s.id) && perId.get(s.id) === s.durataMinuti);
}

// ---------------------------------------------------------------------------------------------
// Foto nello Storage

/** `barbieri/<32 cifre esadecimali>.webp` (o `.jpg`): un nome che non c'è mai stato. */
export function percorsoNuovo(formato: FotoScelta['formato'] = 'webp'): string {
  const estensione = formato === 'jpeg' ? 'jpg' : 'webp';
  return `barbieri/${Crypto.randomUUID().replace(/-/g, '')}.${estensione}`;
}

/**
 * Carica la foto preparata con un nome nuovo e restituisce il percorso. Mai sovrascrivere: il
 * bucket non lo permette e lo Storage risponde 409 se il nome c'è già.
 */
export async function caricaFoto(client: ClientSupabase, foto: FotoScelta): Promise<string> {
  let dati: ArrayBuffer;
  try {
    dati = await (await fetch(foto.uri)).arrayBuffer();
  } catch {
    throw rifiutoLocale('foto_non_letta', 'La foto non si apre');
  }
  const percorso = percorsoNuovo(foto.formato);
  const { error } = await client.storage.from(bucketFoto).upload(percorso, dati, {
    contentType: foto.formato === 'jpeg' ? 'image/jpeg' : 'image/webp',
    upsert: false,
    // Il nome non cambia mai contenuto, ma una foto tolta deve sparire anche dalle cache
    // pubbliche (dato personale del barbiere): un giorno, non un anno. Sul telefono la tiene
    // comunque la cache di expo-image.
    cacheControl: '86400',
  });
  if (error) throw error;
  return percorso;
}

/**
 * Cancella un file del bucket. Fallire non è grave (resta un file che nessuno indica): non si
 * ferma il salvataggio, ma l'errore torna a chi chiama per saperlo.
 */
export async function cancellaFoto(client: ClientSupabase, percorso: string): Promise<boolean> {
  try {
    const { error } = await client.storage.from(bucketFoto).remove([percorso]);
    return !error;
  } catch {
    return false;
  }
}

/** Un file più giovane di così può essere un caricamento in corso da un altro dispositivo. */
export const etaMinimaOrfana = 60 * 60 * 1000;

/** Le foto di prova del seed (`supabase/seed.sql`), messe a mano: la pulizia non le tocca. */
export const prefissoFotoProva = 'prova-';

/**
 * Toglie dal bucket le foto dei barbieri che nessuna riga indica più (una cancellazione non
 * riuscita, un'app chiusa fra caricamento e salvataggio): una foto tolta non deve restare
 * raggiungibile al suo indirizzo pubblico. Lascia stare i file di meno di un'ora, che possono
 * essere di un salvataggio in corso su un altro telefono, e le foto di prova del seed
 * (`prova-*`), che si collegano a mano. Restituisce quanti ne ha tolti; non
 * lancia mai: è una pulizia, si riprova alla prossima apertura.
 */
export async function pulisciFotoOrfane(
  client: ClientSupabase,
  adesso: number = Date.now(),
): Promise<number> {
  try {
    const usate = await client.from('barbieri').select('foto_percorso');
    if (usate.error || !usate.data) return 0;
    const indicate = new Set(usate.data.map((r) => r.foto_percorso).filter(Boolean));
    const orfane: string[] = [];
    const pagina = 1000;
    for (let da = 0; ; da += pagina) {
      const { data, error } = await client.storage
        .from(bucketFoto)
        .list('barbieri', { limit: pagina, offset: da, sortBy: { column: 'name', order: 'asc' } });
      if (error || !data) return 0;
      for (const file of data) {
        // Le cartelle (id nullo) e i file senza data non si toccano.
        const creato = Date.parse(file.created_at ?? '');
        const percorso = `barbieri/${file.name}`;
        if (!file.id || Number.isNaN(creato) || adesso - creato < etaMinimaOrfana) continue;
        if (file.name.startsWith(prefissoFotoProva)) continue;
        if (!indicate.has(percorso)) orfane.push(percorso);
      }
      if (data.length < pagina) break;
    }
    if (orfane.length === 0) return 0;
    // La policy di cancellazione rifiuta comunque una foto che un barbiere indica (salvata
    // intanto da un altro telefono): un file in uso non si perde.
    const { data, error } = await client.storage.from(bucketFoto).remove(orfane);
    return error ? 0 : (data?.length ?? 0);
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------------------------
// Salvare

/** Com'è il barbiere nel database adesso: serve a mandare solo quello che è cambiato. */
export type BarbiereSalvato = {
  nome: string;
  attivo: boolean;
  fotoPercorso: string | null;
  servizi: ServizioDelBarbiere[];
};

export type EsitoSalvataggioBarbiere = {
  id: string;
  /** Il percorso della foto adesso nel database. */
  fotoPercorso: string | null;
  /** La foto vecchia non si è cancellata (resta un file che nessuno indica). */
  fotoVecchiaRimasta: boolean;
};

/**
 * Salva in tre passi, ognuno solo se serve:
 * 1. la foto nuova si carica con un nome nuovo;
 * 2. la riga di `barbieri` (nuova in fondo all'elenco, o solo le colonne cambiate); se il database
 *    rifiuta (nome, `appuntamenti_futuri`), la foto appena caricata si cancella e non resta niente.
 *    La riga nuova ha l'id scelto dal modulo (`idNuovo`, sempre lo stesso): se la rete cade e la
 *    risposta si perde, il nuovo invio trova la riga e la aggiorna, senza un secondo barbiere;
 *    Appena la riga è salvata la foto vecchia si cancella: nessuno la indica più, e così non
 *    resta pubblica nemmeno se il passo dopo si ferma (lo Storage la lascia cancellare solo
 *    quando nessun barbiere la indica);
 * 3. i servizi con `salva_servizi_barbiere`, che può fermarsi con `tocca_appuntamenti` o per la
 *    rete: la riga è già salvata, quindi ogni errore di questo passo porta con sé l'id e la foto
 *    salvati (`barbiereSalvato`), e il nuovo invio manda solo i servizi.
 */
export async function salvaBarbiere(
  client: ClientSupabase,
  dati: DatiBarbiere,
  prima: BarbiereSalvato | null,
  opzioni: { conferma: boolean; ordine: number; idNuovo: string },
): Promise<EsitoSalvataggioBarbiere> {
  let caricata: string | null = null;
  if (dati.foto.tipo === 'nuova') caricata = await caricaFoto(client, dati.foto.foto);
  const fotoPercorso =
    dati.foto.tipo === 'nuova' ? caricata : dati.foto.tipo === 'tolta' ? null : dati.foto.percorso;

  const id = dati.id ?? opzioni.idNuovo;
  try {
    let creato = false;
    if (dati.id === null) {
      const { error } = await client.from('barbieri').insert({
        id,
        nome: dati.nome,
        attivo: dati.attivo,
        foto_percorso: fotoPercorso,
        ordine: opzioni.ordine,
      });
      // L'id c'è già: l'invio di prima era riuscito e si era persa la risposta. Si aggiorna quella
      // riga con i valori di adesso, invece di creare un secondo barbiere.
      if (error && error.code !== '23505') throw error;
      creato = !error;
    }
    if (!creato) {
      const cambi: { nome?: string; attivo?: boolean; foto_percorso?: string | null } = {};
      if (!prima || prima.nome !== dati.nome) cambi.nome = dati.nome;
      if (!prima || prima.attivo !== dati.attivo) cambi.attivo = dati.attivo;
      if (!prima || prima.fotoPercorso !== fotoPercorso) cambi.foto_percorso = fotoPercorso;
      if (Object.keys(cambi).length > 0) {
        const { data, error } = await client
          .from('barbieri')
          .update(cambi)
          .eq('id', id)
          .select('id');
        if (error) throw error;
        // Nessuna riga: il barbiere non c'è più (cancellato da Studio) o il ruolo è cambiato.
        if (!data || data.length === 0) throw rifiutoLocale('non_trovato', 'Barbiere non trovato');
      }
    }
  } catch (errore) {
    // Con la rete caduta la riga può essere stata scritta lo stesso, con questa foto: si lascia (se
    // nessuno la usa la toglie `pulisciFotoOrfane`), altrimenti il barbiere resterebbe senza.
    if (caricata && !problemaDiRete(errore as ErroreLike)) await cancellaFoto(client, caricata);
    throw errore;
  }

  const vecchia = prima?.fotoPercorso ?? null;
  const fotoVecchiaRimasta =
    vecchia !== null && vecchia !== fotoPercorso ? !(await cancellaFoto(client, vecchia)) : false;

  const nuovo = dati.id === null;
  if (nuovo ? dati.servizi.length > 0 : !stessiServizi(dati.servizi, prima?.servizi ?? [])) {
    const { error } = await client.rpc('salva_servizi_barbiere', {
      barbiere: id,
      servizi: dati.servizi.map((s) => ({ id: s.id, durata_minuti: s.durataMinuti })),
      conferma: opzioni.conferma,
    });
    if (error) throw Object.assign(error, { barbiereSalvato: { id, fotoPercorso } });
  }
  return { id, fotoPercorso, fotoVecchiaRimasta };
}

/** L'id di un barbiere nuovo, scelto dal modulo una volta sola: vedi `salvaBarbiere`. */
export function idBarbiereNuovo(): string {
  return Crypto.randomUUID();
}

/** Il posto di un barbiere nuovo: dopo l'ultimo. */
export function ordineNuovo(barbieri: readonly BarbiereDelSalone[]): number {
  return barbieri.reduce((massimo, b) => Math.max(massimo, b.ordine), 0) + 1;
}

export async function riordinaBarbieri(client: ClientSupabase, ids: readonly string[]) {
  const { error } = await client.rpc('riordina_barbieri', { barbieri: [...ids] });
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// Errori

/**
 * Cosa fa il modulo dopo un errore:
 * - `campo`: il testo va sotto il campo indicato (nome, foto);
 * - `conferma`: togliere un servizio tocca `quanti` appuntamenti futuri: si chiede (la riga è salvata);
 * - `futuri`: non si disattiva, ha appuntamenti da adesso in poi: prima si chiudono i suoi giorni;
 * - `ricarica`: il barbiere o l'elenco sono cambiati intanto: si rilegge;
 * - le altre come per tutto il gestionale.
 */
export type ErroreBarbiere =
  | { azione: 'campo'; campo: CampoBarbiere; testo: string; codice: string }
  | {
      azione: 'conferma';
      quanti: number;
      codice: string;
    }
  | { azione: 'futuri'; quanti: number; ultimo: string | null; codice: string }
  | { azione: 'ricarica'; titolo: string; testo: string; codice: string }
  | (ErroreSalone & { azione: 'ruolo' | 'accesso' | 'rete' | 'generico' });

type ErroreGrezzo = {
  code?: unknown;
  hint?: unknown;
  details?: unknown;
  message?: unknown;
  status?: unknown;
  statusCode?: unknown;
  barbiereSalvato?: { id: string; fotoPercorso: string | null };
};

/**
 * La riga salvata prima che un passo successivo si fermasse (servizi rifiutati, rete caduta):
 * il modulo riparte da qui, così un nuovo invio non crea un secondo barbiere.
 */
export function barbiereSalvatoDa(
  errore: unknown,
): { id: string; fotoPercorso: string | null } | null {
  const salvato = (errore as ErroreGrezzo | null)?.barbiereSalvato;
  return salvato && typeof salvato.id === 'string' ? salvato : null;
}

/** Il dettaglio di `appuntamenti_futuri`: `{"quanti": 12, "ultimo": "<fine dell'ultimo>"}`. */
function dettaglioFuturi(dettaglio: unknown): { quanti: number; ultimo: string | null } {
  try {
    const d = (typeof dettaglio === 'string' ? JSON.parse(dettaglio) : dettaglio) as {
      quanti?: unknown;
      ultimo?: unknown;
    } | null;
    const quanti = Number(d?.quanti);
    return {
      quanti: Number.isFinite(quanti) && quanti > 0 ? Math.trunc(quanti) : 1,
      ultimo:
        typeof d?.ultimo === 'string' && !Number.isNaN(Date.parse(d.ultimo)) ? d.ultimo : null,
    };
  } catch {
    return { quanti: 1, ultimo: null };
  }
}

/** Lo stato HTTP di un rifiuto dello Storage (`StorageApiError`), se lo è. */
function statoStorage(e: ErroreGrezzo): number | null {
  if (typeof e.code === 'string' && e.code.length > 0 && !/^\d+$/.test(e.code)) return null;
  const stato = typeof e.status === 'number' ? e.status : Number(e.statusCode);
  return Number.isFinite(stato) && stato >= 400 ? stato : null;
}

export function erroreBarbiere(errore: unknown): ErroreBarbiere {
  const e = (errore ?? {}) as ErroreGrezzo;
  const hint = e.code === 'P0001' && typeof e.hint === 'string' ? e.hint : null;
  if (hint === 'tocca_appuntamenti') {
    const quanti = Number(e.details);
    return {
      azione: 'conferma',
      quanti: Number.isFinite(quanti) && quanti > 0 ? quanti : 1,
      codice: hint,
    };
  }
  if (hint === 'appuntamenti_futuri') {
    return { azione: 'futuri', ...dettaglioFuturi(e.details), codice: hint };
  }
  if (hint === 'foto_non_letta') {
    return {
      azione: 'campo',
      campo: 'foto',
      testo: 'La foto non si apre: scegline un’altra.',
      codice: hint,
    };
  }
  // Il controllo della lunghezza del nome (23514) e un nome con soli spazi.
  if (e.code === '23514') {
    return {
      azione: 'campo',
      campo: 'nome',
      testo: `Scrivi un nome, al massimo ${lunghezzaNomeBarbiere} caratteri.`,
      codice: '23514',
    };
  }
  if (hint === 'elenco_cambiato' || hint === 'non_trovato' || hint === 'parametri_non_validi') {
    return {
      azione: 'ricarica',
      titolo: 'Qualcosa è cambiato intanto',
      testo: 'Ti mostriamo i barbieri come sono adesso: controlla e, se serve, riprova.',
      codice: hint,
    };
  }
  const stato = statoStorage(e);
  if (stato === 413) {
    return {
      azione: 'campo',
      campo: 'foto',
      testo: 'La foto è troppo grande: al massimo 5 MB.',
      codice: '413',
    };
  }
  if (stato === 415) {
    return {
      azione: 'campo',
      campo: 'foto',
      testo: 'Formato non accettato: scegli una foto JPEG, PNG o WebP.',
      codice: '415',
    };
  }
  if (stato === 401 || stato === 403) {
    return {
      azione: 'ruolo',
      titolo: 'Non hai più accesso al gestionale',
      testo: 'Il tuo ruolo nel salone è cambiato. Se è un errore, chiedi al proprietario.',
      codice: String(stato),
    };
  }
  const generico = erroreDelSalone(errore);
  switch (generico.azione) {
    case 'rete':
      return { ...generico, azione: 'rete', testo: testoSenzaReteBarbieri };
    case 'ruolo':
    case 'accesso':
      return { ...generico, azione: generico.azione };
    default:
      return { ...generico, azione: 'generico' };
  }
}

export const testoSenzaReteBarbieri =
  'Senza rete i barbieri si possono solo guardare. Le modifiche si fanno quando torna la connessione.';

/** "Luigi ha 12 appuntamenti da adesso in poi", per il pannello della disattivazione. */
export function testoAppuntamentiDaAdesso(nome: string, quanti: number): string {
  return quanti === 1
    ? `${nome} ha 1 appuntamento da adesso in poi`
    : `${nome} ha ${quanti} appuntamenti da adesso in poi`;
}

export function testoErroreBarbiere(e: ErroreBarbiere): string {
  switch (e.azione) {
    case 'campo':
    case 'rete':
      return e.testo;
    case 'conferma':
      return 'Serve una conferma.';
    case 'futuri':
      return 'Ha appuntamenti da adesso in poi: chiudi prima i suoi giorni.';
    default:
      return `${e.titolo}. ${e.testo}`;
  }
}

// ---------------------------------------------------------------------------------------------
// Con TanStack Query

function controllaRete() {
  if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
}

export function useSalvaBarbiere() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: ({
      dati,
      prima,
      conferma,
      ordine,
      idNuovo,
    }: {
      dati: DatiBarbiere;
      prima: BarbiereSalvato | null;
      conferma: boolean;
      ordine: number;
      idNuovo: string;
    }) => {
      controllaRete();
      return salvaBarbiere(supabase(), dati, prima, { conferma, ordine, idNuovo });
    },
    onSettled: (_r, errore) => {
      // Anche dopo una richiesta di conferma: la riga del barbiere può essere già salvata.
      if (idUtente) rileggiDopoServizi(client, idUtente, errore ?? null);
    },
  });
}

/** Come per i servizi: l'ordine si vede subito, la promessa si chiude dopo la rilettura. */
export function useRiordinaBarbieri() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (ids: readonly string[]) => {
      controllaRete();
      return riordinaBarbieri(supabase(), ids);
    },
    onSettled: async (_r, errore) => {
      if (!idUtente) return;
      rileggiDopoServizi(client, idUtente, errore ?? null);
      await client.refetchQueries({ queryKey: chiaviGestionale.servizi(idUtente), type: 'active' });
    },
  });
}

/** Gli account per cui la pulizia delle foto orfane è già partita in questa sessione dell'app. */
const fotoGiaPulite = new Set<string>();

/**
 * All'apertura dell'elenco dei barbieri, una volta per sessione dell'app e solo con la rete:
 * toglie in silenzio le foto che nessun barbiere indica (`pulisciFotoOrfane`). Non blocca e non
 * mostra niente; se non riesce si riprova alla prossima sessione dell'app.
 */
export function usePuliziaFotoOrfane(attiva: boolean) {
  const idUtente = useSessione().sessione?.user.id ?? null;
  useEffect(() => {
    if (!attiva || !idUtente || fotoGiaPulite.has(idUtente)) return;
    fotoGiaPulite.add(idUtente);
    void pulisciFotoOrfane(supabase());
  }, [attiva, idUtente]);
}

/** Per i test: la prossima apertura dell'elenco pulisce di nuovo. */
export function azzeraPuliziaFotoOrfane() {
  fotoGiaPulite.clear();
}
