// "Segnala il problema": annota nel registro del server (migrazione 0101) che cosa non ha funzionato.
// Parte solo quando la persona tocca il pulsante, mai da sola (T6-03). Viaggiano quattro parole da
// elenchi chiusi: codice, schermata, versione e sistema. Mai il testo dell'errore, che può contenere
// dati, e mai la sessione: la richiesta è uguale per chi è entrato e per chi no.
import { problemaDiRete } from '@/lib/accesso/errori';
import { Constants, type Database } from '@/lib/database.types';
import { fetchConTempoMassimo } from '@/lib/tempo-massimo';
import { sistema, versioneDelCodice } from '@/lib/versione';

export type CodiceErrore = Database['public']['Enums']['codice_errore_app'];
type Schermata = Database['public']['Enums']['schermata_app'];

/** Lo stesso errore sulla stessa schermata non si rimanda prima di così. */
export const attesaTraUguali = 10 * 60 * 1000;
const secondiInvioSegnalazione = 10;

/** Una pagina d'errore, Cloudflare, o il nostro gateway (Envoy) con il servizio dietro spento. */
const guastoDavanti =
  /^\s*(<|error code:|no healthy upstream|upstream (connect error|request timeout))/i;

/** Che errore è, dal suo tipo e dal suo codice. Il messaggio serve solo a riconoscere la rete. */
export function codiceDi(errore: unknown): CodiceErrore {
  const e = (typeof errore === 'object' && errore !== null ? errore : {}) as {
    name?: unknown;
    message?: unknown;
    code?: unknown;
    status?: unknown;
  };
  const messaggio = typeof e.message === 'string' ? e.message : '';
  if (e.name === 'TempoScaduto' || messaggio.startsWith('TempoScaduto')) return 'tempo_scaduto';
  const codice = typeof e.code === 'string' ? e.code : '';
  if (codice === '42501') return 'permesso_negato';
  if (/^PGRST3/.test(codice) || e.status === 401) return 'sessione';
  if (e.status === 429) return 'troppe_richieste';
  // Le classi di Postgres (cinque caratteri) e i codici di PostgREST: il server ha risposto di no.
  if (codice === 'P0001') return 'rifiuto_inatteso';
  if (/^([0-9A-Z]{5}|PGRST\d+)$/.test(codice)) return 'server';
  if (typeof e.status === 'number' && e.status >= 500) return 'server';
  // Le letture del database non portano lo stato HTTP: un guasto davanti al server (gateway, Cloudflare)
  // si riconosce dalla risposta, che è una pagina o "error code: 5xx" invece di un JSON.
  if (/^\s*error code: (1015|429)\b|rate limit exceeded/i.test(messaggio))
    return 'troppe_richieste';
  if (guastoDavanti.test(messaggio)) return 'server';
  if (problemaDiRete(e as Parameters<typeof problemaDiRete>[0])) return 'rete';
  if (e.name === 'BackendNonConfigurato') return 'avvio';
  // Le nostre letture rilanciano un Error semplice quando la risposta non ha la forma attesa.
  if (e.name === 'Error' || e.name === 'SyntaxError') return 'risposta_illeggibile';
  if (errore instanceof Error) return 'codice';
  return 'sconosciuto';
}

const schermateNote: readonly string[] = Constants.public.Enums.schermata_app;

/** La rotta senza gruppi e senza valori ("/lavori/[id]"); "altra" se il server non la conosce ancora. */
export function schermataDa(segmenti: readonly string[]): Schermata {
  const rotta = `/${segmenti.filter((s) => !/^\(.*\)$/.test(s) && s !== 'index').join('/')}`;
  return schermateNote.includes(rotta) ? (rotta as Schermata) : 'altra';
}

let segmentiAdesso: readonly string[] | null = null;

/** La schermata in vista. La tiene aggiornata `SeguiSchermata`: chi segnala può non avere più un navigatore. */
export function ricordaSchermata(segmenti: readonly string[]): void {
  segmentiAdesso = segmenti;
}

const mandate = new Map<string, number>();

/** Solo per i test. */
export function dimenticaSegnalazioni(): void {
  mandate.clear();
  segmentiAdesso = null;
}

/** `rifiutata`: il server ha risposto di no, quindi la connessione c'è. */
export type Esito = 'arrivata' | 'rifiutata' | 'non-partita';

/** `arrivata` anche se la stessa è partita da poco. */
export async function segnala(
  codice: CodiceErrore,
  richiesta: typeof fetch = fetchConTempoMassimo(secondiInvioSegnalazione),
): Promise<Esito> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const chiave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !chiave) return 'non-partita';
  const schermata = segmentiAdesso ? schermataDa(segmentiAdesso) : 'altra';
  const quale = `${codice} ${schermata}`;
  const adesso = Date.now();
  const prima = mandate.get(quale);
  if (prima !== undefined && adesso >= prima && adesso - prima < attesaTraUguali) return 'arrivata';
  try {
    const risposta = await richiesta(`${url}/rest/v1/rpc/registra_errore`, {
      method: 'POST',
      headers: {
        apikey: chiave,
        Authorization: `Bearer ${chiave}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        codice,
        schermata,
        versione: versioneDelCodice(),
        sistema: sistema(),
      }),
    });
    // Anche "falso" (registro pieno) è una risposta: insistere non serve.
    if (!risposta.ok) return 'rifiutata';
    mandate.set(quale, adesso);
    return 'arrivata';
  } catch {
    return 'non-partita';
  }
}
