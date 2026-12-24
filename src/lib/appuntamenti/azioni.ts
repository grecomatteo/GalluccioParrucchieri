// Disdire e spostare: due funzioni del database, che controllano proprietario, stato e limite e
// scrivono il motivo. Lo spostamento è atomico: il vecchio orario si libera solo se il nuovo è
// confermato (docs/guida/backend.md, "Come sposta il cliente").
import { erroreDiPrenotazione, orarioPresoDaAltri } from '@/lib/prenotazione/errori';
import type { ClientSupabase } from '@/lib/supabase';
import { entro, secondiVerifica } from '@/lib/tempo-massimo';

import { leggiMieiAppuntamenti } from './lettura';

export async function annullaAppuntamento(
  client: ClientSupabase,
  id: string,
  segnale?: AbortSignal,
): Promise<void> {
  const richiesta = client.rpc('annulla_appuntamento', { appuntamento_id: id });
  const { error } = await (segnale ? richiesta.abortSignal(segnale) : richiesta);
  if (error) throw error;
}

/** Restituisce l'id del nuovo appuntamento. `barbiere` vuoto = lo stesso di prima. */
export async function spostaAppuntamento(
  client: ClientSupabase,
  p: { id: string; inizio: Date; barbiere?: string | null },
  segnale?: AbortSignal,
): Promise<string> {
  const richiesta = client.rpc('sposta_appuntamento', {
    appuntamento_id: p.id,
    nuovo_inizio: p.inizio.toISOString(),
    ...(p.barbiere ? { nuovo_barbiere: p.barbiere } : {}),
  });
  const { data, error } = await (segnale ? richiesta.abortSignal(segnale) : richiesta);
  if (error) throw error;
  if (typeof data !== 'string' || !data) throw new Error('Spostamento senza risposta');
  return data;
}

/**
 * Lo spostamento con un orario scelto fra più barbieri ("Chiunque"): prova i barbieri liberi a
 * quell'ora nell'ordine del salone; se uno viene preso nel frattempo (23P01 sul vincolo del
 * barbiere) prova il successivo, con qualunque altro errore si ferma (come la prenotazione).
 */
export async function spostaConChiunque(
  client: ClientSupabase,
  p: { id: string; inizio: Date; barbieri: string[] },
  segnale?: AbortSignal,
): Promise<{ id: string; barbiere: string }> {
  if (p.barbieri.length === 0) throw new Error('Nessun barbiere libero a quell’ora');
  let ultimo: unknown;
  for (const barbiere of p.barbieri) {
    try {
      const id = await spostaAppuntamento(
        client,
        { id: p.id, inizio: p.inizio, barbiere },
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
 * Gli errori dopo cui lo spostamento potrebbe essere riuscito: la rete, uno sconosciuto, oppure
 * `non_annullabile` al secondo tentativo (il vecchio è già annullato: da chi, lo dice la lettura).
 */
export function spostamentoDaVerificare(errore: unknown): boolean {
  const e = erroreDiPrenotazione(errore);
  return e.azione === 'rete' || e.azione === 'generico' || e.codice === 'non_annullabile';
}

/**
 * Dopo un errore che può nascondere uno spostamento riuscito (risposta persa): se tra gli
 * appuntamenti del cliente ce n'è uno prenotato che sostituisce quello vecchio, è riuscito. Se
 * anche la lettura fallisce, o non risponde in fretta, resta l'errore.
 */
export async function spostamentoRegistrato(
  client: ClientSupabase,
  vecchio: string,
): Promise<{ id: string; barbiere: string } | null> {
  try {
    const miei = await entro(secondiVerifica, () => leggiMieiAppuntamenti(client));
    const nuovo = miei.find((a) => a.stato === 'prenotato' && a.sostituisceId === vecchio);
    return nuovo ? { id: nuovo.id, barbiere: nuovo.barbiere.id } : null;
  } catch {
    return null;
  }
}
