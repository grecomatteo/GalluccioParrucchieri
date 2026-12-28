// Quello che serve al server per revocare l'accesso Apple quando il cliente elimina l'account
// (T6-05, migrazione 0102). Si consegna appena entrati: su iPhone il codice della finestra di Apple,
// che dura cinque minuti; altrove la chiave di rinnovo, che Auth restituisce solo in quel momento.
// Non fa mai aspettare né fallire l'accesso: se la consegna non riesce, all'eliminazione l'app
// spiega come togliere il salone dalle impostazioni di Apple.
import type { Session } from '@supabase/supabase-js';

import type { ClientSupabase } from '../supabase';

const SEGNO = 'galluccio.accesso-apple';
/** Una rete che cade proprio mentre si entra di solito torna subito. */
const attesaRiprovaMs = 3000;

/** La frase per chi deve togliere l'accesso da sé (TN3194; passi dal supporto Apple, 102571). */
// \u200b: con il testo ingrandito l'indirizzo va a capo dopo i punti invece di uscire dallo schermo.
export const testoApple =
  'Per togliere il salone anche dal tuo account Apple: Impostazioni dell’iPhone, il tuo nome, Accedi con Apple, scegli Galluccio e tocca Elimina. Senza iPhone: account.\u200bapple.\u200bcom, Accesso e sicurezza.';

async function consegna(
  sb: ClientSupabase,
  origine: 'iphone' | 'browser',
  valore: string,
): Promise<void> {
  const invia = async () => {
    try {
      const { error } = await sb.rpc('consegna_accesso_apple', { origine, valore });
      return !error;
    } catch {
      return false;
    }
  };
  if (await invia()) return;
  await new Promise((fatto) => setTimeout(fatto, attesaRiprovaMs));
  await invia();
}

/** Dalla finestra di Apple dell'iPhone. */
export function consegnaCodiceApple(sb: ClientSupabase, codice: string | null | undefined): void {
  if (codice) void consegna(sb, 'iphone', codice);
}

/** Dal ritorno nell'app dopo la pagina di Apple (Android). */
export function consegnaChiaveApple(sb: ClientSupabase, sessione: Session | null): void {
  if (sessione?.provider_refresh_token)
    void consegna(sb, 'browser', sessione.provider_refresh_token);
}

/**
 * Sul sito la pagina va da Apple e torna ricaricata, e la chiave arriva con il primo evento di
 * accesso, uguale per Google e Apple: qui si segna da chi si sta andando. Il segno vale per la
 * scheda del browser, come la schermata a cui tornare.
 */
export function segnaPartenza(provider: 'google' | 'apple'): void {
  try {
    if (provider === 'apple') sessionStorage.setItem(SEGNO, '1');
    else sessionStorage.removeItem(SEGNO);
  } catch {
    // Archivio bloccato dal browser: valgono le istruzioni a mano.
  }
}

/** Da chiamare a ogni evento di accesso del sito: consegna la chiave una volta sola. */
export function consegnaAlRitorno(sb: ClientSupabase, sessione: Session | null): void {
  if (!sessione?.provider_refresh_token) return;
  try {
    if (sessionStorage.getItem(SEGNO) === null) return;
    sessionStorage.removeItem(SEGNO);
  } catch {
    return;
  }
  // Fuori dall'evento: supabase-js tiene bloccata la sessione finché chi ascolta non ha finito, e
  // una richiesta fatta da qui dentro aspetterebbe sé stessa.
  setTimeout(() => consegnaChiaveApple(sb, sessione), 0);
}
