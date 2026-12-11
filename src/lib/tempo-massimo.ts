// Tempo massimo per le richieste ad Auth e al database. fetch non ne ha uno: con un server che non
// risponde (rete del telefono appesa, VPS ferma) un accesso resterebbe in caricamento per minuti.
// Dopo il tempo massimo la richiesta si interrompe e il cliente legge "Connessione assente o lenta"
// (src/lib/accesso/errori.ts). Ogni risposta passa anche la sua intestazione `Date` all'orologio
// (src/lib/orologio.ts), che conta i giorni del salone con l'ora del server. Gli invii di foto (Storage) e il tempo reale non hanno il limite:
// un caricamento lento ma in corso non va interrotto. Il limite copre l'attesa della risposta (fino
// alle intestazioni), non la lettura del corpo: le risposte di Auth e del database sono piccole.

import { registraOraServer } from './orologio';

/** Secondi oltre i quali una richiesta ad Auth o al database si abbandona. */
export const secondiTempoMassimo = 20;

const percorsiConLimite = ['/auth/v1/', '/rest/v1/'];

export class TempoScaduto extends Error {
  constructor() {
    super('Tempo massimo della richiesta superato');
    this.name = 'TempoScaduto';
  }
}

export function fetchConTempoMassimo(
  secondi = secondiTempoMassimo,
  richiesta: typeof fetch = (...argomenti) => fetch(...argomenti),
): typeof fetch {
  return async (indirizzo, opzioni) => {
    const url =
      typeof indirizzo === 'string'
        ? indirizzo
        : indirizzo instanceof URL
          ? indirizzo.href
          : indirizzo.url;
    if (!percorsiConLimite.some((percorso) => url.includes(percorso))) {
      return richiesta(indirizzo, opzioni);
    }

    const interruttore = new AbortController();
    // Chi chiama può già interrompere la richiesta: si rispetta anche il suo segnale.
    const esterno =
      opzioni?.signal ??
      (typeof Request !== 'undefined' && indirizzo instanceof Request
        ? indirizzo.signal
        : undefined);
    const segui = () => interruttore.abort(esterno?.reason);
    if (esterno?.aborted) segui();
    else esterno?.addEventListener('abort', segui, { once: true });

    let scaduto = false;
    const timer = setTimeout(() => {
      scaduto = true;
      interruttore.abort();
    }, secondi * 1000);
    try {
      const risposta = await richiesta(indirizzo, { ...opzioni, signal: interruttore.signal });
      registraOraServer(risposta.headers?.get?.('date') ?? null);
      return risposta;
    } catch (errore) {
      throw scaduto ? new TempoScaduto() : errore;
    } finally {
      clearTimeout(timer);
      esterno?.removeEventListener('abort', segui);
    }
  };
}
