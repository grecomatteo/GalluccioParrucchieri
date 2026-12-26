// Tipi di taglio e reparti: aggiungere, rinominare, spegnere, eliminare e mettere in ordine (0082).
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaviGestionale } from './chiavi';
import {
  controllaRete,
  rifiutoCerto,
  rileggiPubblici,
  ruoloSeServe,
  type Ambito,
  type Categoria,
} from './contenuti';
import { insisti } from './insisti';

export type DatiCategoria = { nome: string; attiva: boolean };

/** I limiti del database (0081), nome già ripulito dagli spazi. */
export const lunghezzaNomeCategoria = { minima: 2, massima: 30 };

export function nomeCategoriaValido(nome: string): boolean {
  const n = nome.trim().length;
  return n >= lunghezzaNomeCategoria.minima && n <= lunghezzaNomeCategoria.massima;
}

/**
 * `gia` null: una voce nuova. Non si ripete da sola se la risposta si perde: il server non
 * riconosce la stessa richiesta. Chi tocca di nuovo trova il nome già preso, non un doppione.
 */
export async function salvaCategoria(
  client: ClientSupabase,
  ambito: Ambito,
  dati: DatiCategoria,
  gia: Categoria | null,
): Promise<void> {
  const { error } = await client.rpc('salva_categoria', {
    // I tipi generati non dicono che questo parametro accetta null (una voce nuova).
    categoria: (gia?.id ?? null) as string,
    ambito,
    nome: dati.nome.trim(),
    attiva: dati.attiva,
    ...(gia ? { versione: gia.versione } : {}),
  });
  if (error) throw error;
}

export function togliCategoria(client: ClientSupabase, id: string): Promise<void> {
  return insisti(
    async (segnale) => {
      const { error } = await client.rpc('togli_categoria', { categoria: id }).abortSignal(segnale);
      if (error) throw error;
    },
    (errore) => !rifiutoCerto(errore),
  );
}

export function ordinaCategorie(
  client: ClientSupabase,
  ambito: Ambito,
  ids: readonly string[],
): Promise<void> {
  return insisti(
    async (segnale) => {
      const { error } = await client
        .rpc('ordina_categorie', { ambito, ids: [...ids] })
        .abortSignal(segnale);
      if (error) throw error;
    },
    (errore) => !rifiutoCerto(errore),
  );
}

/** Si chiude quando l'elenco è riletto: la schermata mostra subito quello che c'è davvero. */
async function dopoLaScrittura(client: QueryClient, idUtente: string | null, errore: unknown) {
  rileggiPubblici(client);
  if (!idUtente) return;
  if (errore !== null) ruoloSeServe(client, idUtente, errore);
  // Ogni foto porta il nome del suo tipo di taglio, ogni prodotto quello del suo reparto.
  void client.invalidateQueries({ queryKey: chiaviGestionale.lavori(idUtente) });
  void client.invalidateQueries({ queryKey: chiaviGestionale.vetrina(idUtente) });
  await client.invalidateQueries({ queryKey: chiaviGestionale.categorie(idUtente) });
}

export function useSalvaCategoria(ambito: Ambito) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (p: { dati: DatiCategoria; gia: Categoria | null }) => {
      controllaRete();
      return salvaCategoria(supabase(), ambito, p.dati, p.gia);
    },
    onSettled: (_r, errore) => dopoLaScrittura(client, idUtente, errore),
  });
}

export function useTogliCategoria() {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (id: string) => {
      controllaRete();
      return togliCategoria(supabase(), id);
    },
    onSettled: (_r, errore) => dopoLaScrittura(client, idUtente, errore),
  });
}

export function useOrdinaCategorie(ambito: Ambito) {
  const client = useQueryClient();
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useMutation({
    mutationFn: async (ids: readonly string[]) => {
      controllaRete();
      return ordinaCategorie(supabase(), ambito, ids);
    },
    onSettled: (_r, errore) => dopoLaScrittura(client, idUtente, errore),
  });
}

/** "Nessuna foto", "1 prodotto", "12 foto". */
export function testoUso(ambito: Ambito, quanti: number): string {
  if (ambito === 'lavori') return quanti === 0 ? 'Nessuna foto' : `${quanti} foto`;
  if (quanti === 0) return 'Nessun prodotto';
  return quanti === 1 ? '1 prodotto' : `${quanti} prodotti`;
}
