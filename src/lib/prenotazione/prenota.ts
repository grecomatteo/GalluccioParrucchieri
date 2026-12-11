// La prenotazione: un insert con barbiere, servizio e solo l'inizio. Fine, prezzo, stato e cliente
// li scrive il trigger del database, che controlla anche tutte le regole (docs/guida/backend.md).
import type { TablesInsert } from '@/lib/database.types';
import type { ClientSupabase } from '@/lib/supabase';

import { orarioPresoDaAltri } from './errori';

type Prenotazione = { servizio: string; barbiere: string; inizio: Date };

export async function prenota(client: ClientSupabase, p: Prenotazione): Promise<string> {
  const riga: Omit<TablesInsert<'appuntamenti'>, 'prezzo_centesimi'> = {
    barbiere_id: p.barbiere,
    servizio_id: p.servizio,
    periodo: `[${p.inizio.toISOString()},)`,
  };
  const { data, error } = await client
    .from('appuntamenti')
    // Il prezzo lo mette il trigger dal listino, qualunque cosa mandi l'app: non si manda. Nei
    // tipi generati è obbligatorio perché la colonna non è vuota; il cast toglie solo quello.
    .insert(riga as TablesInsert<'appuntamenti'>)
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

/**
 * "Chiunque" con un orario scelto: prova i barbieri liberi a quell'ora nell'ordine del salone.
 * Se uno viene preso nel frattempo (23P01 sul vincolo del barbiere) prova il successivo; con
 * qualunque altro errore (anche il 23P01 del cliente stesso) si ferma, perché gli altri barbieri
 * darebbero lo stesso risultato (specifica, R-01). Restituisce id e barbiere dell'appuntamento.
 */
export async function prenotaConChiunque(
  client: ClientSupabase,
  p: { servizio: string; inizio: Date; barbieri: string[] },
): Promise<{ id: string; barbiere: string }> {
  if (p.barbieri.length === 0) throw new Error('Nessun barbiere libero a quell’ora');
  let ultimo: unknown;
  for (const barbiere of p.barbieri) {
    try {
      const id = await prenota(client, { servizio: p.servizio, barbiere, inizio: p.inizio });
      return { id, barbiere };
    } catch (errore) {
      if (!orarioPresoDaAltri(errore)) throw errore;
      ultimo = errore;
    }
  }
  throw ultimo;
}
