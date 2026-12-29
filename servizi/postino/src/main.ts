// Avvio del postino: collegamenti a Postgres, ascolto di NOTIFY, ciclo, controllo di salute e
// chiusura pulita su SIGTERM. Si collega direttamente a Postgres (non da un pooler a
// transazioni, che non regge LISTEN) con il ruolo postino.

import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';
import { creaApple, leggiApple, type ConfigurazioneApple } from './apple.ts';
import { creaCiclo, senzaGiriMassimoMs } from './ciclo.ts';
import { accodaAvvisi, accodaPromemoriaConferma, creaCoda } from './coda.ts';
import { leggiConfigurazione, type Configurazione } from './configurazione.ts';
import { creaSpedizioneAvvisi, creaSpedizioneEmail, senzaCollegamento } from './email.ts';
import { creaServizioExpo } from './expo.ts';
import { creaAvvisiInattivita, creaCodaAvvisi, TEMPO_AVVISI_MS } from './inattivi.ts';
import { creaLog, pulisciErrore, type Log } from './log.ts';
import { creaPostino } from './postino.ts';
import { creaCodaApple, creaRevocheApple } from './revoche-apple.ts';

const CANALE = 'coda_notifiche';
const ATTESA_CHIUSURA_MS = 25_000;
/** Il collegamento TCP morto si scopre in secondi, non nelle 2 ore del sistema operativo. */
const KEEPALIVE_MS = 10_000;
/**
 * Ogni quanto si guarda se la giornata è finita e va confermata (migrazione 0065) e se ci sono
 * avvisi da mandare ai clienti (migrazione 0086).
 */
const INTERVALLO_ACCODA_MS = 5 * 60_000;
/** Nessuna query aspetta più di così dal lato del postino (il database ne ha già uno suo, 30 s). */
const QUERY_MASSIMA_MS = 45_000;

/**
 * Tiene un collegamento dedicato a LISTEN e lo riapre se cade (attesa crescente fino a 30 s).
 * Se manca, il postino lavora lo stesso con il timer.
 */
function ascolta(config: Configurazione, sveglia: () => void, log: Log) {
  let client: pg.Client | null = null;
  let attesa = 1000;
  let chiuso = false;
  let timer: NodeJS.Timeout | null = null;

  async function collega() {
    if (chiuso) return;
    const c = new pg.Client({
      ...config.database,
      application_name: 'postino-ascolto',
      keepAlive: true,
      keepAliveInitialDelayMillis: KEEPALIVE_MS,
    });
    client = c;
    c.on('notification', () => sveglia());
    c.on('error', (e) => {
      log('avviso', 'ascolto_interrotto', { errore: pulisciErrore(e) });
      riprova(c);
    });
    c.on('end', () => riprova(c));
    try {
      await c.connect();
      await c.query(`listen ${CANALE}`);
      attesa = 1000;
      log('info', 'ascolto_attivo');
      // Durante la riconnessione possono essere arrivati messaggi: un giro subito.
      sveglia();
    } catch (e) {
      log('avviso', 'ascolto_non_riuscito', { errore: pulisciErrore(e) });
      riprova(c);
    }
  }

  function riprova(c: pg.Client) {
    if (chiuso || client !== c || timer) return;
    client = null;
    c.removeAllListeners();
    c.on('error', () => {});
    c.end().catch(() => {});
    timer = setTimeout(() => {
      timer = null;
      void collega();
    }, attesa);
    attesa = Math.min(attesa * 2, 30_000);
  }

  void collega();
  return async () => {
    chiuso = true;
    if (timer) clearTimeout(timer);
    await client?.end().catch(() => {});
  };
}

async function main() {
  const log = creaLog();
  let config: Configurazione;
  try {
    config = leggiConfigurazione();
  } catch (e) {
    log('errore', 'configurazione_non_valida', { errore: pulisciErrore(e) });
    process.exit(1);
  }

  const pool = new pg.Pool({
    ...config.database,
    application_name: 'postino',
    max: 2,
    keepAlive: true,
    keepAliveInitialDelayMillis: KEEPALIVE_MS,
    query_timeout: QUERY_MASSIMA_MS,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 60_000,
  });
  // Un collegamento inattivo che cade non deve far cadere il processo: il pool ne apre un altro.
  pool.on('error', (e) => log('avviso', 'collegamento_perso', { errore: pulisciErrore(e) }));

  const { email } = config;
  const postino = creaPostino({
    coda: creaCoda(pool),
    push: creaServizioExpo(config.expo.url, config.expo.tokenAccesso),
    log,
    ...(email
      ? {
          email: creaSpedizioneEmail(email, undefined, log),
          emailImpossibile: (n) => senzaCollegamento(n, email),
        }
      : {}),
  });
  if (!email) log('avviso', 'email_spente', { motivo: 'POSTINO_SMTP_HOST non impostato' });
  // Le conferme partono lo stesso; gli avvisi per email no, senza la pagina per smettere (T5-05).
  else if (!email.sito)
    log('avviso', 'avvisi_senza_email', { motivo: 'POSTINO_SITO_URL non impostato' });
  // Avvisi agli account inattivi (0029): solo con le email accese. Spente, gli avvisi restano in
  // attesa e quegli account non si eliminano (si eliminano solo quelli con l'indirizzo non
  // confermato, che l'email non la riceverebbero comunque).
  const avvisi = config.email
    ? creaAvvisiInattivita({
        coda: creaCodaAvvisi(pool),
        invia: creaSpedizioneAvvisi(config.email, undefined, log),
        log,
      })
    : null;

  // Revoca dell'accesso Apple (0102). Una chiave di Apple sbagliata spegne solo questa parte: le
  // notifiche dei clienti non devono fermarsi per lei.
  let configApple: ConfigurazioneApple | null = null;
  try {
    configApple = leggiApple(process.env, (p) => readFileSync(p, 'utf8'));
    if (!configApple) log('info', 'apple_spento', { motivo: 'POSTINO_APPLE_TEAM_ID vuoto' });
  } catch (e) {
    log('errore', 'apple_configurazione', { errore: pulisciErrore(e) });
  }
  const revocheApple = configApple
    ? creaRevocheApple({
        coda: creaCodaApple(pool),
        apple: creaApple(configApple),
        chiaveCifratura: configApple.chiaveCifratura,
        log,
      })
    : null;

  let ultimeRicevute = 0;
  let ultimiAvvisi = 0;
  let ultimaAccodata = 0;
  let chiusura = false;
  let ultimoGiroBuono = Date.now();
  let ciclo: ReturnType<typeof creaCiclo> | null = null;
  async function lavora() {
    try {
      // Prima del giro, così il promemoria parte subito. Un errore qui non ferma le notifiche.
      if (!chiusura && Date.now() - ultimaAccodata >= INTERVALLO_ACCODA_MS) {
        ultimaAccodata = Date.now();
        try {
          const quanti = await accodaPromemoriaConferma(pool);
          if (quanti > 0) log('info', 'promemoria_conferma', { quanti });
        } catch (e) {
          log('errore', 'promemoria_conferma_non_riuscito', { errore: pulisciErrore(e) });
        }
        try {
          const quanti = await accodaAvvisi(pool, () => chiusura);
          if (quanti > 0) log('info', 'avvisi_accodati', { clienti: quanti });
        } catch (e) {
          log('errore', 'avvisi_non_accodati', { errore: pulisciErrore(e) });
        }
      }
      const { presi, ancora } = await postino.giro(() => chiusura);
      if (!chiusura && Date.now() - ultimeRicevute >= config.intervalloRicevuteMs) {
        ultimeRicevute = Date.now();
        await postino.controllaRicevute();
      }
      // Con lo stesso ritmo delle ricevute: sono pochi al giorno. Un errore qui non ferma le
      // notifiche e non fa scattare il guardiano; il tempo massimo non fa aspettare i promemoria.
      if (avvisi && !chiusura && Date.now() - ultimiAvvisi >= config.intervalloRicevuteMs) {
        ultimiAvvisi = Date.now();
        const scadenza = ultimiAvvisi + TEMPO_AVVISI_MS;
        try {
          await avvisi.spedisci(() => chiusura || Date.now() >= scadenza);
        } catch (e) {
          log('errore', 'avvisi_inattivita_non_riusciti', { errore: pulisciErrore(e) });
        }
      }
      ultimoGiroBuono = Date.now();
      if (config.fileSalute) await writeFile(config.fileSalute, new Date().toISOString());
      if (presi > 0) log('info', 'giro', { presi });
      if (ancora) ciclo?.sveglia();
    } catch (e) {
      log('errore', 'giro_non_riuscito', { errore: pulisciErrore(e) });
    }
  }

  ciclo = creaCiclo(lavora, config.intervalloMs);
  // Apple ha un ciclo suo: un codice dura cinque minuti e non aspetta una coda lunga di notifiche,
  // che a loro volta non aspettano Apple. Gli errori li registra da sé.
  const cicloApple =
    revocheApple &&
    creaCiclo(async () => {
      await revocheApple.scambia(() => chiusura);
      await revocheApple.revoca(() => chiusura);
    }, config.intervalloMs);
  const senzaGiri = senzaGiriMassimoMs(config.intervalloMs);
  const guardiano = setInterval(() => {
    if (chiusura || Date.now() - ultimoGiroBuono < senzaGiri) return;
    log('errore', 'postino_fermo', { secondi: Math.round((Date.now() - ultimoGiroBuono) / 1000) });
    process.exit(1);
  }, 30_000);
  guardiano.unref();
  const smettiDiAscoltare = ascolta(
    config,
    () => {
      ciclo?.sveglia();
      cicloApple?.sveglia();
    },
    log,
  );
  log('info', 'avviato', { intervallo_s: config.intervalloMs / 1000 });

  async function chiudi(segnale: string) {
    if (chiusura) return;
    chiusura = true;
    log('info', 'chiusura', { segnale });
    // Se il giro in corso non finisce in tempo (Expo o database appesi), si esce lo stesso: le
    // righe in invio tornano in coda dopo 10 minuti (ADR 0005, consegna "almeno una volta").
    const scadenza = setTimeout(() => {
      log('avviso', 'chiusura_forzata');
      process.exit(1);
    }, ATTESA_CHIUSURA_MS);
    scadenza.unref();
    clearInterval(guardiano);
    await Promise.all([ciclo?.ferma(), cicloApple?.ferma()]);
    await smettiDiAscoltare();
    await pool.end().catch(() => {});
    log('info', 'chiuso');
    process.exit(0);
  }
  process.on('SIGTERM', () => void chiudi('SIGTERM'));
  process.on('SIGINT', () => void chiudi('SIGINT'));
}

void main();
