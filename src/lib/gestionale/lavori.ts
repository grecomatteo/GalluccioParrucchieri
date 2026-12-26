// Le foto dei lavori nel gestionale (migrazioni 0081 e 0082): elenco a pagine, pubblicazione con il
// permesso di chi compare, modifica, cancellazione. Il video arriva più avanti: una riga video si
// mostra con la sua copertina.
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';

import { riprovaSeServe } from '@/lib/appuntamenti';
import type { Json } from '@/lib/database.types';
import { nomeMese, partiNelFuso } from '@/lib/salone/fuso';
import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';
import { entro, secondiInvio } from '@/lib/tempo-massimo';

import { chiaviGestionale } from './chiavi';
import {
  controllaRete,
  erroreContenuto,
  leggiContenuti,
  numeroDi,
  oggetto,
  rifiutoCerto,
  rileggiPubblici,
  ruoloSeServe,
  testoDi,
  type InvioFoto,
} from './contenuti';
import { cancellaFoto, type FotoScelta } from './file-foto';
import { insisti } from './insisti';

/** Nella foto non si riconosce nessuno, o si riconosce qualcuno che è d'accordo. */
export type Persona = 'nessuno' | 'consenso';

export type LavoroSalone = {
  id: string;
  /** La foto, o la copertina di un video. */
  foto: string;
  file: string;
  larghezza: number;
  altezza: number;
  categoriaId: string | null;
  categoria: string;
  barbiereId: string | null;
  barbiere: string | null;
  persona: Persona;
  /** Quando e da chi è stato segnato il permesso; il nome manca se l'account non c'è più. */
  consensoIl: string | null;
  consensoDa: string | null;
  visibile: boolean;
  creatoIl: string;
  /** Torna indietro uguale quando si salva: dice se nel frattempo è cambiato. */
  versione: string;
};

export type PaginaLavori = { lavori: LavoroSalone[]; dopo: Json; totale: number };

/** Una riga del database; `null` se manca qualcosa senza cui non si mostra né si salva. */
export function daRigaLavoro(v: unknown): LavoroSalone | null {
  const r = oggetto(v);
  const id = testoDi(r?.id);
  const file = testoDi(r?.file);
  const larghezza = numeroDi(r?.larghezza);
  const altezza = numeroDi(r?.altezza);
  const creatoIl = testoDi(r?.creato_il);
  const versione = testoDi(r?.versione);
  if (!r || !id || !file || !larghezza || !altezza || !creatoIl || !versione) return null;
  return {
    id,
    file,
    foto: testoDi(r.copertina) ?? file,
    larghezza,
    altezza,
    categoriaId: testoDi(r.categoria_id),
    categoria: testoDi(r.categoria) ?? '',
    barbiereId: testoDi(r.barbiere_id),
    barbiere: testoDi(r.barbiere),
    persona: r.persona === 'consenso' ? 'consenso' : 'nessuno',
    consensoIl: testoDi(r.consenso_il),
    consensoDa: testoDi(r.consenso_da),
    visibile: r.visibile === true,
    creatoIl,
    versione,
  };
}

/**
 * Una pagina, dal più recente. Con la prima arrivano i file che nessuna riga indica da più di
 * un'ora (caricamenti interrotti): si cancellano qui, senza dire niente e senza far aspettare.
 */
export async function leggiLavori(client: ClientSupabase, dopo: Json): Promise<PaginaLavori> {
  const { data, error } = await client.rpc('salone_lavori', dopo === null ? {} : { dopo });
  if (error) throw error;
  const r = oggetto(data);
  if (!r || !Array.isArray(r.lavori)) throw new Error('Elenco dei lavori illeggibile');
  const orfani = Array.isArray(r.orfani)
    ? r.orfani.filter((o): o is string => typeof o === 'string' && o.startsWith('lavori/'))
    : [];
  if (orfani.length > 0) void cancellaFoto(client, orfani);
  return {
    lavori: r.lavori.flatMap((l) => daRigaLavoro(l) ?? []),
    dopo: (r.dopo as Json | undefined) ?? null,
    totale: numeroDi(r.totale) ?? r.lavori.length,
  };
}

/** Le pagine in un elenco solo; un lavoro arrivato due volte (pubblicato intanto) conta una volta. */
export function unisciLavori(pagine: readonly PaginaLavori[]): LavoroSalone[] {
  const visti = new Set<string>();
  return pagine
    .flatMap((p) => p.lavori)
    .filter((l) => {
      if (visti.has(l.id)) return false;
      visti.add(l.id);
      return true;
    });
}

// ---------------------------------------------------------------------------------------------
// Salvare e togliere

export type DatiLavoro = {
  categoriaId: string;
  barbiereId: string | null;
  persona: Persona;
  visibile: boolean;
};

const vuoto = null as unknown as string;

async function salvaLavoro(
  client: ClientSupabase,
  dati: DatiLavoro,
  riga:
    | { file: string; larghezza: number; altezza: number; richiesta: string }
    | { lavoro: LavoroSalone },
): Promise<LavoroSalone> {
  const nuovo = 'richiesta' in riga;
  const foto = nuovo ? riga : riga.lavoro;
  const manda = async (segnale: AbortSignal) => {
    const { data, error } = await client
      .rpc('salva_lavoro', {
        lavoro: nuovo ? vuoto : riga.lavoro.id,
        file: foto.file,
        larghezza: foto.larghezza,
        altezza: foto.altezza,
        categoria: dati.categoriaId,
        barbiere: dati.barbiereId ?? vuoto,
        persona: dati.persona,
        visibile: dati.visibile,
        ...(nuovo ? { richiesta: riga.richiesta } : { versione: riga.lavoro.versione }),
      })
      .abortSignal(segnale);
    if (error) throw error;
    return data;
  };
  // Una modifica non si ripete da sola: se la prima era arrivata, la versione non è più quella.
  const data = nuovo
    ? await insisti(manda, (errore) => !rifiutoCerto(errore))
    : await entro(secondiInvio, manda);
  const salvato = daRigaLavoro(data);
  if (!salvato) throw new Error('Lavoro salvato senza risposta');
  return salvato;
}

const uguali = (l: LavoroSalone, d: DatiLavoro) =>
  l.categoriaId === d.categoriaId &&
  l.barbiereId === d.barbiereId &&
  l.persona === d.persona &&
  l.visibile === d.visibile;

/**
 * Pubblica una foto. `richiesta` è una per foto scelta e resta la stessa a ogni tentativo: se la
 * risposta della prima si era persa, il server ridà il lavoro già pubblicato, e se intanto si era
 * cambiata una scelta si aggiorna quello.
 */
export async function pubblicaLavoro(
  client: ClientSupabase,
  invio: InvioFoto,
  foto: FotoScelta,
  dati: DatiLavoro,
  richiesta: string,
): Promise<LavoroSalone> {
  const { larghezza, altezza } = foto;
  invio.trattieni(true);
  try {
    let file = await invio.arrivata();
    let lavoro: LavoroSalone;
    try {
      lavoro = await salvaLavoro(client, dati, { file, larghezza, altezza, richiesta });
    } catch (errore) {
      if ((errore as { hint?: unknown }).hint !== 'file_mancante') throw errore;
      file = await invio.daCapo();
      lavoro = await salvaLavoro(client, dati, { file, larghezza, altezza, richiesta });
    }
    invio.salvata(lavoro.file);
    return uguali(lavoro, dati) ? lavoro : await salvaLavoro(client, dati, { lavoro });
  } catch (errore) {
    // Con l'esito incerto il file resta: la riga potrebbe esserci già.
    if (rifiutoCerto(errore) || invio.stato() === 'fallito') invio.trattieni(false);
    throw errore;
  }
}

/**
 * Toglie il lavoro e poi il suo file. Risponde i file rimasti: il lavoro non si vede più, ma il loro
 * indirizzo è ancora aperto, e chi compare può averne chiesto la cancellazione.
 */
export async function togliLavoro(
  client: ClientSupabase,
  lavoro: Pick<LavoroSalone, 'id' | 'file' | 'foto'>,
): Promise<string[]> {
  const { data, error } = await client.rpc('togli_lavoro', { lavoro: lavoro.id });
  if (error) throw error;
  const file = oggetto(data)?.file;
  const detti = Array.isArray(file) ? file.filter((f) => typeof f === 'string') : [];
  // Anche i file che l'app conosce già: se la prima risposta si è persa, la seconda è vuota.
  return cancellaFileRimasti(client, [...new Set([...detti, lavoro.file, lavoro.foto])]);
}

/** Due tentativi. Se non bastano lo si dice, e li riprova anche la pulizia degli orfani. */
export async function cancellaFileRimasti(
  client: ClientSupabase,
  percorsi: string[],
): Promise<string[]> {
  for (let volta = 0; volta < 2; volta++) {
    if (await cancellaFoto(client, percorsi)) return [];
  }
  return percorsi;
}

// ---------------------------------------------------------------------------------------------
// Con TanStack Query

type Pagine = InfiniteData<PaginaLavori, Json>;

/** Un minuto: chi torna dal modulo ritrova l'elenco dov'era, già aggiornato dalla cache. */
const freschezza = 60_000;

export function useLavoriSalone() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useInfiniteQuery({
    queryKey: chiaviGestionale.lavori(idUtente ?? ''),
    queryFn: ({ pageParam }) =>
      leggiContenuti(client, idUtente as string, () => leggiLavori(supabase(), pageParam)),
    initialPageParam: null as Json,
    getNextPageParam: (ultima) => ultima.dopo,
    enabled: idUtente !== null,
    staleTime: freschezza,
    retry: riprovaSeServe,
  });
}

/** Il lavoro salvato entra in cache al suo posto: nuovo in cima, cambiato dov'era. */
export function conLavoro(pagine: Pagine, salvato: LavoroSalone): Pagine {
  const gia = pagine.pages.some((p) => p.lavori.some((l) => l.id === salvato.id));
  return {
    ...pagine,
    pages: pagine.pages.map((p, i) =>
      gia
        ? { ...p, lavori: p.lavori.map((l) => (l.id === salvato.id ? salvato : l)) }
        : {
            ...p,
            totale: p.totale + 1,
            lavori: i === 0 ? [salvato, ...p.lavori] : p.lavori,
          },
    ),
  };
}

export function senzaLavoro(pagine: Pagine, id: string): Pagine {
  if (!pagine.pages.some((p) => p.lavori.some((l) => l.id === id))) return pagine;
  return {
    ...pagine,
    pages: pagine.pages.map((p) => ({
      ...p,
      totale: Math.max(0, p.totale - 1),
      lavori: p.lavori.filter((l) => l.id !== id),
    })),
  };
}

function dopoLaScrittura(
  client: QueryClient,
  idUtente: string | null,
  errore: unknown,
  aggiorna: (pagine: Pagine) => Pagine,
) {
  rileggiPubblici(client);
  if (!idUtente) return;
  // Quante volte è usata ogni categoria.
  void client.invalidateQueries({ queryKey: chiaviGestionale.categorie(idUtente) });
  const queryKey = chiaviGestionale.lavori(idUtente);
  if (errore === null) {
    client.setQueryData<Pagine>(queryKey, (pagine) => (pagine ? aggiorna(pagine) : pagine));
    return;
  }
  ruoloSeServe(client, idUtente, errore);
  // Un campo da correggere non dice niente sull'elenco; tutto il resto sì (forse è arrivato).
  if (erroreContenuto(errore).azione !== 'campo') void client.invalidateQueries({ queryKey });
}

export type SalvataggioLavoro =
  | { dati: DatiLavoro; lavoro: LavoroSalone }
  | { dati: DatiLavoro; invio: InvioFoto; foto: FotoScelta; richiesta: string };

export function useSalvaLavoro() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (p: SalvataggioLavoro) => {
      controllaRete();
      return 'lavoro' in p
        ? salvaLavoro(supabase(), p.dati, { lavoro: p.lavoro })
        : pubblicaLavoro(supabase(), p.invio, p.foto, p.dati, p.richiesta);
    },
    onSettled: (salvato, errore) =>
      dopoLaScrittura(client, idUtente, errore, (pagine) =>
        salvato ? conLavoro(pagine, salvato) : pagine,
      ),
  });
}

export function useTogliLavoro() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    /** `rimasti`: il lavoro è già tolto, mancano solo questi file. */
    mutationFn: async ({ lavoro, rimasti }: { lavoro: LavoroSalone; rimasti: string[] }) => {
      controllaRete();
      return rimasti.length > 0
        ? cancellaFileRimasti(supabase(), rimasti)
        : togliLavoro(supabase(), lavoro);
    },
    onSettled: (rimasti, errore, { lavoro }) => {
      dopoLaScrittura(client, idUtente, errore, (pagine) => senzaLavoro(pagine, lavoro.id));
      // Rileggendo l'elenco parte anche la pulizia degli orfani (file caricati da più di un'ora).
      if (rimasti && rimasti.length > 0 && idUtente) {
        void client.invalidateQueries({ queryKey: chiaviGestionale.lavori(idUtente) });
      }
    },
  });
}

// ---------------------------------------------------------------------------------------------
// Testi

export function testoTotaleLavori(quanti: number): string {
  return `${quanti} foto`;
}

function giornoDi(istante: string, fuso: string | null): string | null {
  const data = new Date(istante);
  if (!fuso || Number.isNaN(data.getTime())) return null;
  const { giorno, mese, anno } = partiNelFuso(data, fuso);
  return `${giorno} ${nomeMese(mese)} ${anno}`;
}

/** "Sfumature, Andrea, 12 dicembre 2026, nascosto": lo screen reader non vede la foto. */
export function descrizioneLavoro(l: LavoroSalone, fuso: string | null): string {
  return [l.categoria, l.barbiere, giornoDi(l.creatoIl, fuso), l.visibile ? null : 'nascosto']
    .filter(Boolean)
    .join(', ');
}

/** "Permesso segnato il 12 dicembre 2026 da Luigi.", o `null` se non si riconosce nessuno. */
export function testoPermesso(l: LavoroSalone, fuso: string | null): string | null {
  if (l.persona !== 'consenso' || !l.consensoIl) return null;
  const giorno = giornoDi(l.consensoIl, fuso);
  if (!giorno) return null;
  return `Permesso segnato il ${giorno}${l.consensoDa ? ` da ${l.consensoDa}` : ''}.`;
}
