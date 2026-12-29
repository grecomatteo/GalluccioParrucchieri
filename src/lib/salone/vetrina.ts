// La vetrina come la vedono i clienti (migrazione 0081), e come si scrive un prodotto anche nel
// gestionale. Si guarda e basta: l'app non vende.
import { useQuery } from '@tanstack/react-query';

import { prezzoInEuro } from '@/lib/prezzo';
import { supabase, type ClientSupabase } from '@/lib/supabase';

import { chiaveContenuti } from './chiavi-contenuti';
import { oggettoDa, positivoDa, testoDa, vociFiltro, type VoceFiltro } from './righe';

/** Come si vende: a millilitri, a grammi, o a pezzo (un pettine). */
export type Unita = 'ml' | 'g' | 'pezzo';

/**
 * Il prezzo al litro o al chilo, accanto a quello di vendita (Codice del consumo, art. 14):
 * 14 € per 100 ml sono "140 €/l". `null` a pezzo, o con una quantità che non ha senso.
 */
export function prezzoPerUnita(
  centesimi: number,
  quantita: number | null,
  unita: Unita,
): string | null {
  if (unita === 'pezzo' || quantita === null || !(quantita > 0) || !(centesimi > 0)) return null;
  const perMille = Math.round((centesimi * 1000) / quantita);
  if (!Number.isFinite(perMille)) return null;
  return `${prezzoInEuro(perMille)}/${unita === 'ml' ? 'l' : 'kg'}`;
}

/** "100 ml", "75,5 g"; `null` a pezzo. */
export function testoQuantita(quantita: number | null, unita: Unita): string | null {
  if (unita === 'pezzo' || quantita === null) return null;
  return `${String(quantita).replace('.', ',')}\u00a0${unita}`;
}

export type Prodotto = {
  id: string;
  foto: string;
  nome: string;
  descrizione: string;
  prezzoCentesimi: number;
  /** In `unita`; `null` a pezzo. */
  quantita: number | null;
  unita: Unita;
  repartoId: string | null;
};

/** Una riga del database; saltata se manca qualcosa senza cui il prodotto non si mostra. */
export function prodottoDaRiga(v: unknown): Prodotto[] {
  const r = oggettoDa(v);
  const id = testoDa(r?.id);
  const foto = testoDa(r?.foto);
  const nome = testoDa(r?.nome);
  const prezzoCentesimi = positivoDa(r?.prezzo_centesimi);
  const unita = r?.unita;
  if (!r || !id || !foto || !nome || prezzoCentesimi === null) return [];
  if (unita !== 'ml' && unita !== 'g' && unita !== 'pezzo') return [];
  const quantita = positivoDa(r.quantita);
  // Senza la quantità non si può scrivere il prezzo per unità, che è obbligatorio.
  if (unita !== 'pezzo' && quantita === null) return [];
  return [
    {
      id,
      foto,
      nome,
      descrizione: testoDa(r.descrizione) ?? '',
      prezzoCentesimi,
      quantita: unita === 'pezzo' ? null : quantita,
      unita,
      repartoId: testoDa(r.categoria_id),
    },
  ];
}

export async function leggiVetrinaPubblica(
  client: ClientSupabase,
): Promise<{ reparti: VoceFiltro[]; prodotti: Prodotto[] }> {
  const { data, error } = await client.rpc('elenco_vetrina');
  if (error) throw error;
  const r = oggettoDa(data);
  if (!r || !Array.isArray(r.prodotti)) throw new Error('Vetrina illeggibile');
  return { reparti: vociFiltro(r.reparti), prodotti: r.prodotti.flatMap(prodottoDaRiga) };
}

/** I prodotti sono al massimo 100: si leggono insieme e il reparto si sceglie senza richieste. */
export function useVetrina() {
  return useQuery({
    queryKey: [...chiaveContenuti, 'vetrina'],
    queryFn: () => leggiVetrinaPubblica(supabase()),
  });
}

/**
 * "Tenuta forte, 100 ml": il punto finale di chi scrive la descrizione non resta in mezzo. La virgola
 * e non il puntino, che con una descrizione lunga resterebbe appeso a fine riga.
 */
export function dettagliProdotto(p: Prodotto): string {
  const quantita = testoQuantita(p.quantita, p.unita);
  const descrizione = quantita ? p.descrizione.replace(/\.\s*$/, '') : p.descrizione;
  return [descrizione, quantita].filter(Boolean).join(', ');
}

/** Tutto quello che c'è scritto, in una frase per lo screen reader. */
export function etichettaProdotto(p: Prodotto): string {
  return [
    p.nome,
    dettagliProdotto(p),
    prezzoInEuro(p.prezzoCentesimi),
    prezzoPerUnita(p.prezzoCentesimi, p.quantita, p.unita)
      ?.replace('/l', ' al litro')
      .replace('/kg', ' al chilo'),
  ]
    .filter(Boolean)
    .join(', ');
}
