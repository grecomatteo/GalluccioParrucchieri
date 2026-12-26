// La sessione quando il suo token è scaduto e la rete non c'è. Il token di accesso dura un'ora: chi
// riapre dopo ne ha bisogno di uno nuovo, e supabase-js riprova a chiederlo per circa 30 secondi prima
// di arrendersi. Intanto `getSession`, e con lei ogni lettura, resta appesa; poi risponde "nessuna
// sessione", e l'app mandava all'accesso un cliente che non era mai uscito (prova della 0.4.0, P8).
//
// Qui `getSession` smette di aspettare al primo tentativo fallito, o dopo qualche secondo, e lo dice con
// `TempoScaduto`: ogni schermata lo tratta come la rete che manca, con "Riprova". Il rinnovo va avanti
// da solo sotto. Chi era dentro lo dice la sessione salvata, che resta finché il server non la rifiuta.
import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';

import { archivioSessione } from './archivio-sessione';
import { entro, TempoScaduto } from './tempo-massimo';

/** Quanto si aspetta un token nuovo con la rete lenta. */
export const secondiRinnovo = 8;
/** E dopo che un'attesa è già andata a vuoto: i nuovi tentativi non ne aggiungono altre due. */
export const secondiRinnovoLento = 1;

/** Il posto della sessione sul dispositivo: quello che supabase-js usa da solo. */
export function chiaveSessione(url: string): string {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
}

type EsitoSessione = { data: { session: Session | null }; error: unknown };

export function seguiRinnovo(richiesta: typeof fetch) {
  const inAttesa = new Set<() => void>();
  const avvisa = () => inAttesa.forEach((smetti) => smetti());
  let lento = false;

  const conAvviso: typeof fetch = async (indirizzo, opzioni) => {
    const url =
      typeof indirizzo === 'string'
        ? indirizzo
        : indirizzo instanceof URL
          ? indirizzo.href
          : indirizzo.url;
    // Solo il rinnovo: all'accesso con la password lo stesso indirizzo dà la risposta al modulo.
    if (!url.includes('/auth/v1/token?grant_type=refresh_token')) {
      return richiesta(indirizzo, opzioni);
    }
    try {
      const risposta = await richiesta(indirizzo, opzioni);
      if (risposta.status >= 500) avvisa();
      return risposta;
    } catch (errore) {
      avvisa();
      throw errore;
    } finally {
      lento = false;
    }
  };

  /** `getSession` che non resta appesa: rifiuta con `TempoScaduto` se il token nuovo non arriva. */
  function senzaAttesaInfinita<E extends EsitoSessione>(leggi: () => Promise<E>) {
    return async (): Promise<E> => {
      let smetti = () => {};
      const guasto = new Promise<never>((_, rifiuta) => {
        smetti = () => rifiuta(new TempoScaduto());
      });
      inAttesa.add(smetti);
      try {
        const secondi = lento ? secondiRinnovoLento : secondiRinnovo;
        const lettura = entro(secondi, leggi).catch((errore: unknown) => {
          lento = errore instanceof TempoScaduto;
          throw errore;
        });
        const esito = await Promise.race([lettura, guasto]);
        lento = false;
        // "Nessuna sessione" perché il server non ha risposto non vuol dire che è finita. Senza
        // questo, le letture partivano come da visitatore.
        if (isAuthRetryableFetchError(esito.error)) throw new TempoScaduto();
        return esito;
      } finally {
        inAttesa.delete(smetti);
      }
    };
  }

  return { fetch: conAvviso, senzaAttesaInfinita };
}

/**
 * La sessione salvata su questo dispositivo, anche con il token scaduto: dice chi era dentro. Per
 * leggere i dati serve comunque il server, che ha l'ultima parola.
 */
export async function leggiSessioneSalvata(url: string): Promise<Session | null> {
  try {
    const archivio = archivioSessione() ?? globalThis.localStorage;
    const testo = await entro(secondiRinnovo, async () => archivio.getItem(chiaveSessione(url)));
    const salvata = testo ? (JSON.parse(testo) as Partial<Session> | null) : null;
    return salvata?.refresh_token && salvata.access_token && salvata.user?.id
      ? (salvata as Session)
      : null;
  } catch {
    return null;
  }
}
