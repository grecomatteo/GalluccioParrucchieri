// Un servizio push finto, in HTTP su 127.0.0.1: conta le richieste e risponde come gli si dice.
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { MessaggioPush } from '../src/expo.ts';

export type Richiesta = { percorso: string; intestazioni: IncomingHttpHeaders; corpo: unknown };
export type Risposta = { stato: number; corpo: unknown };
export type Gestore = (r: Richiesta) => Risposta | Promise<Risposta>;

let contatore = 0;
/** Risposta normale: un ticket ok per ogni messaggio. */
export const tuttoOk: Gestore = ({ percorso, corpo }) => {
  if (percorso.endsWith('/send')) {
    const messaggi = corpo as MessaggioPush[];
    return {
      stato: 200,
      corpo: { data: messaggi.map(() => ({ status: 'ok', id: `ticket-${++contatore}` })) },
    };
  }
  return { stato: 200, corpo: { data: {} } };
};

export async function avviaServizioFinto(gestore: Gestore = tuttoOk) {
  const richieste: Richiesta[] = [];
  let attuale = gestore;
  const server = createServer((req, res) => {
    let testo = '';
    req.on('data', (c) => (testo += c));
    req.on('end', async () => {
      const r: Richiesta = {
        percorso: req.url ?? '',
        intestazioni: req.headers,
        corpo: JSON.parse(testo || 'null'),
      };
      richieste.push(r);
      const risposta = await attuale(r);
      res.writeHead(risposta.stato, { 'content-type': 'application/json' });
      res.end(typeof risposta.corpo === 'string' ? risposta.corpo : JSON.stringify(risposta.corpo));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/--/api/v2/push`,
    richieste,
    /** Messaggi push ricevuti in tutte le richieste di invio. */
    messaggi: () =>
      richieste
        .filter((r) => r.percorso.endsWith('/send'))
        .flatMap((r) => r.corpo as MessaggioPush[]),
    rispondi(g: Gestore) {
      attuale = g;
    },
    chiudi: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}
