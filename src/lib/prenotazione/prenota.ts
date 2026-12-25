// La prenotazione: un insert con barbiere, servizio e solo l'inizio. Fine, prezzo, stato e cliente
// li scrive il trigger del database, che controlla anche tutte le regole (docs/guida/backend.md).
import { leggiMieiAppuntamenti } from '@/lib/appuntamenti/lettura';
import type { TablesInsert } from '@/lib/database.types';
import type { ClientSupabase } from '@/lib/supabase';
import { entro, secondiVerifica } from '@/lib/tempo-massimo';

import { erroreDiPrenotazione, orarioPresoDaAltri } from './errori';

type Prenotazione = { servizio: string; barbiere: string; inizio: Date };

export async function prenota(
  client: ClientSupabase,
  p: Prenotazione,
  segnale?: AbortSignal,
): Promise<string> {
  const riga: Omit<TablesInsert<'appuntamenti'>, 'prezzo_centesimi'> = {
    barbiere_id: p.barbiere,
    servizio_id: p.servizio,
    periodo: `[${p.inizio.toISOString()},)`,
  };
  const richiesta = client
    .from('appuntamenti')
    // Il prezzo lo mette il trigger dal listino, qualunque cosa mandi l'app: non si manda. Nei
    // tipi generati è obbligatorio perché la colonna non è vuota; il cast toglie solo quello.
    .insert(riga as TablesInsert<'appuntamenti'>)
    .select('id');
  const { data, error } = await (segnale ? richiesta.abortSignal(segnale) : richiesta).single();
  if (error) throw error;
  return data.id;
}

/**
 * "Chiunque" con un orario scelto: prova i barbieri liberi a quell'ora nell'ordine del salone.
 * Se uno viene preso nel frattempo (23P01 sul vincolo del barbiere, o `lascia_buco`: con lui
 * resterebbe un buco) prova il successivo; con qualunque altro errore (anche il 23P01 del cliente
 * stesso) si ferma, perché gli altri barbieri darebbero lo stesso risultato (specifica, R-01). Restituisce id e barbiere dell'appuntamento.
 */
export async function prenotaConChiunque(
  client: ClientSupabase,
  p: { servizio: string; inizio: Date; barbieri: string[] },
  segnale?: AbortSignal,
): Promise<{ id: string; barbiere: string }> {
  if (p.barbieri.length === 0) throw new Error('Nessun barbiere libero a quell’ora');
  let ultimo: unknown;
  for (const barbiere of p.barbieri) {
    try {
      const id = await prenota(
        client,
        { servizio: p.servizio, barbiere, inizio: p.inizio },
        segnale,
      );
      return { id, barbiere };
    } catch (errore) {
      if (!orarioPresoDaAltri(errore)) throw errore;
      ultimo = errore;
    }
  }
  throw ultimo;
}

/**
 * Dopo un errore che può nascondere una prenotazione riuscita, si guarda se c'è già. Succede
 * quando l'inserimento arriva al server ma la risposta si perde (rete che cade): l'app vede un
 * errore e, al "Riprova", il server rifiuta con `gia_prenotato` o con la sovrapposizione del
 * cliente. Se tra gli appuntamenti del cliente c'è uno prenotato con lo stesso servizio e lo
 * stesso inizio, la prenotazione è riuscita. Se anche questa lettura fallisce, o non risponde in fretta, resta l'errore.
 */
export async function prenotazioneRegistrata(
  client: ClientSupabase,
  p: { servizio: string; inizio: Date },
): Promise<{ id: string; barbiere: string } | null> {
  try {
    const miei = await entro(secondiVerifica, () => leggiMieiAppuntamenti(client));
    const trovato = miei.find(
      (a) =>
        a.stato === 'prenotato' &&
        a.servizio.id === p.servizio &&
        a.inizio.getTime() === p.inizio.getTime(),
    );
    return trovato ? { id: trovato.id, barbiere: trovato.barbiere.id } : null;
  } catch {
    return null;
  }
}

/** Gli errori dopo cui la prenotazione potrebbe essere comunque riuscita. */
export function erroreDaVerificare(errore: unknown): boolean {
  const azione = erroreDiPrenotazione(errore).azione;
  return azione === 'rete' || azione === 'generico' || azione === 'tuo_appuntamento';
}
