// Gli orari liberi di un barbiere in un giorno per lo staff, da `orari_liberi_salone` (0032):
// senza preavviso, senza limite dei giorni prenotabili e senza le regole del cliente. `ignora`
// libera l'orario dell'appuntamento che si sta spostando (0033). Dalla 0040 ogni orario dice anche
// se lascerebbe un buco che un cliente non potrebbe prenotare (`lasciaBuco`): lo staff lo vede
// segnato e lo prenota lo stesso.
import type { OrarioLibero } from '@/lib/prenotazione/orari';
import { righePerRichiesta } from '@/lib/prenotazione/orari';
import { leggiIstante } from '@/lib/salone/appuntamento';
import type { ClientSupabase } from '@/lib/supabase';

import type { RichiestaOrariLiberi } from './chiavi';
import { dataValida } from './agenda';
import { rifiutoLocale } from './errori';

/** Un orario libero per lo staff: `lasciaBuco` se a un cliente non sarebbe offerto (0040). */
export type OrarioLiberoSalone = OrarioLibero & { lasciaBuco: boolean };

/**
 * Un barbiere in un giorno ha al più 288 orari (uno ogni 5 minuti per 24 ore), molto sotto le
 * 1000 righe che PostgREST dà per richiesta (regola R6). Il limite si chiede lo stesso: se un
 * giorno una risposta arrivasse piena vorrebbe dire che qualcosa è cambiato nel server, e meglio
 * un errore che una griglia tagliata senza dirlo.
 */
export async function leggiOrariLiberiSalone(
  client: ClientSupabase,
  r: RichiestaOrariLiberi,
): Promise<OrarioLiberoSalone[]> {
  if (!dataValida(r.giorno) || !r.servizio || !r.barbiere) {
    throw rifiutoLocale('parametri_non_validi', 'Richiesta non valida');
  }
  const { data, error } = await client
    .rpc('orari_liberi_salone', {
      servizio: r.servizio,
      barbiere: r.barbiere,
      giorno: r.giorno,
      ...(r.ignora ? { ignora: r.ignora } : {}),
    })
    .order('inizio')
    .limit(righePerRichiesta);
  if (error) throw error;
  const righe = data ?? [];
  if (righe.length >= righePerRichiesta) {
    throw new Error('orari_liberi_salone: risposta piena, forse tagliata');
  }
  const orari: OrarioLiberoSalone[] = [];
  for (const riga of righe) {
    const inizio = typeof riga.inizio === 'string' ? leggiIstante(riga.inizio) : null;
    if (inizio && riga.barbiere_id) {
      // Solo un `true` vero segna il buco: un valore mancante non inventa un avviso.
      orari.push({ barbiereId: riga.barbiere_id, inizio, lasciaBuco: riga.lascia_buco === true });
    }
  }
  if (righe.length > 0 && orari.length === 0) {
    throw new Error('orari_liberi_salone: orari illeggibili');
  }
  return orari;
}
