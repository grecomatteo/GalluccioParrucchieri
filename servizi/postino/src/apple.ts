// Apple, per una cosa sola: revocare l'accesso di chi elimina l'account (T6-05, migrazione 0102).
// Qui stanno il segreto che il postino firma da sé, le due chiamate di Apple e la cifratura delle
// chiavi di rinnovo. Il segreto è un JWT breve, nuovo a ogni chiamata: non c'è niente che scade da
// rinnovare a mano (quello di Auth, che dura sei mesi, è un'altra cosa).
//
// https://developer.apple.com/documentation/signinwithapplerestapi

import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  randomBytes,
  sign,
  type KeyObject,
} from 'node:crypto';
import { ErroreConfigurazione, segreto, type Ambiente } from './configurazione.ts';
import { pulisciErrore } from './log.ts';

/** Da dove è nata la chiave: decide il client_id, che per Apple deve essere lo stesso. */
export type Origine = 'iphone' | 'browser';

export type ConfigurazioneApple = {
  /** Base di Apple; nei test punta al servizio finto. */
  url: string;
  team: string;
  /** Id della chiave .p8. */
  idChiave: string;
  chiave: KeyObject;
  /** iphone: bundle dell'app. browser: Services ID. */
  client: Record<Origine, string>;
  /** 32 byte, solo del postino: cifra le chiavi di rinnovo prima di darle al database. */
  chiaveCifratura: Buffer;
};

const EMITTENTE = 'https://appleid.apple.com';
const DURATA_SEGRETO_S = 5 * 60;
const TEMPO_MASSIMO_MS = 10_000;

/**
 * Come è andata una chiamata. `rifiutato`: Apple dice che quel codice o quella chiave non vale
 * (`invalid_grant`): scaduto, già usato, o nato con un altro `client_id` (TN3107), quindi può essere
 * anche un id sbagliato sul server. `strano`: Apple dice sì, ma non si capisce di chi è.
 * `temporaneo`: tutto il resto, anche un segreto sbagliato (`configurazione`), che si corregge sul
 * server e poi si riprova.
 */
export type EsitoApple<T = unknown> =
  | ({ tipo: 'ok' } & T)
  | { tipo: 'rifiutato'; errore: string }
  | { tipo: 'strano'; errore: string }
  | { tipo: 'temporaneo'; errore: string; configurazione: boolean };

/** `soggetto` è il codice con cui Apple identifica la persona (`sub`). */
export type Apple = {
  scambiaCodice(codice: string): Promise<EsitoApple<{ chiave: string; soggetto: string }>>;
  /** Restituisce la stessa chiave, se è valida. */
  controllaChiave(chiave: string): Promise<EsitoApple<{ chiave: string; soggetto: string }>>;
  revoca(origine: Origine, chiave: string): Promise<EsitoApple>;
};

/**
 * Le impostazioni di Apple, o null se spente (POSTINO_APPLE_TEAM_ID vuoto). Un valore sbagliato
 * lancia ErroreConfigurazione: chi la chiama spegne solo Apple, le notifiche devono partire lo
 * stesso.
 */
export function leggiApple(
  env: Ambiente,
  leggi: (percorso: string) => string,
): ConfigurazioneApple | null {
  const team = env.POSTINO_APPLE_TEAM_ID?.trim();
  if (!team) return null;
  const testo = (nome: string, forma: RegExp) => {
    const valore = env[nome]?.trim() ?? '';
    if (!forma.test(valore)) throw new ErroreConfigurazione(`${nome} mancante o non valido`);
    return valore;
  };
  if (!/^[A-Z0-9]{10}$/.test(team))
    throw new ErroreConfigurazione('POSTINO_APPLE_TEAM_ID non valido');

  const url = (env.POSTINO_APPLE_URL || EMITTENTE).replace(/\/+$/, '');
  // Con le chiavi dei clienti non si parla in chiaro, salvo con un Apple finto sulla stessa macchina.
  if (!/^(https:\/\/[^/@]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)$/.test(url))
    throw new ErroreConfigurazione('POSTINO_APPLE_URL deve usare https');

  const p8 = segreto(env, 'APPLE_CHIAVE_P8', leggi);
  let chiave: KeyObject;
  try {
    // Nel file dei segreti sta su una riga sola, in base64.
    chiave = createPrivateKey(
      p8.includes('BEGIN') ? p8 : Buffer.from(p8, 'base64').toString('utf8'),
    );
  } catch {
    throw new ErroreConfigurazione('APPLE_CHIAVE_P8 non è una chiave leggibile');
  }
  if (chiave.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
    throw new ErroreConfigurazione('APPLE_CHIAVE_P8 non è una chiave di Apple (P-256)');

  const cifratura = segreto(env, 'APPLE_CHIAVE_CIFRATURA', leggi);
  if (!/^[0-9a-f]{64}$/i.test(cifratura))
    throw new ErroreConfigurazione('APPLE_CHIAVE_CIFRATURA deve essere di 64 cifre esadecimali');

  const id = /^[A-Za-z0-9][A-Za-z0-9.-]{2,154}$/;
  return {
    url,
    team,
    idChiave: testo('POSTINO_APPLE_KEY_ID', /^[A-Z0-9]{10}$/),
    chiave,
    client: {
      iphone: testo('POSTINO_APPLE_BUNDLE_ID', id),
      browser: testo('POSTINO_APPLE_SERVICES_ID', id),
    },
    chiaveCifratura: Buffer.from(cifratura, 'hex'),
  };
}

const base64url = (valore: unknown) => Buffer.from(JSON.stringify(valore)).toString('base64url');

/** Il segreto per una chiamata: JWT ES256, vale cinque minuti. */
export function firmaSegreto(config: ConfigurazioneApple, clientId: string, adesso: Date): string {
  const iat = Math.floor(adesso.getTime() / 1000);
  const corpo = [
    base64url({ alg: 'ES256', kid: config.idChiave }),
    base64url({
      iss: config.team,
      iat,
      exp: iat + DURATA_SEGRETO_S,
      aud: EMITTENTE,
      sub: clientId,
    }),
  ].join('.');
  // Apple vuole la firma come due numeri affiancati (JWS), non in DER.
  const firma = sign('sha256', Buffer.from(corpo), {
    key: config.chiave,
    dsaEncoding: 'ieee-p1363',
  });
  return `${corpo}.${firma.toString('base64url')}`;
}

/**
 * Di chi è la risposta. Il token arriva da Apple su una connessione TLS aperta da noi, quindi la
 * firma non serve (OpenID Connect Core 3.1.3.7, punto 6); si controlla che sia per noi.
 */
function soggetto(idToken: unknown, clientId: string): string | null {
  if (typeof idToken !== 'string') return null;
  try {
    const dati = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return dati.iss === EMITTENTE &&
      dati.aud === clientId &&
      typeof dati.sub === 'string' &&
      dati.sub
      ? dati.sub
      : null;
  } catch {
    return null;
  }
}

export function creaApple(
  config: ConfigurazioneApple,
  adesso: () => Date = () => new Date(),
  tempoMassimoMs = TEMPO_MASSIMO_MS,
): Apple {
  async function chiedi(
    percorso: '/auth/token' | '/auth/revoke',
    origine: Origine,
    campi: Record<string, string>,
  ): Promise<EsitoApple<{ risposta: Record<string, unknown> }>> {
    const clientId = config.client[origine];
    let stato: number;
    let testo: string;
    try {
      const r = await fetch(`${config.url}${percorso}`, {
        method: 'POST',
        headers: { accept: 'application/json' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: firmaSegreto(config, clientId, adesso()),
          ...campi,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(tempoMassimoMs),
      });
      stato = r.status;
      testo = await r.text();
    } catch (e) {
      return { tipo: 'temporaneo', errore: pulisciErrore(e), configurazione: false };
    }
    let risposta: Record<string, unknown> = {};
    try {
      const letta: unknown = JSON.parse(testo);
      if (typeof letta === 'object' && letta !== null) risposta = letta as Record<string, unknown>;
    } catch {
      // La revoca riuscita risponde senza corpo.
    }
    if (stato === 200) return { tipo: 'ok', risposta };
    // Del corpo si tiene solo il codice dell'errore, mai il testo: potrebbe ripetere la chiave.
    const codice =
      typeof risposta.error === 'string' && /^[a-z_]{1,40}$/.test(risposta.error)
        ? risposta.error
        : `http_${stato}`;
    if (stato === 400 && codice === 'invalid_grant') return { tipo: 'rifiutato', errore: codice };
    return {
      tipo: 'temporaneo',
      errore: codice,
      configurazione: codice === 'invalid_client' || codice === 'unauthorized_client',
    };
  }

  /** Una risposta 200 che non dice di chi è, o che non è per noi: non ci si può fidare. */
  const strana = (risposta: Record<string, unknown>, di: string | null) =>
    ({
      tipo: 'strano',
      errore:
        typeof risposta.id_token !== 'string'
          ? 'senza_id_token'
          : di
            ? 'senza_refresh_token'
            : 'id_token_non_valido',
    }) as const;

  return {
    async scambiaCodice(codice) {
      const r = await chiedi('/auth/token', 'iphone', {
        grant_type: 'authorization_code',
        code: codice,
      });
      if (r.tipo !== 'ok') return r;
      const di = soggetto(r.risposta.id_token, config.client.iphone);
      const chiave = r.risposta.refresh_token;
      return di && typeof chiave === 'string' && chiave
        ? { tipo: 'ok', chiave, soggetto: di }
        : strana(r.risposta, di);
    },
    async controllaChiave(chiave) {
      const r = await chiedi('/auth/token', 'browser', {
        grant_type: 'refresh_token',
        refresh_token: chiave,
      });
      if (r.tipo !== 'ok') return r;
      const di = soggetto(r.risposta.id_token, config.client.browser);
      return di ? { tipo: 'ok', chiave, soggetto: di } : strana(r.risposta, di);
    },
    async revoca(origine, chiave) {
      const r = await chiedi('/auth/revoke', origine, {
        token: chiave,
        token_type_hint: 'refresh_token',
      });
      return r.tipo === 'ok' ? { tipo: 'ok' } : r;
    },
  };
}

// AES-256-GCM: "v1.<iv>.<sigillo>.<testo>", ogni parte in base64url. L'origine è legata al sigillo:
// una chiave spostata sull'altra strada non si apre.

export function cifra(chiave: Buffer, origine: Origine, testo: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chiave, iv).setAAD(Buffer.from(origine));
  const cifrato = Buffer.concat([c.update(testo, 'utf8'), c.final()]);
  return ['v1', ...[iv, c.getAuthTag(), cifrato].map((b) => b.toString('base64url'))].join('.');
}

/** Lancia un errore se la chiave di cifratura è un'altra o il valore è stato toccato. */
export function decifra(chiave: Buffer, origine: Origine, valore: string): string {
  const [versione, iv, sigillo, cifrato] = valore.split('.');
  if (versione !== 'v1' || !iv || !sigillo || !cifrato) throw new Error('formato sconosciuto');
  const d = createDecipheriv('aes-256-gcm', chiave, Buffer.from(iv, 'base64url'), {
    authTagLength: 16,
  })
    .setAAD(Buffer.from(origine))
    .setAuthTag(Buffer.from(sigillo, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(cifrato, 'base64url')), d.final()]).toString('utf8');
}
