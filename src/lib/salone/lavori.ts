// "I nostri lavori" come li vedono i clienti (migrazione 0081): elenco a pagine con i filtri, un lavoro
// solo, e il posto di ogni foto nella griglia sfalsata. Il gestionale ha le sue letture.
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';

import type { Json } from '@/lib/database.types';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaveContenuti } from './chiavi-contenuti';
import { nomeMese, partiNelFuso } from './fuso';

export type Lavoro = {
  id: string;
  /** La foto, o la copertina di un video. */
  foto: string;
  larghezza: number;
  altezza: number;
  categoria: string;
  /** `null` se non si dice o se non lavora più in salone. */
  barbiere: { id: string; nome: string } | null;
  creatoIl: string;
};

export type VoceFiltro = { id: string; nome: string };
export type FiltroLavori = { categoria: string | null; barbiere: string | null };
export type PaginaLavoriPubblici = {
  lavori: Lavoro[];
  dopo: Json;
  /** Solo con la prima pagina: i filtri che portano a qualcosa. */
  categorie: VoceFiltro[];
  barbieri: VoceFiltro[];
};

type Riga = Record<string, unknown>;
const oggetto = (v: unknown): Riga | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Riga) : null;
const testo = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const misura = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;

/** Una riga del database; saltata se manca qualcosa senza cui non si mostra. */
function daRiga(v: unknown): Lavoro[] {
  const r = oggetto(v);
  const id = testo(r?.id);
  const foto = testo(r?.copertina) ?? testo(r?.file);
  const larghezza = misura(r?.larghezza);
  const altezza = misura(r?.altezza);
  const creatoIl = testo(r?.creato_il);
  if (!r || !id || !foto || !larghezza || !altezza || !creatoIl) return [];
  const barbiereId = testo(r.barbiere_id);
  const barbiere = testo(r.barbiere);
  return [
    {
      id,
      foto,
      larghezza,
      altezza,
      creatoIl,
      categoria: testo(r.categoria) ?? '',
      barbiere: barbiereId && barbiere ? { id: barbiereId, nome: barbiere } : null,
    },
  ];
}

export function vociFiltro(v: unknown): VoceFiltro[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const r = oggetto(x);
    const id = testo(r?.id);
    const nome = testo(r?.nome);
    return id && nome ? [{ id, nome }] : [];
  });
}

export async function leggiLavoriPubblici(
  client: ClientSupabase,
  { categoria, barbiere }: FiltroLavori,
  dopo: Json,
): Promise<PaginaLavoriPubblici> {
  const { data, error } = await client.rpc('elenco_lavori', {
    ...(categoria && { categoria }),
    ...(barbiere && { barbiere }),
    ...(dopo !== null && { dopo }),
  });
  if (error) throw error;
  const r = oggetto(data);
  if (!r || !Array.isArray(r.lavori)) throw new Error('Elenco dei lavori illeggibile');
  return {
    lavori: r.lavori.flatMap(daRiga),
    dopo: (r.dopo as Json | undefined) ?? null,
    categorie: vociFiltro(r.categorie),
    barbieri: vociFiltro(r.barbieri),
  };
}

/**
 * Un lavoro solo; `null` se non c'è, è nascosto o il suo tipo è spento (lo decide la RLS). Il nome
 * del tipo si legge a parte, nello stesso momento: `categorie(nome)` unirebbe anche su `ambito`, che
 * i clienti non possono leggere, e il database rifiuterebbe tutta la richiesta.
 */
export async function leggiLavoro(client: ClientSupabase, id: string): Promise<Lavoro | null> {
  const [lavoro, tipi] = await Promise.all([
    client
      .from('lavori')
      .select(
        'id, file, copertina, larghezza, altezza, creato_il, categoria_id, barbieri(id, nome, attivo)',
      )
      .eq('id', id)
      .maybeSingle(),
    client.from('categorie').select('id, nome').eq('ambito', 'lavori'),
  ]);
  if (lavoro.error) throw lavoro.error;
  if (tipi.error) throw tipi.error;
  if (!lavoro.data) return null;
  const { barbieri, categoria_id, ...riga } = lavoro.data;
  const attivo = barbieri?.attivo ? barbieri : null;
  return (
    daRiga({
      ...riga,
      categoria: tipi.data.find((t) => t.id === categoria_id)?.nome,
      barbiere_id: attivo?.id,
      barbiere: attivo?.nome,
    })[0] ?? null
  );
}

const chiaveLavori = [...chiaveContenuti, 'lavori'] as const;

export function useLavori(filtro: FiltroLavori) {
  return useInfiniteQuery({
    queryKey: [...chiaveLavori, filtro.categoria, filtro.barbiere],
    queryFn: ({ pageParam }) => leggiLavoriPubblici(supabase(), filtro, pageParam),
    initialPageParam: null as Json,
    getNextPageParam: (ultima) => ultima.dopo,
  });
}

/** Dall'elenco la foto si vede subito; si rilegge comunque, perché può essere stata tolta. */
/** Tolto o nascosto: sparisce subito anche dagli elenchi già letti, senza rileggere le pagine. */
function dimenticaLavoro(client: QueryClient, id: string) {
  client.setQueriesData<InfiniteData<PaginaLavoriPubblici>>(
    { queryKey: chiaveLavori },
    (dati) =>
      dati && {
        ...dati,
        pages: dati.pages.map((p) => ({ ...p, lavori: p.lavori.filter((l) => l.id !== id) })),
      },
  );
}

export function useLavoro(id: string | null) {
  const client = useQueryClient();
  return useQuery({
    queryKey: [...chiaveContenuti, 'lavoro', id],
    queryFn: async () => {
      const lavoro = await leggiLavoro(supabase(), id as string);
      if (!lavoro) dimenticaLavoro(client, id as string);
      return lavoro;
    },
    enabled: id !== null,
    initialData: () => {
      for (const [, dati] of client.getQueriesData<InfiniteData<PaginaLavoriPubblici>>({
        queryKey: chiaveLavori,
      })) {
        const trovato = dati?.pages.flatMap((p) => p.lavori).find((l) => l.id === id);
        if (trovato) return trovato;
      }
      return undefined;
    },
    initialDataUpdatedAt: 0,
  });
}

/** Le pagine in un elenco solo; un lavoro arrivato due volte (pubblicato intanto) conta una volta. */
export function unisciPagine(pagine: readonly PaginaLavoriPubblici[]): Lavoro[] {
  return [...new Map(pagine.flatMap((p) => p.lavori).map((l) => [l.id, l])).values()];
}

// ---------------------------------------------------------------------------------------------
// La griglia sfalsata

/** Oltre, una foto si taglia al centro: un panorama o una striscia rovinerebbe la griglia. */
export const proporzioni = { minima: 2 / 3, massima: 3 / 2 };

export type Posto = { colonna: number; x: number; y: number; larghezza: number; altezza: number };

/**
 * Il posto di ogni foto, con le misure del database: si conosce prima che la foto arrivi, così
 * niente salta e si può disegnare solo quello che è in vista. Ogni foto va nella colonna più corta;
 * le `y` quindi non tornano mai indietro e una pagina in più non sposta quelle già disegnate.
 */
export function disponiInColonne(
  foto: readonly { larghezza: number; altezza: number }[],
  { colonne, larghezza, spazio }: { colonne: number; larghezza: number; spazio: number },
): { posti: Posto[]; altezza: number } {
  const quante = Math.max(1, Math.floor(colonne));
  const lato = Math.max(0, Math.floor((larghezza - spazio * (quante - 1)) / quante));
  const fondo = Array.from({ length: quante }, () => 0);
  const posti = foto.map((f) => {
    const y = Math.min(...fondo);
    const colonna = fondo.indexOf(y);
    const altezza = Math.round(lato / proporzioneInGriglia(f));
    fondo[colonna] = y + altezza + spazio;
    return { colonna, x: colonna * (lato + spazio), y, larghezza: lato, altezza };
  });
  return { posti, altezza: Math.max(0, Math.max(...fondo) - spazio) };
}

export function proporzioneInGriglia(f: { larghezza: number; altezza: number }): number {
  return Math.min(proporzioni.massima, Math.max(proporzioni.minima, f.larghezza / f.altezza));
}

// ---------------------------------------------------------------------------------------------
// Testi

/** "12 dicembre 2026", o `null` senza il fuso o con una data rovinata. */
export function giornoInFrase(istante: string, fuso: string | null): string | null {
  const data = new Date(istante);
  if (!fuso || Number.isNaN(data.getTime())) return null;
  const { giorno, mese, anno } = partiNelFuso(data, fuso);
  return `${giorno} ${nomeMese(mese)} ${anno}`;
}

/** "Sfumature, Andrea, 12 dicembre 2026": quello che lo screen reader dice al posto della foto. */
export function descrizioneFoto(l: Lavoro, fuso: string | null): string {
  return [l.categoria, l.barbiere?.nome, giornoInFrase(l.creatoIl, fuso)]
    .filter(Boolean)
    .join(', ');
}

/** "Prenota con Andrea", o "Prenota un taglio" se non si sa con chi. */
export function testoPrenotaCon(barbiere: string | null | undefined): string {
  return barbiere ? `Prenota con ${barbiere}` : 'Prenota un taglio';
}
