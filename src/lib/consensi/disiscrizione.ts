// "Non riceverne più" dal collegamento in fondo alle email promozionali (T5-05):
// `/disiscrizione#g=<gettone>`. Il gettone sta dopo `#`, che il browser non manda al server: non
// finisce nei log. Permette solo di smettere, senza accesso.
import type { Esito } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import type { ClientSupabase } from '@/lib/supabase';

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Il gettone nella parte dopo `#`, o null se manca o è rotto (un collegamento tagliato a metà). */
export function gettoneDaFrammento(frammento: string): string | null {
  const gettone = new URLSearchParams(frammento.replace(/^#/, '')).get('g')?.trim() ?? '';
  return uuid.test(gettone) ? gettone.toLowerCase() : null;
}

/** Il server risponde "fatto" anche per un gettone inventato: non dice se un account esiste. */
export async function disiscrivi(client: () => ClientSupabase, gettone: string): Promise<Esito> {
  try {
    const { error } = await client().rpc('disiscrivi', { gettone });
    return error ? { ok: false, messaggio: messaggioErrore(error) } : { ok: true };
  } catch (errore) {
    return { ok: false, messaggio: messaggioErrore(errore) };
  }
}
