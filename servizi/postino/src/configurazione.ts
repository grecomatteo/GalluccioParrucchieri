// Impostazioni del postino, lette dall'ambiente all'avvio.
// I segreti si passano come file (VARIABILE_FILE, il percorso di un segreto montato dal compose)
// o, solo in locale, come variabile; mai nel codice né nell'immagine.

import { readFileSync } from 'node:fs';

export type Configurazione = {
  database: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
  };
  expo: {
    /** Base dell'API push di Expo; nei test punta al servizio finto. */
    url: string;
    /** Token d'accesso di Expo: obbligatorio con "Enhanced Security for Push Notifications". */
    tokenAccesso: string;
  };
  /** Ogni quanti millisecondi guarda la coda anche senza NOTIFY. */
  intervalloMs: number;
  /** Ogni quanti millisecondi controlla le ricevute del servizio push. */
  intervalloRicevuteMs: number;
  /** File toccato a ogni giro riuscito: lo legge il controllo di salute del compose. */
  fileSalute: string | null;
};

type Ambiente = Record<string, string | undefined>;

export class ErroreConfigurazione extends Error {
  override name = 'ErroreConfigurazione';
}

/** Legge un segreto da NOME_FILE (preferito) o da NOME. */
function segreto(env: Ambiente, nome: string, leggi: (percorso: string) => string): string {
  const percorso = env[`${nome}_FILE`];
  let valore: string | undefined;
  if (percorso) {
    try {
      valore = leggi(percorso);
    } catch {
      throw new ErroreConfigurazione(`${nome}_FILE: file non leggibile`);
    }
  } else {
    valore = env[nome];
  }
  valore = valore?.trim();
  if (!valore) throw new ErroreConfigurazione(`Manca ${nome} (o ${nome}_FILE)`);
  return valore;
}

function intero(env: Ambiente, nome: string, predefinito: number, min: number, max: number) {
  const testo = env[nome];
  if (testo === undefined || testo === '') return predefinito;
  const n = Number(testo);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ErroreConfigurazione(`${nome} deve essere un intero tra ${min} e ${max}`);
  }
  return n;
}

export function leggiConfigurazione(
  env: Ambiente = process.env,
  leggi: (percorso: string) => string = (p) => readFileSync(p, 'utf8'),
): Configurazione {
  const url = (env.POSTINO_EXPO_URL ?? 'https://exp.host/--/api/v2/push').replace(/\/+$/, '');
  let protocollo: string;
  try {
    protocollo = new URL(url).protocol;
  } catch {
    throw new ErroreConfigurazione('POSTINO_EXPO_URL non è un indirizzo valido');
  }
  // In chiaro solo verso un servizio finto in locale: il token d'accesso non deve mai viaggiare
  // senza TLS.
  const locale = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(`${url}/`);
  if (protocollo !== 'https:' && !locale) {
    throw new ErroreConfigurazione('POSTINO_EXPO_URL deve usare https');
  }

  return {
    database: {
      host: env.POSTINO_DB_HOST || 'db',
      port: intero(env, 'POSTINO_DB_PORT', 5432, 1, 65535),
      database: env.POSTINO_DB_NAME || 'postgres',
      user: env.POSTINO_DB_USER || 'postino',
      password: segreto(env, 'POSTINO_DB_PASSWORD', leggi),
    },
    expo: { url, tokenAccesso: segreto(env, 'EXPO_ACCESS_TOKEN', leggi) },
    intervalloMs: intero(env, 'POSTINO_INTERVALLO_SECONDI', 30, 1, 3600) * 1000,
    intervalloRicevuteMs: intero(env, 'POSTINO_RICEVUTE_MINUTI', 5, 1, 60) * 60_000,
    fileSalute:
      env.POSTINO_FILE_SALUTE === '' ? null : (env.POSTINO_FILE_SALUTE ?? '/tmp/postino-vivo'),
  };
}
