// Gli ultimi 10 lavori e i primi 10 prodotti della Home (migrazione 0081): una richiesta sola, che
// non trattiene le altre sezioni.
import type { ClientSupabase } from '@/lib/supabase';

import { lavoroDaRiga, type Lavoro } from './lavori';
import { oggettoDa, testoDa } from './righe';
import { prodottoDaRiga, type Prodotto } from './vetrina';

/** Qui il barbiere è solo un nome: per prenotare con lui si apre la foto. */
export type LavoroInHome = Omit<Lavoro, 'barbiere'> & { barbiere: { nome: string } | null };
export type ContenutiHome = { lavori: LavoroInHome[]; prodotti: Prodotto[] };

export async function leggiContenutiHome(client: ClientSupabase): Promise<ContenutiHome> {
  const { data, error } = await client.rpc('contenuti_home');
  if (error) throw error;
  const r = oggettoDa(data);
  if (!r || !Array.isArray(r.lavori) || !Array.isArray(r.prodotti)) {
    throw new Error('Contenuti della Home illeggibili');
  }
  return {
    lavori: r.lavori.flatMap((riga) => {
      const nome = testoDa(oggettoDa(riga)?.barbiere);
      return lavoroDaRiga(riga).map((l) => ({ ...l, barbiere: nome ? { nome } : null }));
    }),
    prodotti: r.prodotti.flatMap(prodottoDaRiga),
  };
}
