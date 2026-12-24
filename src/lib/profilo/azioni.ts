// Azioni del profilo: salvare i dati personali, cambiare il consenso a offerte e sorprese, uscire.
// Ricevono il client, così i test usano un client finto. Gli errori diventano frasi per il
// cliente con lo stesso traduttore dell'accesso; i dettagli tecnici non vanno a schermo.
import { registraTelefono, togliTelefono } from '@/lib/notifiche/telefono';
import type { Esito } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import { dimenticaUscitaVoluta, segnaUscitaVoluta } from '@/lib/accesso/uscita';
import type { CampoPreferenza } from '@/lib/notifiche/preferenze';
import type { ClientSupabase } from '@/lib/supabase';

import type { DatiPersonali } from './validazione';

function esito(error: unknown): Esito {
  return error ? { ok: false, messaggio: messaggioErrore(error) } : { ok: true };
}

/** Quando l'aggiornamento non tocca nessuna riga: profilo assente o account eliminato altrove. */
export const profiloNonTrovato =
  'Non trovo il tuo profilo. Esci, rientra e riprova; se succede ancora, scrivi al salone.';

export async function salvaDatiPersonali(
  client: ClientSupabase,
  idUtente: string,
  dati: DatiPersonali,
): Promise<Esito> {
  try {
    // Senza `select` PostgREST risponde "ok" anche se non ha aggiornato nessuna riga.
    const { data, error } = await client
      .from('profili')
      .update({
        nome: dati.nome,
        cognome: dati.cognome,
        data_nascita: dati.dataNascita,
        telefono: dati.telefono,
      })
      .eq('id', idUtente)
      .select('id');
    if (error) return esito(error);
    if (!data || data.length === 0) return { ok: false, messaggio: profiloNonTrovato };
    return { ok: true };
  } catch (errore) {
    return esito(errore ?? new Error('errore'));
  }
}

export type EsitoConsenso =
  | { ok: true; consensoPromozioni: boolean; consensoPromozioniIl: string | null }
  | { ok: false; messaggio: string };

/**
 * La data del consenso la scrive il database (trigger della migrazione 0002), non l'app: si
 * restituisce la riga salvata, così la schermata mostra il valore vero anche se la rilettura
 * del profilo dopo non riesce.
 */
export async function cambiaConsenso(
  client: ClientSupabase,
  idUtente: string,
  acceso: boolean,
): Promise<EsitoConsenso> {
  try {
    const { data, error } = await client
      .from('profili')
      .update({ consenso_promozioni: acceso })
      .eq('id', idUtente)
      .select('consenso_promozioni, consenso_promozioni_il');
    if (error) return { ok: false, messaggio: messaggioErrore(error) };
    const riga = data?.[0];
    if (!riga) return { ok: false, messaggio: profiloNonTrovato };
    return {
      ok: true,
      consensoPromozioni: riga.consenso_promozioni,
      consensoPromozioniIl: riga.consenso_promozioni_il,
    };
  } catch (errore) {
    return { ok: false, messaggio: messaggioErrore(errore ?? new Error('errore')) };
  }
}

export type EsitoPromemoria = { ok: true; acceso: boolean } | { ok: false; messaggio: string };

/**
 * Accende o spegne un promemoria del cliente o un avviso dello staff (schermate "Notifiche" e
 * "Il mio account"). Come per il consenso si restituisce il valore salvato dal database:
 * l'interruttore è giusto anche se la rilettura dopo non riesce.
 */
export async function cambiaPromemoria(
  client: ClientSupabase,
  idUtente: string,
  campo: CampoPreferenza,
  acceso: boolean,
): Promise<EsitoPromemoria> {
  try {
    const { data, error } = await client
      .from('profili')
      .update({ [campo]: acceso } as Partial<Record<CampoPreferenza, boolean>>)
      .eq('id', idUtente)
      .select(campo);
    if (error) return { ok: false, messaggio: messaggioErrore(error) };
    const riga = data?.[0] as Partial<Record<CampoPreferenza, unknown>> | undefined;
    const valore = riga?.[campo];
    if (typeof valore !== 'boolean') return { ok: false, messaggio: profiloNonTrovato };
    return { ok: true, acceso: valore };
  } catch (errore) {
    return { ok: false, messaggio: messaggioErrore(errore ?? new Error('errore')) };
  }
}

/** Quanto si aspetta il server per chiudere tutte le sessioni, prima di uscire solo da qui. */
export const attesaUscitaGlobale = 5000;

function scadenza(ms: number): { promessa: Promise<null>; ferma: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promessa = new Promise<null>((risolvi) => {
    timer = setTimeout(() => risolvi(null), ms);
  });
  return { promessa, ferma: () => clearTimeout(timer) };
}

/**
 * Esce. Prima chiede al server di chiudere tutte le sessioni dell'account, aspettando al massimo
 * qualche secondo; se il server non risponde (senza rete o rete lenta) la sessione si toglie
 * comunque da questo dispositivo: uscire deve sempre funzionare. In quel caso il token di rinnovo
 * resta valido sul server fino alla sua scadenza.
 * Con supabase-js un errore di rete non è un'eccezione ma un `{ error }`, anche dopo aver tolto
 * la sessione: per questo l'esito si decide guardando se sul dispositivo resta una sessione.
 */
export async function esciDalDispositivo(
  client: ClientSupabase,
  attesa: number = attesaUscitaGlobale,
): Promise<Esito> {
  // Prima di chiudere la sessione il telefono smette di ricevere le notifiche dell'account.
  await togliTelefono(client);
  segnaUscitaVoluta();
  const limite = scadenza(attesa);
  try {
    const globale = await Promise.race([client.auth.signOut(), limite.promessa]);
    if (globale && !globale.error) return { ok: true };
  } catch {
    // si prova solo sul dispositivo
  } finally {
    limite.ferma();
  }
  try {
    await client.auth.signOut({ scope: 'local' });
  } catch {
    // si controlla sotto se la sessione è andata via lo stesso
  }
  try {
    const { data } = await client.auth.getSession();
    if (!data.session) return { ok: true };
  } catch {
    // sessione illeggibile: meglio dirlo che fingere di essere usciti
  }
  dimenticaUscitaVoluta();
  // Ancora dentro: il telefono torna a ricevere le notifiche di questo account.
  void registraTelefono(client);
  return { ok: false, messaggio: 'Non riesco a uscire. Riprova tra poco.' };
}
