// Azioni del profilo: salvare i dati personali, cambiare il consenso a offerte e sorprese, uscire.
// Ricevono il client, così i test usano un client finto. Gli errori diventano frasi per il
// cliente con lo stesso traduttore dell'accesso; i dettagli tecnici non vanno a schermo.
import type { Esito } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import { dimenticaUscitaVoluta, segnaUscitaVoluta } from '@/lib/accesso/uscita';
import { versioneInUso, type Consenso } from '@/lib/consensi/testi';
import type { CampoPreferenza } from '@/lib/notifiche/preferenze';
import { registraTelefono, togliTelefono } from '@/lib/notifiche/telefono';
import type { ClientSupabase } from '@/lib/supabase';

import type { Profilo } from './index';
import type { DatiPersonali } from './validazione';

function esito(error: unknown): Esito {
  return error ? { ok: false, messaggio: messaggioErrore(error) } : { ok: true };
}

/** Quando l'aggiornamento non tocca nessuna riga: profilo assente o account eliminato altrove. */
export const profiloNonTrovato =
  'Non troviamo il tuo profilo. Esci, rientra e riprova; se succede ancora, scrivi al salone.';

/** Il primo consenso è stato tolto altrove (dal salone, da un'email) con la schermata aperta. */
export const primoConsensoSpento =
  '“Offerte e sorprese” risulta spento: senza, gli avvisi in base ai tuoi appuntamenti non si accendono.';

/** La data di nascita nel profilo dice meno di 18 anni (T5-15): lo sa il database, con la data del salone. */
export const soloMaggiorenni =
  'Questi avvisi sono per chi ha almeno 18 anni, e la tua data di nascita dice di meno.';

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

export type ConsensiSalvati = Pick<
  Profilo,
  'consensoPromozioni' | 'consensoPromozioniIl' | 'consensoAbitudini' | 'consensoAbitudiniIl'
>;
export type EsitoConsenso =
  { ok: true; consensi: ConsensiSalvati } | { ok: false; messaggio: string };

/**
 * Accende o spegne un consenso con `cambia_consenso`, che scrive nella storia anche la versione del
 * testo mostrato (T5-02). Restituisce tutti e due i valori salvati: spegnere il primo spegne anche il
 * secondo, e la schermata mostra quello vero anche se la rilettura del profilo dopo non riesce.
 */
export async function cambiaConsenso(
  client: ClientSupabase,
  quale: Consenso,
  acceso: boolean,
  /** Quella che la persona ha davanti; null se non ha visto nessun testo. */
  versione: number | null = versioneInUso[quale],
): Promise<EsitoConsenso> {
  try {
    const { data, error } = await client.rpc('cambia_consenso', {
      quale,
      valore: acceso,
      ...(versione === null ? {} : { testo: versione }),
    });
    // 42501: sessione valida, ma il profilo non c'è più.
    if (error?.code === '42501') return { ok: false, messaggio: profiloNonTrovato };
    if (error?.hint === 'serve_il_primo_consenso') {
      return { ok: false, messaggio: primoConsensoSpento };
    }
    if (error?.hint === 'serve_maggiore_eta') return { ok: false, messaggio: soloMaggiorenni };
    if (error) return { ok: false, messaggio: messaggioErrore(error) };
    const salvati = data as {
      promozioni: boolean;
      promozioni_il: string | null;
      abitudini: boolean;
      abitudini_il: string | null;
    };
    return {
      ok: true,
      consensi: {
        consensoPromozioni: salvati.promozioni,
        consensoPromozioniIl: salvati.promozioni_il,
        consensoAbitudini: salvati.abitudini,
        consensoAbitudiniIl: salvati.abitudini_il,
      },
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
  return { ok: false, messaggio: 'Non riusciamo a uscire. Riprova tra poco.' };
}
