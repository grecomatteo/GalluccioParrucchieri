#!/usr/bin/env node
// Decide se una PR richiede la CI completa o basta quella leggera.
// La CI leggera vale solo se ogni file cambiato è documentazione, design o skill per agenti.
// --no-renames: uno spostamento conta come cancellazione più aggiunta, così un file di codice
// spostato in docs/ fa comunque partire la CI completa.
// Con la CI completa, i job lunghi girano solo se la PR tocca qualcosa che possono vedere:
// - schermate: tutto tranne i file che vivono solo nel backend (database, postino, infrastruttura,
//   prove del database). Il sito delle schermate usa un backend finto scritto nello script;
// - database e postino: tutto tranne i file che entrano solo nell'app (src/, assets/, tema, script
//   delle schermate). I tipi del database (src/lib/database.types.ts) contano per il database;
// - un file che non rientra in nessuno dei due elenchi fa girare tutto: un file nuovo, la CI, le
//   dipendenze o .nvmrc non saltano mai un controllo.
// Su main (push) gira sempre tutto: ogni merge ripassa ogni controllo.
// Uso in CI: node scripts/ci-changes.js <base-sha> <head-sha>
//   stampa "code=true|false", "renovate=true|false" (renovate.json modificato),
//   "dipendenze=true|false" (package.json o package-lock.json modificati, oltre al numero di
//   versione dell'app) e
//   "schermate", "database", "postino" (true|false, vedi sopra)
'use strict';

const { execFileSync } = require('node:child_process');

const LIGHT_PATTERNS = [
  /^docs\/.+\.(md|png|jpe?g|webp|svg|pdf)$/i,
  /^design\/.+\.(md|png|jpe?g|webp|gif|svg|pdf|pen|fig|riv|lottie|json|mp4|mov)$/i,
  /^\.claude\/skills\//,
  /^[^/]+\.md$/,
];

// File di design/ che entrano nell'app: i token li legge il tema, dal logo si genera il componente.
const APP_DESIGN_PATTERNS = [/^design\/tokens\.json$/, /^design\/logo\//];

function isLight(file) {
  if (APP_DESIGN_PATTERNS.some((pattern) => pattern.test(file))) return false;
  return LIGHT_PATTERNS.some((pattern) => pattern.test(file));
}

// File che entrano solo nell'app: il database, il postino e le loro prove non li leggono.
const SOLO_APP_PATTERNS = [
  /^src\//,
  /^assets\//,
  /^public\//,
  /^design\//,
  /^app\.config\.ts$/,
  /^scripts\/(schermate|dispositivi|icone-app|logo-svg|apertura-png|eslint-design)\.js$/,
];
// Eccezione dentro src/: i tipi generati dal database, che il job Database confronta con lo schema.
const TIPI_DATABASE = 'src/lib/database.types.ts';

// File che vivono solo nel backend: il sito delle schermate non li legge (risponde un backend finto).
const SOLO_BACKEND_PATTERNS = [
  /^supabase\//,
  /^servizi\/postino\//,
  /^infra\//,
  /^scripts\/(stress-[a-z0-9-]+|prova-gateway|supabase|db-staff|ordine-migrazioni)\.js$/,
];

function isSoloApp(file) {
  if (file === TIPI_DATABASE) return false;
  return SOLO_APP_PATTERNS.some((pattern) => pattern.test(file));
}

function isSoloBackend(file) {
  return SOLO_BACKEND_PATTERNS.some((pattern) => pattern.test(file));
}

function isPostino(file) {
  return file.startsWith('servizi/postino/');
}

// Quali job lunghi servono. Senza l'elenco dei file (vuoto) gira tutto, come per needsFullCi.
function jobsNeeded(files) {
  if (!needsFullCi(files)) return { schermate: false, database: false, postino: false };
  // Un percorso strano (`..`, assoluto) non si classifica: gira tutto. git diff non li stampa mai.
  const strano = (file) => file.startsWith('/') || file.split('/').includes('..');
  if (files.length === 0 || files.some(strano)) {
    return { schermate: true, database: true, postino: true };
  }
  const pesanti = files.filter((file) => !isLight(file));
  return {
    schermate: pesanti.some((file) => !isSoloBackend(file)),
    database: pesanti.some((file) => !isSoloApp(file) && !isPostino(file)),
    postino: pesanti.some((file) => !isSoloApp(file)),
  };
}

function needsFullCi(files) {
  if (files.length === 0) return true;
  return files.some((file) => !isLight(file));
}

// La PR cambia le dipendenze? Solo allora npm audit ed expo-doctor la fermano: un avviso di
// sicurezza o una versione consigliata nuova, uscite dopo, non sono colpa di una PR che non le tocca.
// Cambiare solo il numero di versione dell'app (chiusura di una tappa) non tocca nessuna dipendenza:
// `leggi(file)` dà il contenuto prima e dopo, e senza quello il dubbio conta come un cambio.
function changesDependencies(files, leggi = () => null) {
  return files.some((file) => {
    if (file !== 'package.json' && file !== 'package-lock.json') return false;
    const contenuti = leggi(file);
    if (!contenuti) return true;
    try {
      return senzaVersione(contenuti.prima) !== senzaVersione(contenuti.dopo);
    } catch {
      return true;
    }
  });
}

function senzaVersione(testo) {
  const dati = JSON.parse(testo);
  delete dati.version;
  if (dati.packages?.['']) delete dati.packages[''].version;
  return JSON.stringify(dati);
}

/** `leggi(file)` per changesDependencies: il contenuto prima e dopo la PR. */
function lettore(base, head) {
  const git = (...argomenti) =>
    execFileSync('git', argomenti, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const comune = git('merge-base', base, head).trim();
  return (file) => {
    try {
      return { prima: git('show', `${comune}:${file}`), dopo: git('show', `${head}:${file}`) };
    } catch {
      return null; // aggiunto o tolto
    }
  };
}

function main([base, head]) {
  if (!base || !head) {
    console.error('Uso: ci-changes.js <base-sha> <head-sha>');
    return 2;
  }
  const output = execFileSync('git', ['diff', '--name-only', '--no-renames', `${base}...${head}`], {
    encoding: 'utf8',
  });
  const files = output.split('\n').filter(Boolean);
  console.log(`code=${needsFullCi(files)}`);
  console.log(`renovate=${files.includes('renovate.json')}`);
  console.log(`dipendenze=${changesDependencies(files, lettore(base, head))}`);
  for (const [job, serve] of Object.entries(jobsNeeded(files))) console.log(`${job}=${serve}`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = {
  needsFullCi,
  changesDependencies,
  lettore,
  jobsNeeded,
  isSoloApp,
  isSoloBackend,
  TIPI_DATABASE,
};
