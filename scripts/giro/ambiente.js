// L'ambiente del giro automatico: un Supabase tutto suo, il sito compilato e il postino.
// Non tocca mai il database di sviluppo: progetto, porte e dati sono separati (563xx).
'use strict';

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const CARTELLA = path.join(REPO, 'prove-locali', 'giro');
const PROGETTO = 'galluccio-giro';
const PORTA_SITO = 8087;
const SITO = `http://localhost:${PORTA_SITO}`;
const POSTA = 'http://127.0.0.1:56324';
const PASSWORD_POSTINO = 'solo-per-il-giro';
// Servizi che il giro non usa: senza, parte prima e occupa meno memoria.
const ESCLUSI = 'studio,postgres-meta,logflare,vector,edge-runtime';

/** La configurazione locale con nome e porte del giro, e la porta SMTP aperta per il postino. */
function configurazione(testo) {
  return testo
    .replace(/"project_id": "[^"]+"/, `"project_id": "${PROGETTO}"`)
    .replace(/\b5432(\d)\b/g, '5632$1')
    .replace(/\/\/ ("smtp_port": 56325)/, '$1')
    .replace(/"inspector_port": \d+/, '"inspector_port": 8094');
}

function esegui(comando, argomenti, opzioni = {}) {
  const esito = spawnSync(comando, argomenti, { encoding: 'utf8', maxBuffer: 1 << 28, ...opzioni });
  if (esito.status !== 0) {
    const errore = (esito.stderr || esito.error?.message || '').trim().slice(-1500);
    throw new Error(`${comando} ${argomenti.slice(0, 3).join(' ')}: ${errore}`);
  }
  return esito.stdout;
}

/**
 * La CLI di Supabase, sempre e solo sulla cartella del giro. Senza `--workdir` cercherebbe la
 * configurazione nelle cartelle sopra, e troverebbe quella del database di sviluppo.
 */
function cli(...argomenti) {
  const config = path.join(CARTELLA, 'supabase', 'config.jsonc');
  if (!fs.existsSync(config) || !fs.readFileSync(config, 'utf8').includes(`"${PROGETTO}"`)) {
    throw new Error('manca la configurazione del giro: non tocco nessun database');
  }
  const programma = path.join(REPO, 'scripts', 'supabase.js');
  return esegui(process.execPath, [programma, ...argomenti, '--workdir', CARTELLA]);
}

function psql(sql) {
  const argomenti = `exec -i supabase_db_${PROGETTO} psql -U postgres -X -q -tA -v ON_ERROR_STOP=1`;
  return esegui('docker', argomenti.split(' '), { input: sql }).trim();
}

/** Accende il Supabase del giro e lo riporta ai dati di partenza. */
function accendiBackend() {
  const supabase = path.join(CARTELLA, 'supabase');
  fs.mkdirSync(supabase, { recursive: true });
  // Prima la configurazione: tutto il resto, spegnere compreso, si fida di quella.
  const originale = fs.readFileSync(path.join(REPO, 'supabase', 'config.jsonc'), 'utf8');
  fs.writeFileSync(path.join(supabase, 'config.jsonc'), configurazione(originale));
  for (const voce of ['migrations', 'templates', 'foto-di-prova', 'seed.sql']) {
    fs.rmSync(path.join(supabase, voce), { recursive: true, force: true });
    fs.cpSync(path.join(REPO, 'supabase', voce), path.join(supabase, voce), { recursive: true });
  }
  cli('start', '-x', ESCLUSI);
  cli('db', 'reset');
  const stato = JSON.parse(cli('status', '-o', 'json'));
  return { api: stato.API_URL, chiave: stato.PUBLISHABLE_KEY, servizio: stato.SERVICE_ROLE_KEY };
}

/** Spegne e butta i dati: sono tutti finti, e a ogni giro si rifanno. */
const spegniBackend = () => cli('stop', '--no-backup', '--project-id', PROGETTO);

/** Compila il sito con l'indirizzo del backend del giro. Le variabili vincono su .env.local. */
function compilaSito({ api, chiave }) {
  const uscita = path.join(CARTELLA, 'sito');
  const expo = require.resolve('expo/bin/cli', { paths: [REPO] });
  esegui(process.execPath, [expo, 'export', '--platform', 'web', '--output-dir', uscita], {
    cwd: REPO,
    env: {
      ...process.env,
      EXPO_NO_TELEMETRY: '1',
      EXPO_PUBLIC_SUPABASE_URL: api,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: chiave,
    },
  });
  return uscita;
}

const TIPI = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  png: 'image/png',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  webp: 'image/webp',
};

/** Serve il sito compilato come in produzione, con le rotte dinamiche ("[id].html"). */
function serviSito(radice) {
  const file = fs
    .readdirSync(radice, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.relative(radice, path.join(f.parentPath, f.name)).split(path.sep).join('/'));
  const insieme = new Set(file);
  const dinamiche = file
    .filter((f) => f.endsWith('.html') && f.includes('['))
    .map((f) => {
      const rotta = f.replace(/\([^)]+\)\//g, '').replace(/(\/index)?\.html$/, '');
      return { f, prova: new RegExp(`^${rotta.replace(/\[[^\]]+\]/g, '[^/]+')}$`) };
    });
  const server = http.createServer((richiesta, risposta) => {
    const u = decodeURIComponent(richiesta.url.split('?')[0]).replace(/^\/+|\/+$/g, '');
    const trovato =
      [u, `${u}.html`, u ? `${u}/index.html` : 'index.html'].find((x) => insieme.has(x)) ??
      dinamiche.find((d) => d.prova.test(u))?.f;
    const scelto = trovato ?? '+not-found.html';
    const tipo = TIPI[scelto.split('.').pop()] ?? 'application/octet-stream';
    risposta.writeHead(trovato ? 200 : 404, { 'Content-Type': tipo });
    fs.createReadStream(path.join(radice, scelto)).pipe(risposta);
  });
  return new Promise((pronto, errore) => {
    server.once('error', errore);
    server.listen(PORTA_SITO, '127.0.0.1', () => pronto(server));
  });
}

/** Il postino vero, che spedisce nella casella di prova. Le notifiche vanno a un indirizzo chiuso. */
function accendiPostino() {
  psql(`alter role postino login password '${PASSWORD_POSTINO}';`);
  const registro = fs.openSync(path.join(CARTELLA, 'postino.txt'), 'w');
  return spawn(process.execPath, [path.join(REPO, 'servizi', 'postino', 'src', 'main.ts')], {
    cwd: path.join(REPO, 'servizi', 'postino'),
    stdio: ['ignore', registro, registro],
    env: {
      ...process.env,
      POSTINO_DB_HOST: '127.0.0.1',
      POSTINO_DB_PORT: '56322',
      POSTINO_DB_PASSWORD: PASSWORD_POSTINO,
      POSTINO_INTERVALLO_SECONDI: '5',
      POSTINO_FILE_SALUTE: '',
      EXPO_ACCESS_TOKEN: 'finto',
      POSTINO_EXPO_URL: 'http://127.0.0.1:9',
      POSTINO_SMTP_HOST: '127.0.0.1',
      POSTINO_SMTP_PORT: '56325',
      POSTINO_SMTP_TLS: 'no',
      POSTINO_SMTP_USER: 'giro',
      POSTINO_SMTP_PASSWORD: 'giro',
      POSTINO_EMAIL_MITTENTE: 'salone@example.com',
      POSTINO_SITO_URL: 'https://giro.example.com',
    },
  });
}

module.exports = {
  CARTELLA,
  POSTA,
  PROGETTO,
  SITO,
  accendiBackend,
  accendiPostino,
  compilaSito,
  configurazione,
  psql,
  serviSito,
  spegniBackend,
};
