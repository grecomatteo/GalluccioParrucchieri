// Come è finita la sessione. Supabase manda lo stesso evento (`SIGNED_OUT`) quando il cliente esce
// e quando la sessione scade o viene chiusa altrove, ma le guardie delle schermate devono
// distinguere: chi è uscito, o ha eliminato l'account, va alla Home; chi è rimasto fuori senza
// volerlo va all'accesso, con il motivo, e poi torna dov'era (report di prova 0.3.0, P4).
import type { Href } from 'expo-router';

import { supabase, type ClientSupabase } from '../supabase';

let voluta = false;

/** Da chiamare prima di chiudere la sessione perché lo ha chiesto il cliente. */
export function segnaUscitaVoluta(): void {
  voluta = true;
}

/** L'uscita non è riuscita: una fine della sessione più tardi non è più voluta. */
export function dimenticaUscitaVoluta(): void {
  voluta = false;
}

/** true se la sessione appena finita l'ha chiusa il cliente. Vale per una volta sola. */
export function consumaUscitaVoluta(): boolean {
  const eraVoluta = voluta;
  voluta = false;
  return eraVoluta;
}

/** Il benvenuto con "La sessione è terminata": il motivo è una parola fissa, mai un testo. */
export const accessoPerSessioneFinita = {
  pathname: '/accesso',
  params: { motivo: 'sessione' },
} as const satisfies Href;

/** Troppi codici sbagliati di fila: il server ha chiuso tutte le sessioni della persona. */
const accessoPerTroppiCodici = {
  pathname: '/accesso',
  params: { motivo: 'codici' },
} as const satisfies Href;

let troppiCodici = false;

/** Da chiamare prima di chiudere la sessione che il server ha rifiutato per i codici sbagliati. */
export function segnaTroppiCodici(): void {
  troppiCodici = true;
}

/** L'accesso con il motivo giusto, per chi è rimasto fuori senza volerlo. Vale per una volta sola. */
export function accessoDopoLaFine(): Href {
  const perICodici = troppiCodici;
  troppiCodici = false;
  return perICodici ? accessoPerTroppiCodici : accessoPerSessioneFinita;
}

/**
 * "Accedi di nuovo", quando il server rifiuta la sessione che l'app crede ancora buona. La toglie
 * da questo dispositivo: senza, l'accesso vede un cliente già dentro e lo rimanda indietro. Il
 * resto lo fa la guardia della schermata (`RichiedeAccesso`), come per ogni sessione finita.
 */
export async function chiudiSessioneRifiutata(sb: ClientSupabase = supabase()): Promise<void> {
  // Con `local` supabase-js toglie la sessione prima di parlare con il server: senza rete va bene lo stesso.
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
}
