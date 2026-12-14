// Servizi e prezzi dal gestionale (schermate 36 e 37): lettura di servizi e barbieri, i testi
// delle righe e le funzioni della migrazione 0041. Tutto arriva dal database (regola dei dati di
// dominio): qui ci sono solo conti e parole.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { testoDurata } from '@/components/regolatore/valori';
import { riprovaSeServe } from '@/lib/appuntamenti';
import { chiaviRuolo } from '@/lib/ruolo';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import { erroreDelSalone, rifiutoLocale, type ErroreSalone } from './errori';
import { segnaEsitoLettura, soloLettura } from './operazioni';

export type BarbiereDelSalone = {
  id: string;
  nome: string;
  fotoPercorso: string | null;
  attivo: boolean;
  /** Posto nell'elenco del salone (un barbiere nuovo va dopo l'ultimo). */
  ordine: number;
};

/** Chi fa un servizio, con la sua durata: vuota = quella del servizio. */
export type BarbiereDelServizio = { id: string; durataMinuti: number | null };

export type ServizioDelSalone = {
  id: string;
  nome: string;
  descrizione: string;
  durataMinuti: number;
  prezzoCentesimi: number;
  attivo: boolean;
  barbieri: BarbiereDelServizio[];
};

export type ServiziDelSalone = {
  servizi: ServizioDelSalone[];
  /** Tutti i barbieri, nell'ordine del salone; i disattivati servono solo a non perderli. */
  barbieri: BarbiereDelSalone[];
};

/** Servizi (anche quelli spenti: il proprietario li vede tutti) e barbieri, in due letture parallele. */
export async function leggiServiziDelSalone(client: ClientSupabase): Promise<ServiziDelSalone> {
  const [servizi, barbieri] = await Promise.all([
    client
      .from('servizi')
      .select(
        'id, nome, descrizione, durata_minuti, prezzo_centesimi, attivo, barbieri_servizi(barbiere_id, durata_minuti)',
      )
      .order('ordine')
      .order('nome'),
    client
      .from('barbieri')
      .select('id, nome, foto_percorso, attivo, ordine')
      .order('ordine')
      .order('nome'),
  ]);
  if (servizi.error) throw servizi.error;
  if (barbieri.error) throw barbieri.error;
  return {
    servizi: (servizi.data ?? []).map((s) => ({
      id: s.id,
      nome: s.nome.trim(),
      descrizione: s.descrizione.trim(),
      durataMinuti: s.durata_minuti,
      prezzoCentesimi: s.prezzo_centesimi,
      attivo: s.attivo,
      barbieri: (s.barbieri_servizi ?? []).map((b) => ({
        id: b.barbiere_id,
        durataMinuti: b.durata_minuti,
      })),
    })),
    barbieri: (barbieri.data ?? []).map((b) => ({
      id: b.id,
      nome: b.nome.trim(),
      fotoPercorso: b.foto_percorso,
      attivo: b.attivo,
      ordine: b.ordine,
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Testi delle righe

/** "Gratis", "18 €", "22,50 €". */
export function testoPrezzoServizio(centesimi: number): string {
  if (centesimi <= 0) return 'Gratis';
  const euro = Math.trunc(centesimi / 100);
  const cent = centesimi % 100;
  const intero = String(euro).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return cent === 0 ? `${intero} €` : `${intero},${String(cent).padStart(2, '0')} €`;
}

/** I barbieri attivi che lo fanno, nell'ordine del salone, con la durata che vale per ognuno. */
export function chiLoFa(
  servizio: ServizioDelSalone,
  barbieri: readonly BarbiereDelSalone[],
): { barbiere: BarbiereDelSalone; durataMinuti: number }[] {
  const perId = new Map(servizio.barbieri.map((b) => [b.id, b.durataMinuti]));
  return barbieri
    .filter((b) => b.attivo && perId.has(b.id))
    .map((barbiere) => ({
      barbiere,
      durataMinuti: perId.get(barbiere.id) ?? servizio.durataMinuti,
    }));
}

/** "30 min", o "30 min – 45 min" se un barbiere ci mette di più. */
export function testoDurataServizio(
  servizio: ServizioDelSalone,
  barbieri: readonly BarbiereDelSalone[],
): string {
  const durate = chiLoFa(servizio, barbieri).map((c) => c.durataMinuti);
  const minima = durate.length ? Math.min(...durate) : servizio.durataMinuti;
  const massima = durate.length ? Math.max(...durate) : servizio.durataMinuti;
  return minima === massima
    ? testoDurata(minima)
    : `${testoDurata(minima)} – ${testoDurata(massima)}`;
}

/** "Luigi", "Luigi e Marco", "Luigi, Marco e Dario"; "Tutti" se lo fanno tutti gli attivi (più di uno). */
export function testoChiLoFa(
  servizio: ServizioDelSalone,
  barbieri: readonly BarbiereDelSalone[],
): string {
  const nomi = chiLoFa(servizio, barbieri).map((c) => c.barbiere.nome);
  const attivi = barbieri.filter((b) => b.attivo).length;
  if (nomi.length === 0) return 'Nessun barbiere';
  if (nomi.length === attivi && attivi > 1) return 'Tutti';
  if (nomi.length === 1) return nomi[0] ?? '';
  return `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}`;
}

/**
 * Perché i clienti non lo vedono, o null se lo vedono: spento, o acceso ma senza barbieri attivi
 * (la prenotazione lo nasconde, src/lib/prenotazione/catalogo.ts).
 */
export function motivoNascosto(
  servizio: ServizioDelSalone,
  barbieri: readonly BarbiereDelSalone[],
): string | null {
  if (!servizio.attivo) return 'Nascosto ai clienti';
  if (chiLoFa(servizio, barbieri).length === 0) return 'Nessuno lo fa: i clienti non lo vedono';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Salvare, riordinare, cancellare (migrazione 0041)

export type DatiServizio = {
  /** Vuoto per un servizio nuovo. */
  id: string | null;
  nome: string;
  descrizione: string;
  durataMinuti: number;
  prezzoCentesimi: number;
  attivo: boolean;
  /** I barbieri attivi che lo fanno; durata vuota = quella del servizio. */
  barbieri: BarbiereDelServizio[];
};

/** Salva tutto in una transazione e restituisce l'id. Senza `conferma` può fermarsi con `tocca_appuntamenti`. */
export async function salvaServizio(
  client: ClientSupabase,
  dati: DatiServizio,
  conferma = false,
): Promise<string> {
  const { data, error } = await client.rpc('salva_servizio', {
    // L'id vuoto crea un servizio nuovo (i tipi generati non conoscono gli argomenti vuoti).
    servizio: dati.id as string,
    nome: dati.nome,
    descrizione: dati.descrizione,
    durata_minuti: dati.durataMinuti,
    prezzo_centesimi: dati.prezzoCentesimi,
    attivo: dati.attivo,
    barbieri: dati.barbieri.map((b) => ({ id: b.id, durata_minuti: b.durataMinuti })),
    conferma,
  });
  if (error) throw error;
  return data;
}

export async function riordinaServizi(client: ClientSupabase, ids: readonly string[]) {
  const { error } = await client.rpc('riordina_servizi', { servizi: [...ids] });
  if (error) throw error;
}

export async function eliminaServizio(client: ClientSupabase, id: string) {
  const { error } = await client.rpc('elimina_servizio', { servizio: id });
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// Errori

export type CampoServizio = 'nome' | 'descrizione' | 'durata' | 'prezzo' | 'barbieri';

/**
 * Cosa fa il modulo dopo un errore:
 * - `campo`: il testo va sotto il campo indicato;
 * - `conferma`: spegnere o togliere un barbiere tocca `quanti` appuntamenti futuri: si chiede;
 * - `ha_appuntamenti`: non si cancella, si propone di nasconderlo;
 * - `ricarica`: l'elenco è cambiato o il servizio non c'è più: si rilegge;
 * - le altre come per tutto il gestionale (ruolo, accesso, rete, generico).
 */
export type ErroreServizio =
  | { azione: 'campo'; campo: CampoServizio; testo: string; codice: string }
  | { azione: 'conferma'; quanti: number; codice: string }
  | { azione: 'ha_appuntamenti'; titolo: string; testo: string; codice: string }
  | { azione: 'ricarica'; titolo: string; testo: string; codice: string }
  | (ErroreSalone & { azione: 'ruolo' | 'accesso' | 'rete' | 'generico' });

const sulCampo: Record<string, [CampoServizio, string]> = {
  nome_non_valido: ['nome', 'Scrivi un nome, al massimo 80 caratteri.'],
  nome_doppio: ['nome', 'C’è già un servizio con questo nome: scegline un altro.'],
  descrizione_non_valida: ['descrizione', 'Al massimo 500 caratteri.'],
  durata_non_valida: ['durata', 'Da 5 minuti a 8 ore, a passi di 5 minuti.'],
  prezzo_non_valido: ['prezzo', 'Da 0 a 1.000 €.'],
  parametri_non_validi: ['barbieri', 'Qualcosa nei barbieri scelti non va: ricarica e riprova.'],
};

export function erroreServizio(errore: unknown): ErroreServizio {
  const e = (errore ?? {}) as { code?: unknown; hint?: unknown; details?: unknown };
  const hint = e.code === 'P0001' && typeof e.hint === 'string' ? e.hint : null;
  if (hint === 'tocca_appuntamenti') {
    const quanti = Number(e.details);
    return { azione: 'conferma', quanti: Number.isFinite(quanti) ? quanti : 1, codice: hint };
  }
  if (hint && sulCampo[hint]) {
    const [campo, testo] = sulCampo[hint];
    return { azione: 'campo', campo, testo, codice: hint };
  }
  if (hint === 'ha_appuntamenti') {
    return {
      azione: 'ha_appuntamenti',
      titolo: 'Ha già degli appuntamenti',
      testo:
        'Un servizio con appuntamenti, anche passati, resta nello storico dei clienti. Nascondilo: i clienti non lo vedranno più.',
      codice: hint,
    };
  }
  if (hint === 'elenco_cambiato' || hint === 'non_trovato') {
    return {
      azione: 'ricarica',
      titolo: 'L’elenco è cambiato intanto',
      testo: 'Ti mostriamo i servizi come sono adesso: controlla e, se serve, riprova.',
      codice: hint,
    };
  }
  const generico = erroreDelSalone(errore);
  switch (generico.azione) {
    case 'rete':
      return {
        ...generico,
        azione: 'rete',
        testo:
          'Senza rete i servizi si possono solo guardare. Riprova quando torna la connessione.',
      };
    case 'ruolo':
    case 'accesso':
      return { ...generico, azione: generico.azione };
    default:
      return { ...generico, azione: 'generico' };
  }
}

/** "3 appuntamenti futuri", per il pannello di conferma. */
export function testoAppuntamentiFuturi(quanti: number): string {
  return quanti === 1 ? '1 appuntamento futuro' : `${quanti} appuntamenti futuri`;
}

// ---------------------------------------------------------------------------------------------
// Con TanStack Query

/**
 * Servizi e barbieri per "Servizi e prezzi". Si rilegge a ogni apertura (si modifica partendo da
 * com'è adesso), mostrando subito quello già letto: il modulo di un servizio si apre senza attesa
 * dall'elenco, che ha già tutto.
 */
export function useServiziDelSalone() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.servizi(idUtente ?? ''),
    queryFn: async () => {
      try {
        const dati = await leggiServiziDelSalone(supabase());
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
    enabled: idUtente !== null,
    staleTime: 0,
    retry: riprovaSeServe,
  });
}

/**
 * Dopo ogni scrittura: tutto il gestionale (l'agenda mostra i nomi dei servizi, gli orari liberi
 * dipendono dalle durate) e quello che legge il cliente (catalogo, orari). Si rileggono subito solo
 * le letture in vista; le altre alla prossima apertura.
 */
export function rileggiDopoServizi(client: QueryClient, idUtente: string, errore: unknown) {
  void client.invalidateQueries({ queryKey: chiaviGestionale.tutto(idUtente) });
  void client.invalidateQueries({ queryKey: ['salone'] });
  void client.invalidateQueries({ queryKey: ['prenotazione'] });
  if ((errore as { code?: unknown } | null)?.code === '42501') {
    void client.invalidateQueries({ queryKey: chiaviRuolo.ruolo(idUtente) });
  }
}

/** Senza rete nessuna scrittura in coda: si scrive quando la connessione c'è. */
function controllaRete() {
  if (soloLettura()) throw rifiutoLocale('senza_rete', 'Senza rete');
}

export function useSalvaServizio() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: ({ dati, conferma }: { dati: DatiServizio; conferma: boolean }) => {
      controllaRete();
      return salvaServizio(supabase(), dati, conferma);
    },
    onSettled: (_r, errore) => {
      // La richiesta di conferma non ha cambiato niente: nessuna rilettura.
      if (erroreServizio(errore).azione === 'conferma') return;
      if (idUtente) rileggiDopoServizi(client, idUtente, errore ?? null);
    },
  });
}

export function useEliminaServizio() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (id: string) => {
      controllaRete();
      return eliminaServizio(supabase(), id);
    },
    onSettled: (_r, errore) => {
      if (idUtente) rileggiDopoServizi(client, idUtente, errore ?? null);
    },
  });
}

/**
 * Il nuovo ordine. Lo mostra subito la schermata, che lo tiene finché questa promessa non si
 * chiude: si chiude dopo la rilettura, con l'ordine del database (quello nuovo, o quello vero se
 * il database l'ha rifiutato). Così al rilascio non c'è nessun salto.
 */
export function useRiordinaServizi() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: (ids: readonly string[]) => {
      controllaRete();
      return riordinaServizi(supabase(), ids);
    },
    onSettled: async (_r, errore) => {
      if (!idUtente) return;
      rileggiDopoServizi(client, idUtente, errore ?? null);
      await client.refetchQueries({ queryKey: chiaviGestionale.servizi(idUtente), type: 'active' });
    },
  });
}

/** I servizi nell'ordine `ids`; quelli che non ci sono (appena aggiunti da altri) vanno in fondo. */
export function inOrdine(
  servizi: readonly ServizioDelSalone[],
  ids: readonly string[] | null,
): ServizioDelSalone[] {
  if (!ids) return [...servizi];
  const posto = new Map(ids.map((id, i) => [id, i]));
  return [...servizi].sort(
    (a, b) => (posto.get(a.id) ?? ids.length) - (posto.get(b.id) ?? ids.length),
  );
}

/** Il testo da mostrare in un avviso, per ogni tipo di errore. */
export function testoErroreServizio(e: ErroreServizio): string {
  switch (e.azione) {
    case 'campo':
      return e.testo;
    case 'conferma':
      return `${testoAppuntamentiFuturi(e.quanti)}: serve una conferma.`;
    case 'rete':
      return e.testo;
    default:
      return `${e.titolo}. ${e.testo}`;
  }
}

// ---------------------------------------------------------------------------------------------
// Il modulo (schermata 37)

/** Come il database (`private.nome_servizio`): senza spazi ai lati e senza spazi doppi. */
export function pulisciNome(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ');
}

export const limitiServizio = {
  nome: 80,
  descrizione: 500,
  prezzoCentesimi: 100_000,
} as const;

/** Quello che c'è scritto nel modulo; il prezzo è null finché il testo non è un prezzo. */
export type ValoriModuloServizio = {
  nome: string;
  descrizione: string;
  durataMinuti: number;
  prezzoCentesimi: number | null;
  attivo: boolean;
  /** I barbieri scelti, con la loro durata (vuota = quella del servizio). */
  barbieri: ReadonlyMap<string, number | null>;
};

export type EsitoModuloServizio =
  | { dati: DatiServizio; errori: null }
  | { dati: null; errori: Partial<Record<CampoServizio, string>> };

/**
 * Gli stessi controlli del database, prima di partire: l'errore va subito sotto il campo, senza
 * aspettare la rete. I barbieri vanno nell'ordine del salone; una durata uguale a quella del
 * servizio si salva vuota, così cambiando quella del servizio cambia anche la sua.
 */
export function validaServizio(
  id: string | null,
  v: ValoriModuloServizio,
  barbieri: readonly BarbiereDelSalone[],
): EsitoModuloServizio {
  const errori: Partial<Record<CampoServizio, string>> = {};
  const nome = pulisciNome(v.nome);
  if (nome.length === 0) errori.nome = 'Scrivi il nome del servizio.';
  else if (nome.length > limitiServizio.nome)
    errori.nome = `Al massimo ${limitiServizio.nome} caratteri.`;
  const descrizione = v.descrizione.trim();
  if (descrizione.length > limitiServizio.descrizione)
    errori.descrizione = `Al massimo ${limitiServizio.descrizione} caratteri.`;
  if (v.prezzoCentesimi === null) errori.prezzo = 'Scrivi il prezzo, come 18 o 22,50.';
  else if (v.prezzoCentesimi < 0 || v.prezzoCentesimi > limitiServizio.prezzoCentesimi)
    errori.prezzo = 'Da 0 a 1.000 €.';
  if (Object.keys(errori).length > 0 || v.prezzoCentesimi === null) return { dati: null, errori };
  return {
    dati: {
      id,
      nome,
      descrizione,
      durataMinuti: v.durataMinuti,
      prezzoCentesimi: v.prezzoCentesimi,
      attivo: v.attivo,
      barbieri: barbieri
        .filter((b) => b.attivo && v.barbieri.has(b.id))
        .map((b) => {
          const durata = v.barbieri.get(b.id) ?? null;
          return { id: b.id, durataMinuti: durata === v.durataMinuti ? null : durata };
        }),
    },
    errori: null,
  };
}

/** Il modulo di partenza: quello del servizio, o uno nuovo fatto da tutti i barbieri attivi. */
export function valoriIniziali(
  servizio: ServizioDelSalone | null,
  barbieri: readonly BarbiereDelSalone[],
): ValoriModuloServizio {
  if (!servizio) {
    return {
      nome: '',
      descrizione: '',
      durataMinuti: 30,
      prezzoCentesimi: null,
      attivo: true,
      barbieri: new Map(barbieri.filter((b) => b.attivo).map((b) => [b.id, null])),
    };
  }
  const attivi = new Set(barbieri.filter((b) => b.attivo).map((b) => b.id));
  return {
    nome: servizio.nome,
    descrizione: servizio.descrizione,
    durataMinuti: servizio.durataMinuti,
    prezzoCentesimi: servizio.prezzoCentesimi,
    attivo: servizio.attivo,
    barbieri: new Map(
      servizio.barbieri.filter((b) => attivi.has(b.id)).map((b) => [b.id, b.durataMinuti]),
    ),
  };
}
