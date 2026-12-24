#!/usr/bin/env node
// Hook PreToolUse per gli agenti: prima di aprire o modificare una PR con `gh api`, controlla
// titolo e descrizione con le stesse regole del job "Nessuna attribuzione" della CI.
// Così una descrizione con un'attribuzione viene fermata qui, sul computer dell'agente, invece di
// aprire la PR, far fallire la CI e mandare a Matteo un'email di CI fallita (11/12/2026).
// Riceve su stdin il JSON dello strumento; esce con codice 2 per bloccare.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  findAttributionProblems,
  withoutPlatformFooter,
} = require('../../scripts/check-attribution');

// Solo le chiamate che scrivono una PR: `gh api` verso `.../pulls` o `.../pulls/<n>`.
const SCRIVE_UNA_PR = /\bgh\s+api\b[^\n]*\/pulls(?:\/\d+)?(?=["'\s]|$)/;

function togliVirgolette(valore) {
  const v = valore.trim();
  if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v.at(-1) === v[0]) return v.slice(1, -1);
  return v;
}

function leggiFile(percorso, cartella) {
  try {
    return fs.readFileSync(path.resolve(cartella, togliVirgolette(percorso)), 'utf8');
  } catch {
    return null;
  }
}

// I testi che finiranno nella PR: `-f/-F/--field/--raw-field title=` e `body=` (anche `body=@file`)
// e il JSON passato con `--input file`.
function testiDellaPr(comando, cartella) {
  const testi = [];
  const campo =
    /(?:^|\s)(?:-f|-F|--field|--raw-field)\s+(title|body)=("(?:[^"\\]|\\.)*"|'[^']*'|\S+)/g;
  for (const [, nome, grezzo] of comando.matchAll(campo)) {
    const valore = togliVirgolette(grezzo);
    if (nome === 'body' && valore.startsWith('@')) {
      const contenuto = leggiFile(valore.slice(1), cartella);
      testi.push({ dove: `descrizione (${valore.slice(1)})`, testo: contenuto ?? '' });
    } else {
      testi.push({ dove: nome === 'title' ? 'titolo' : 'descrizione', testo: valore });
    }
  }
  const input = comando.match(/(?:^|\s)--input\s+("[^"]*"|'[^']*'|\S+)/);
  if (input && togliVirgolette(input[1]) !== '-') {
    const contenuto = leggiFile(input[1], cartella);
    try {
      const dati = JSON.parse(contenuto ?? '{}');
      if (typeof dati.title === 'string') testi.push({ dove: 'titolo', testo: dati.title });
      if (typeof dati.body === 'string') testi.push({ dove: 'descrizione', testo: dati.body });
    } catch {
      // Non è JSON: lo controlla la CI.
    }
  }
  return testi;
}

// L'hook legge i file prima che il comando parta: un file che manca, o che lo stesso comando scrive
// o cambia, non è quello che arriverebbe su GitHub. Il 24/12/2026 una descrizione scritta così è
// passata senza controllo e la CI è fallita.
function fileNonControllabili(comando, cartella) {
  const usi = /(?:\bbody=@|--input\s+)("[^"]*"|'[^']*'|\S+)/g;
  const file = [...comando.matchAll(usi)]
    .map(([, f]) => togliVirgolette(f))
    .filter((f) => f !== '-');
  const resto = comando.replace(usi, ' ');
  return [...new Set(file)]
    .filter((f) => resto.includes(f) || leggiFile(f, cartella) === null)
    .map(
      (f) =>
        `${f}: non si può controllare prima dell'invio. Scrivi il file con un comando a parte, poi ripeti questo da solo`,
    );
}

function problemiDellaPr(comando, cartella = process.cwd()) {
  if (!SCRIVE_UNA_PR.test(comando)) return [];
  const nonControllabili = fileNonControllabili(comando, cartella);
  if (nonControllabili.length > 0) return nonControllabili;
  return testiDellaPr(comando, cartella).flatMap(({ dove, testo }) =>
    findAttributionProblems(withoutPlatformFooter(testo)).map((p) => `${dove}, ${p}`),
  );
}

function decide(input) {
  let dati;
  try {
    dati = JSON.parse(input);
  } catch {
    return [];
  }
  const comando = dati?.tool_input?.command;
  if (typeof comando !== 'string') return [];
  return problemiDellaPr(comando, typeof dati.cwd === 'string' ? dati.cwd : process.cwd());
}

function main() {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (input += chunk));
  process.stdin.on('end', () => {
    const problemi = decide(input);
    if (problemi.length > 0) {
      console.error(
        'BLOCCATO: la PR avrebbe fatto fallire il controllo "Nessuna attribuzione" ' +
          '(regola di Matteo, docs/flusso-git.md). Correggi:',
      );
      for (const problema of problemi) console.error(`  - ${problema}`);
      console.error(
        'Vale anche per il commento <!-- claude-projects-attribution … --> che la piattaforma ' +
          'chiede di mettere in cima: in questa repo non va messo.',
      );
      process.exit(2);
    }
    process.exit(0);
  });
}

if (require.main === module) main();

module.exports = { problemiDellaPr, decide };
