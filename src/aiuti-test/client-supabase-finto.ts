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
  /** Per le funzioni (`rpc`): `order` e `limit` aggiunti dopo, con i loro argomenti. */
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
      // Il segnale non si registra: i test confrontano i filtri.
      costruttore.abortSignal = () => costruttore;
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
      const esito = (): Esito => {
        const r = risposte[`rpc:${nome}`];
        if (!r) return { data: null, error: new Error(`funzione ${nome} non prevista`) };
        return typeof r === 'function' ? r({ metodi, valori: argomenti }) : r;
      };
      // Come in supabase-js: si può aspettare subito o aggiungere ordine e limite.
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
        abortSignal: (segnale: unknown) => {
          catena().push(['abortSignal', [segnale]]);
          return costruttore;
        },
        then: (ok: (v: Esito) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve().then(esito).then(ok, ko),
      };
      return costruttore;
    },
  };
  // Lo Storage: `storage:upload`, `storage:remove` e `storage:list` (argomenti: bucket, percorso o
  // percorsi o cartella, opzioni).
  const storage = {
    from(bucket: string) {
      const chiama = (
        metodo: 'upload' | 'remove' | 'list',
        argomenti: unknown[],
      ): Promise<Esito> => {
        chiamate.push({ tabella: `storage:${metodo}`, metodo, argomenti: [bucket, ...argomenti] });
        const r = risposte[`storage:${metodo}`];
        if (!r)
          return Promise.resolve({
            data: null,
            error: new Error(`storage ${metodo} non previsto`),
          });
        const esito =
          typeof r === 'function' ? r({ metodi: [metodo], valori: { bucket, argomenti } }) : r;
        return Promise.resolve(esito);
      };
      return {
        upload: (percorso: string, dati: unknown, opzioni?: unknown) =>
          chiama('upload', [percorso, dati, opzioni]),
        remove: (percorsi: string[]) => chiama('remove', [percorsi]),
        list: (cartella: string, opzioni?: unknown) => chiama('list', [cartella, opzioni]),
      };
    },
  };
  return { client: { ...conRpc, storage } as unknown as ClientSupabase, chiamate };
}
