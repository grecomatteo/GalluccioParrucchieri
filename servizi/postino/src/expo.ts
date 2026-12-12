// Client dell'API push di Expo (T2-01), con fetch e senza SDK.
// Documentazione: https://docs.expo.dev/push-notifications/sending-notifications/
// Isolato qui: passare a FCM e APNs diretti cambia solo questo modulo (ADR 0005).

import { pulisciErrore } from './log.ts';

/** Al massimo 100 messaggi per richiesta di invio, 1000 id per richiesta di ricevute. */
export const MASSIMO_PER_INVIO = 100;
export const MASSIMO_PER_RICEVUTE = 1000;
const ATTESA_MASSIMA_MS = 15_000;

export type MessaggioPush = {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  sound: 'default';
  channelId: string;
  collapseId?: string;
  /** Android: sostituisce la notifica dello stesso appuntamento già sul telefono. */
  tag?: string;
  /** "high" per ciò che non può aspettare (Android in risparmio energetico ritarda "normal"). */
  priority?: 'default' | 'normal' | 'high';
  ttl?: number;
};

/** Esito per un telefono: ok con il ticket, oppure l'errore di Expo per quel telefono. */
export type Ticket =
  { stato: 'ok'; id: string } | { stato: 'errore'; codice: string | null; messaggio: string };

/**
 * Esito di una richiesta intera. "temporaneo": 429, 5xx, rete, risposta illeggibile (si riprova
 * più tardi). "definitivo": richiesta rifiutata (400 e simili), riprovare non serve.
 */
export type EsitoInvio =
  | { tipo: 'ok'; ticket: Ticket[] }
  | { tipo: 'temporaneo'; errore: string }
  | { tipo: 'definitivo'; errore: string };

export type Ricevuta = { stato: 'ok' } | { stato: 'errore'; codice: string | null };
export type EsitoRicevute =
  { tipo: 'ok'; ricevute: Map<string, Ricevuta> } | { tipo: 'errore'; errore: string };

export type ServizioPush = {
  invia(messaggi: MessaggioPush[]): Promise<EsitoInvio>;
  ricevute(ticket: string[]): Promise<EsitoRicevute>;
};

type Fetch = typeof fetch;

function oggetto(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Il codice d'errore di un ticket o di una ricevuta (details.error), se c'è. */
function codiceErrore(x: Record<string, unknown>): string | null {
  const dettagli = x.details;
  if (oggetto(dettagli) && typeof dettagli.error === 'string') return dettagli.error.slice(0, 60);
  return null;
}

/** Riassunto dell'errore di una richiesta intera, senza token né email. */
function erroreRichiesta(stato: number, corpo: unknown): string {
  const errori = oggetto(corpo) && Array.isArray(corpo.errors) ? corpo.errors : [];
  const primo = errori.find(oggetto);
  const codice = primo && typeof primo.code === 'string' ? ` ${primo.code}` : '';
  const messaggio = primo && typeof primo.message === 'string' ? `: ${primo.message}` : '';
  return pulisciErrore(`HTTP ${stato}${codice}${messaggio}`);
}

export function creaServizioExpo(
  url: string,
  tokenAccesso: string,
  fetchFn: Fetch = fetch,
  attesaMassimaMs = ATTESA_MASSIMA_MS,
): ServizioPush {
  async function chiama(percorso: string, corpo: unknown) {
    const risposta = await fetchFn(`${url}/${percorso}`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${tokenAccesso}`,
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(attesaMassimaMs),
    });
    let json: unknown = null;
    try {
      json = await risposta.json();
    } catch {
      // Corpo vuoto o non JSON: lo decide lo stato HTTP qui sotto.
    }
    return { stato: risposta.status, json };
  }

  return {
    async invia(messaggi) {
      if (messaggi.length === 0) return { tipo: 'ok', ticket: [] };
      if (messaggi.length > MASSIMO_PER_INVIO) {
        throw new RangeError(`Al massimo ${MASSIMO_PER_INVIO} messaggi per richiesta`);
      }
      let r;
      try {
        r = await chiama('send', messaggi);
      } catch (e) {
        return { tipo: 'temporaneo', errore: `rete: ${pulisciErrore(e)}` };
      }
      if (r.stato === 429 || r.stato >= 500) {
        return { tipo: 'temporaneo', errore: erroreRichiesta(r.stato, r.json) };
      }
      // 401/403: token d'accesso sbagliato o revocato. Si sistema dalla configurazione, quindi
      // conviene riprovare (1, 5, 15 minuti) invece di perdere subito i messaggi.
      if (r.stato === 401 || r.stato === 403) {
        return { tipo: 'temporaneo', errore: erroreRichiesta(r.stato, r.json) };
      }
      if (r.stato !== 200) {
        return { tipo: 'definitivo', errore: erroreRichiesta(r.stato, r.json) };
      }
      const dati = oggetto(r.json) ? r.json.data : undefined;
      if (!Array.isArray(dati) || dati.length !== messaggi.length) {
        return { tipo: 'temporaneo', errore: 'risposta inattesa dal servizio push' };
      }
      const ticket = dati.map((t): Ticket => {
        if (oggetto(t) && t.status === 'ok' && typeof t.id === 'string') {
          return { stato: 'ok', id: t.id };
        }
        const x = oggetto(t) ? t : {};
        return {
          stato: 'errore',
          codice: codiceErrore(x),
          messaggio: pulisciErrore(typeof x.message === 'string' ? x.message : 'ticket non valido'),
        };
      });
      return { tipo: 'ok', ticket };
    },

    async ricevute(ticket) {
      if (ticket.length === 0) return { tipo: 'ok', ricevute: new Map() };
      if (ticket.length > MASSIMO_PER_RICEVUTE) {
        throw new RangeError(`Al massimo ${MASSIMO_PER_RICEVUTE} ricevute per richiesta`);
      }
      let r;
      try {
        r = await chiama('getReceipts', { ids: ticket });
      } catch (e) {
        return { tipo: 'errore', errore: `rete: ${pulisciErrore(e)}` };
      }
      if (r.stato !== 200 || !oggetto(r.json) || !oggetto(r.json.data)) {
        return { tipo: 'errore', errore: erroreRichiesta(r.stato, r.json) };
      }
      const ricevute = new Map<string, Ricevuta>();
      for (const [id, valore] of Object.entries(r.json.data)) {
        if (!oggetto(valore)) continue;
        ricevute.set(
          id,
          valore.status === 'ok'
            ? { stato: 'ok' }
            : { stato: 'errore', codice: codiceErrore(valore) },
        );
      }
      return { tipo: 'ok', ricevute };
    },
  };
}
