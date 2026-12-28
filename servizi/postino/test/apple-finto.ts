// Un Apple finto, in HTTP su 127.0.0.1: controlla il segreto come farebbe Apple, consuma i codici
// una volta sola e tiene l'elenco delle chiavi revocate.
import { createPublicKey, generateKeyPairSync, randomUUID, verify } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { leggiApple, type ConfigurazioneApple } from '../src/apple.ts';

export const CIFRATURA = 'ab'.repeat(32);
export const BUNDLE = 'it.salone.prova';
export const SERVIZI = 'it.salone.prova.sito';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
export const P8 = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

export function ambienteApple(url: string): Record<string, string> {
  return {
    POSTINO_APPLE_TEAM_ID: 'TEAM123456',
    POSTINO_APPLE_KEY_ID: 'KEY1234567',
    POSTINO_APPLE_BUNDLE_ID: BUNDLE,
    POSTINO_APPLE_SERVICES_ID: SERVIZI,
    POSTINO_APPLE_URL: url,
    APPLE_CHIAVE_P8: Buffer.from(P8).toString('base64'),
    APPLE_CHIAVE_CIFRATURA: CIFRATURA,
  };
}

export const configurazioneApple = (url: string): ConfigurazioneApple =>
  leggiApple(ambienteApple(url), () => '')!;

type Risposta = { stato: number; corpo?: unknown };
export type Chiamata = { percorso: string; campi: Record<string, string> };

/** Il segreto è valido? Stesse regole di Apple: algoritmo, chiave, scadenza, destinatario. */
export function segretoValido(segreto: string, clientId: string): boolean {
  const [testa, corpo, firma] = segreto.split('.');
  const leggi = (p?: string) => JSON.parse(Buffer.from(p ?? '', 'base64url').toString('utf8'));
  const h = leggi(testa);
  const c = leggi(corpo);
  const ora = Date.now() / 1000;
  return (
    h.alg === 'ES256' &&
    h.kid === 'KEY1234567' &&
    c.iss === 'TEAM123456' &&
    c.aud === 'https://appleid.apple.com' &&
    c.sub === clientId &&
    c.iat <= ora + 1 &&
    c.exp > ora &&
    c.exp - c.iat <= 15_777_000 &&
    verify(
      'sha256',
      Buffer.from(`${testa}.${corpo}`),
      { key: createPublicKey(privateKey), dsaEncoding: 'ieee-p1363' },
      Buffer.from(firma ?? '', 'base64url'),
    )
  );
}

export async function avviaAppleFinto() {
  const chiamate: Chiamata[] = [];
  const codici = new Map<string, string>();
  const chiavi = new Map<string, { soggetto: string; client: string }>();
  const revocate: string[] = [];
  /** Se c'è, risponde lei al posto di Apple. null: risposta normale. */
  let guasto: ((c: Chiamata) => Risposta | Promise<Risposta> | null) | null = null;

  const token = (soggetto: string, client: string) =>
    `x.${Buffer.from(
      JSON.stringify({ iss: 'https://appleid.apple.com', aud: client, sub: soggetto }),
    ).toString('base64url')}.y`;
  const errore = (error: string): Risposta => ({ stato: 400, corpo: { error } });

  function normale({ percorso, campi }: Chiamata): Risposta {
    const client = campi.client_id ?? '';
    if (![BUNDLE, SERVIZI].includes(client) || !segretoValido(campi.client_secret ?? '', client))
      return errore('invalid_client');
    if (percorso === '/auth/revoke') {
      const c = chiavi.get(campi.token ?? '');
      if (c && c.client !== client) return errore('invalid_grant');
      revocate.push(campi.token ?? '');
      return { stato: 200 };
    }
    if (campi.grant_type === 'authorization_code') {
      const soggetto = codici.get(campi.code ?? '');
      codici.delete(campi.code ?? '');
      if (!soggetto || client !== BUNDLE) return errore('invalid_grant');
      const chiave = `r.${randomUUID()}`;
      chiavi.set(chiave, { soggetto, client });
      return {
        stato: 200,
        corpo: { access_token: 'a', refresh_token: chiave, id_token: token(soggetto, client) },
      };
    }
    const c = chiavi.get(campi.refresh_token ?? '');
    if (!c || c.client !== client) return errore('invalid_grant');
    return { stato: 200, corpo: { access_token: 'a', id_token: token(c.soggetto, client) } };
  }

  const server = createServer((req, res) => {
    let testo = '';
    req.on('data', (d) => (testo += d));
    req.on('end', async () => {
      const c = { percorso: req.url ?? '', campi: Object.fromEntries(new URLSearchParams(testo)) };
      chiamate.push(c);
      const r = (await guasto?.(c)) ?? normale(c);
      res.writeHead(r.stato, { 'content-type': 'application/json' });
      res.end(r.corpo === undefined ? '' : JSON.stringify(r.corpo));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    chiamate,
    revocate,
    /** Un codice come quello della finestra di iPhone. */
    codice(soggetto: string) {
      const codice = `c.${randomUUID()}`;
      codici.set(codice, soggetto);
      return codice;
    },
    /** Una chiave come quella che Auth passa al browser. */
    chiaveBrowser(soggetto: string) {
      const chiave = `r.${randomUUID()}`;
      chiavi.set(chiave, { soggetto, client: SERVIZI });
      return chiave;
    },
    guasta(g: typeof guasto) {
      guasto = g;
    },
    chiudi: () =>
      new Promise<void>((ok) => {
        server.close(() => ok());
        server.closeAllConnections();
      }),
  };
}
