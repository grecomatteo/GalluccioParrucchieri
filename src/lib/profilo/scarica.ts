// "Scarica i miei dati" (GDPR, art. 15 e 20): il database prepara il file con
// `esporta_miei_dati()`, qui gli si dà un nome e lo si consegna al cliente nel modo della
// piattaforma (`consegna.ts` sul telefono, `consegna.web.ts` sul sito).
// Il contenuto non va mai nei log né nei messaggi di errore: contiene tutti i dati personali.
import type { Esito } from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import { testiConsensi } from '@/lib/consensi/testi';
import type { ClientSupabase } from '@/lib/supabase';

import { consegnaFile } from './consegna';

export type Consegna = (nome: string, testo: string) => Promise<void>;

/** "galluccio-miei-dati-2026-12-10.json": la data (del dispositivo) distingue due scarichi. */
export function nomeFileDati(oggi: Date = new Date()): string {
  const due = (n: number) => String(n).padStart(2, '0');
  const data = `${oggi.getFullYear()}-${due(oggi.getMonth() + 1)}-${due(oggi.getDate())}`;
  return `galluccio-miei-dati-${data}.json`;
}

const doveInformativa =
  'Perché usiamo questi dati, chi li riceve, per quanto tempo li teniamo e i tuoi diritti: nell’app, Profilo, Informativa privacy. È anche sul sito, in fondo alla pagina iniziale.';

export async function scaricaMieiDati(
  client: ClientSupabase,
  consegna: Consegna = consegnaFile,
  oggi: Date = new Date(),
): Promise<Esito> {
  let testo: string;
  try {
    const { data, error } = await client.rpc('esporta_miei_dati');
    if (error) return { ok: false, messaggio: messaggioErrore(error) };
    if (data === null || typeof data !== 'object') {
      return { ok: false, messaggio: messaggioErrore(new Error('risposta vuota')) };
    }
    // Il database sa solo il numero del testo accettato: le parole stanno nell'app. Scopi, destinatari
    // e tempi (art. 15.1) sono quelli dell'informativa: il file dice dove leggerla.
    testo = JSON.stringify(
      { ...data, testi_dei_consensi: testiConsensi, informativa: doveInformativa },
      null,
      2,
    );
  } catch (errore) {
    return { ok: false, messaggio: messaggioErrore(errore ?? new Error('errore')) };
  }
  try {
    await consegna(nomeFileDati(oggi), testo);
    return { ok: true };
  } catch {
    // L'errore della piattaforma può citare il percorso del file: al cliente basta sapere che
    // il file non è partito.
    return { ok: false, messaggio: 'Non riusciamo a preparare il file. Riprova tra poco.' };
  }
}
