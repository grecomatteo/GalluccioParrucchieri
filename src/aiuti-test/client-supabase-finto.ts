// Fuori da src/__tests__/: Jest prenderebbe ogni file lì dentro per un test.
// Client Supabase finto per i test delle letture: ogni tabella risponde con un esito scelto dal
// test e registra i filtri chiamati, così si controlla anche come è fatta la richiesta.
// Le funzioni del database (`rpc`) rispondono con la chiave `rpc:nome`.
import type { ClientSupabase } from '@/lib/supabase';

export type Esito = { data: unknown; error: unknown };
export type Chiamata = {
  tabella: string;
  metodo: string;
  argomenti: unknown[];
  /** Per le funzioni (`rpc`): `order` e `range` aggiunti dopo, con i loro argomenti. */
  catena?: [string, unknown[]][];
};
/**
 * La richiesta in corso, per rispondere in modo diverso a una lettura e a un `update`. `filtri`:
 * le coppie colonna-valore degli `eq`, per imitare un filtro del server.
 */
export type Richiesta = {
  metodi: string[];
  valori?: Record<string, unknown>;
  filtri?: [string, unknown][];
  /** Righe chieste con `range(da, a)` (funzioni del database a pagine). */
  intervallo?: [number, number];
};
export type Risposta = Esito | ((richiesta: Richiesta) => Esito);

export function clientFinto(risposte: Record<string, Risposta>) {
  const chiamate: Chiamata[] = [];
  const client = {
    from(tabella: string) {
      const costruttore: Record<string, unknown> = {};
      const metodi: string[] = [];
      let valori: Record<string, unknown> | undefined;
      const filtri: [string, unknown][] = [];
      const registra =
        (metodo: string) =>
        (...argomenti: unknown[]) => {
          chiamate.push({ tabella, metodo, argomenti });
          metodi.push(metodo);
          if (metodo === 'eq') filtri.push([argomenti[0] as string, argomenti[1]]);
          if (metodo === 'update' || metodo === 'insert') {
            valori = argomenti[0] as Record<string, unknown>;
          }
          return costruttore;
        };
      for (const metodo of [
        'select',
        'eq',
        'in',
        'is',
        'not',
        'order',
        'limit',
        'update',
        'insert',
        'delete',
        'filter',
      ]) {
        costruttore[metodo] = registra(metodo);
      }
      const esito = () => {
        const r = risposte[tabella];
        if (!r) return { data: null, error: new Error(`tabella ${tabella} non prevista`) };
        return typeof r === 'function' ? r({ metodi, valori, filtri }) : r;
      };
      costruttore.maybeSingle = () => Promise.resolve(esito());
      costruttore.single = () => Promise.resolve(esito());
      costruttore.then = (ok: (v: Esito) => unknown, ko: (e: unknown) => unknown) =>
        Promise.resolve(esito()).then(ok, ko);
      return costruttore;
    },
  };
  const conRpc = {
    ...client,
    rpc(nome: string, argomenti?: Record<string, unknown>) {
      const chiamata: Chiamata = { tabella: `rpc:${nome}`, metodo: 'rpc', argomenti: [argomenti] };
      chiamate.push(chiamata);
      // `catena` compare solo se si usa: i test che confrontano le chiamate intere non cambiano.
      const catena = (): [string, unknown[]][] => (chiamata.catena ??= []);
      const metodi = ['rpc'];
      let intervallo: [number, number] | undefined;
      const esito = (): Esito => {
        const r = risposte[`rpc:${nome}`];
        if (!r) return { data: null, error: new Error(`funzione ${nome} non prevista`) };
        return typeof r === 'function'
          ? r({ metodi, valori: argomenti, ...(intervallo ? { intervallo } : {}) })
          : r;
      };
      // Come in supabase-js: si può aspettare subito o aggiungere ordine e intervallo.
      const costruttore: Record<string, unknown> = {
        order: (...a: unknown[]) => {
          catena().push(['order', a]);
          metodi.push('order');
          return costruttore;
        },
        limit: (n: number) => {
          catena().push(['limit', [n]]);
          metodi.push('limit');
          return costruttore;
        },
        range: (da: number, a: number) => {
          catena().push(['range', [da, a]]);
          metodi.push('range');
          intervallo = [da, a];
          return costruttore;
        },
        then: (ok: (v: Esito) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve().then(esito).then(ok, ko),
      };
      return costruttore;
    },
  };
  return { client: conRpc as unknown as ClientSupabase, chiamate };
}
