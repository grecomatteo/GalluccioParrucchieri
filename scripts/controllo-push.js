#!/usr/bin/env node
// Controllo prima del push (hook pre-push di Husky): fa sul computer gli stessi controlli della CI,
// così un push rotto non parte e non arriva l'email di CI fallita.
//
//   node scripts/controllo-push.js hook    dall'hook .husky/pre-push (riceve i ref su stdin)
//   node scripts/controllo-push.js segna   in fondo a `npm run verify`: annota il commit verificato
//
// Cosa fa l'hook, con la stessa regola della CI (scripts/ci-changes.js):
//   1. formato: se Prettier trova file non formattati li formatta e ferma il push (resta da fare
//      il commit dei file sistemati);
//   2. se la PR tocca codice o configurazione: `npm run verify`, saltato se è appena passato sullo
//      stesso commit con la cartella pulita;
//   3. se tocca supabase/ e il Supabase locale è acceso: test pgTAP, controlli, prova di robustezza
//      e tipi TypeScript aggiornati. Se è spento lo dice e lascia fare alla CI.
'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { needsFullCi } = require('./ci-changes');

const ZERI = /^0+$/;

function git(args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function prova(args) {
  try {
    return git(args);
  } catch {
    return null;
  }
}

function esegui(comando) {
  console.log(`\n> ${comando}`);
  return spawnSync(comando, { shell: true, stdio: 'inherit' }).status === 0;
}

function fileSegno() {
  return path.join(git(['rev-parse', '--git-dir']), 'verify-ok');
}

const cartellaPulita = () => git(['status', '--porcelain']) === '';

/** Commit in uscita, dalle righe "<ref locale> <sha locale> <ref remoto> <sha remoto>" di git. */
function commitDaControllare(stdin) {
  return stdin
    .split('\n')
    .map((riga) => riga.trim().split(/\s+/))
    .filter((campi) => campi.length === 4 && !ZERI.test(campi[1]))
    .map((campi) => campi[1]);
}

/** File cambiati rispetto a main, come li vede la CI della PR. */
function fileCambiati(sha) {
  const base = prova(['merge-base', sha, 'origin/main']);
  if (!base) return null; // senza origin/main non si sa: si controlla tutto
  const elenco = git(['diff', '--name-only', '--no-renames', `${base}...${sha}`]);
  return elenco.split('\n').filter(Boolean);
}

function supabaseAcceso() {
  return (
    spawnSync(process.execPath, [path.join(__dirname, 'supabase.js'), 'status'], {
      stdio: 'ignore',
    }).status === 0
  );
}

function controllaDatabase() {
  if (!supabaseAcceso()) {
    console.warn(
      '\nAttenzione: la PR tocca supabase/ ma il Supabase locale è spento. Test pgTAP, controlli e ' +
        'prova di robustezza li farà la CI; per farli ora: npm run db:avvia, poi ripeti il push.',
    );
    return true;
  }
  if (!esegui('npm run db:test') || !esegui('npm run db:controlli') || !esegui('npm run db:stress'))
    return false;
  if (!esegui('npm run db:tipi')) return false;
  if (!esegui('git diff --exit-code --stat src/lib/database.types.ts')) {
    console.error(
      '\nI tipi del database erano vecchi: li ho rigenerati in src/lib/database.types.ts. ' +
        'Fai il commit e ripeti il push.',
    );
    return false;
  }
  return true;
}

function hook(stdin) {
  const commit = commitDaControllare(stdin);
  if (commit.length === 0) return 0; // solo cancellazioni di branch
  const head = git(['rev-parse', 'HEAD']);
  const pulita = cartellaPulita();
  if (!pulita)
    console.warn(
      'Attenzione: ci sono modifiche non salvate in un commit. I controlli guardano la cartella ' +
        'com’è adesso, non solo i commit che stai inviando.',
    );

  const cambiati = commit.flatMap((sha) => fileCambiati(sha) ?? ['(tutto)']);
  const completa = needsFullCi([...new Set(cambiati)]);

  if (!esegui('npx prettier --check . --log-level warn')) {
    esegui('npx prettier --write . --log-level warn');
    console.error(
      '\nPush fermato: alcuni file non erano formattati e li ho appena sistemati. ' +
        'Controlla con git status, fai il commit e ripeti il push.',
    );
    return 1;
  }

  if (completa) {
    let segno = null;
    try {
      segno = fs.readFileSync(fileSegno(), 'utf8').trim();
    } catch {
      // nessun verify registrato
    }
    if (pulita && segno === head && commit.every((sha) => sha === head)) {
      console.log('npm run verify è già passato su questo commit: non lo ripeto.');
    } else if (!esegui('npm run verify')) {
      console.error('\nPush fermato: npm run verify non è passato (dettagli sopra).');
      return 1;
    }
  }

  if (cambiati.some((file) => file === '(tutto)' || file.startsWith('supabase/'))) {
    if (!controllaDatabase()) {
      console.error('\nPush fermato: i controlli del database non sono passati.');
      return 1;
    }
  }
  return 0;
}

function segna() {
  // Solo con la cartella pulita il verify ha provato esattamente il commit.
  if (cartellaPulita()) fs.writeFileSync(fileSegno(), `${git(['rev-parse', 'HEAD'])}\n`);
  return 0;
}

function main([modo]) {
  if (modo === 'segna') return segna();
  if (modo === 'hook') {
    let stdin = '';
    try {
      stdin = fs.readFileSync(0, 'utf8');
    } catch {
      // nessun ingresso: niente da inviare
    }
    return hook(stdin);
  }
  console.error('Uso: controllo-push.js hook | segna');
  return 2;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { commitDaControllare };
