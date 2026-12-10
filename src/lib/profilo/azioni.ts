// Azioni del profilo: salvare i dati personali, cambiare il consenso a auguri e sconti, uscire.
// Ricevono il client, così i test usano un client finto. Gli errori diventano frasi per il
// cliente con lo stesso traduttore dell'accesso; i dettagli tecnici non vanno a schermo.
import type { Esito } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import type { ClientSupabase } from '@/lib/supabase';

import type { DatiPersonali } from './validazione';

function esito(error: unknown): Esito {
  return error ? { ok: false, messaggio: messaggioErrore(error) } : { ok: true };
}

async function senzaEccezioni(azione: () => PromiseLike<{ error: unknown }>): Promise<Esito> {
  try {
    const { error } = await azione();
    return esito(error);
  } catch (errore) {
    return esito(errore ?? new Error('errore'));
  }
}

export function salvaDatiPersonali(
  client: ClientSupabase,
  idUtente: string,
  dati: DatiPersonali,
): Promise<Esito> {
  return senzaEccezioni(() =>
    client
      .from('profili')
      .update({
        nome: dati.nome,
        cognome: dati.cognome,
        data_nascita: dati.dataNascita,
        telefono: dati.telefono,
      })
      .eq('id', idUtente),
  );
}

/** La data del consenso la scrive il database (trigger della migrazione 0002), non l'app. */
export function cambiaConsenso(
  client: ClientSupabase,
  idUtente: string,
  acceso: boolean,
): Promise<Esito> {
  return senzaEccezioni(() =>
    client.from('profili').update({ consenso_promozioni: acceso }).eq('id', idUtente),
  );
}

/**
 * Esce. Prima chiede al server di chiudere tutte le sessioni dell'account; se il server non
 * risponde (senza rete) la sessione si toglie comunque da questo dispositivo: uscire deve sempre
 * funzionare. In quel caso il token di rinnovo resta valido sul server fino alla sua scadenza.
 */
export async function esciDalDispositivo(client: ClientSupabase): Promise<Esito> {
  try {
    const { error } = await client.auth.signOut();
    if (!error) return { ok: true };
  } catch {
    // si prova solo sul dispositivo
  }
  try {
    const { error } = await client.auth.signOut({ scope: 'local' });
    return esito(error);
  } catch (errore) {
    return esito(errore);
  }
}
