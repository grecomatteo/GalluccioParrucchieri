// Disdire e spostare: due funzioni del database, che controllano proprietario, stato e limite e
// scrivono il motivo. Lo spostamento è atomico: il vecchio orario si libera solo se il nuovo è
// confermato (docs/guida/backend.md, "Come sposta il cliente").
import type { ClientSupabase } from '@/lib/supabase';

export async function annullaAppuntamento(client: ClientSupabase, id: string): Promise<void> {
  const { error } = await client.rpc('annulla_appuntamento', { appuntamento_id: id });
  if (error) throw error;
}

/** Restituisce l'id del nuovo appuntamento. `barbiere` vuoto = lo stesso di prima. */
export async function spostaAppuntamento(
  client: ClientSupabase,
  p: { id: string; inizio: Date; barbiere?: string | null },
): Promise<string> {
  const { data, error } = await client.rpc('sposta_appuntamento', {
    appuntamento_id: p.id,
    nuovo_inizio: p.inizio.toISOString(),
    ...(p.barbiere ? { nuovo_barbiere: p.barbiere } : {}),
  });
  if (error) throw error;
  if (typeof data !== 'string' || !data) throw new Error('Spostamento senza risposta');
  return data;
}
