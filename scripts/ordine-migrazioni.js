#!/usr/bin/env node
// Controlla le migrazioni di una PR rispetto a main (piano della tappa 3, revisione I7).
// - Ogni migrazione nuova ha un timestamp successivo all'ultima di main: due thread del database
//   lavorano in parallelo, e un file nato prima che main ricevesse l'altro arriverebbe in
//   produzione "nel passato" (supabase db push lo rifiuta o lo salta). Prima del merge si rinnova
//   il timestamp (npm run db:migrazione e si sposta il contenuto).
// - Il nome è <timestamp di 14 cifre>_<numero di 4 cifre>_<nome>.sql e il numero non è già usato.
// - Una migrazione già su main non si modifica né si toglie: si corregge con una nuova.
// Uso in CI: node scripts/ordine-migrazioni.js <base-sha> <head-sha>. Il controllo vale per il
// main del momento del push: il ruleset vuole il branch aggiornato con main prima del merge, e
// l'aggiornamento è un push che lo rilancia.
'use strict';

const { execFileSync } = require('node:child_process');

const CARTELLA = 'supabase/migrations/';
const NOME = /^(\d{14})_(\d{4})_[a-z0-9_]+\.sql$/;

/**
 * @param {{ base: string[], aggiunte: string[], modificate?: string[], tolte?: string[] }} migrazioni
 *   nomi dei file (senza cartella): base = su main adesso; aggiunte, modificate e tolte = cambiate
 *   dalla PR rispetto al punto in cui è partita (git diff base...head). Così una PR rimasta indietro
 *   non sembra aver tolto le migrazioni arrivate su main dopo.
 * @returns {string[]} gli errori, vuoto se va tutto bene
 */
function controllaMigrazioni({ base, aggiunte, modificate = [], tolte = [] }) {
  const sql = (nomi) => nomi.filter((nome) => nome.endsWith('.sql'));
  const suMain = sql(base);
  const errori = [];

  for (const nome of sql(tolte)) errori.push(`${nome}: è su main e la PR l'ha tolta`);
  for (const nome of sql(modificate))
    errori.push(`${nome}: è su main e la PR l'ha modificata; si corregge con una nuova`);

  const ultima = [...suMain].sort().at(-1);
  const ultimoTimestamp = ultima ? (NOME.exec(ultima)?.[1] ?? ultima.slice(0, 14)) : '';
  const numeriUsati = new Map(
    suMain.map((nome) => [NOME.exec(nome)?.[2], nome]).filter(([numero]) => numero),
  );

  for (const nome of sql(aggiunte)
    .filter((n) => !suMain.includes(n))
    .sort()) {
    const parti = NOME.exec(nome);
    if (!parti) {
      errori.push(
        `${nome}: il nome deve essere <timestamp>_<numero di 4 cifre>_<nome>.sql (npm run db:migrazione)`,
      );
      continue;
    }
    const [, timestamp, numero] = parti;
    if (timestamp <= ultimoTimestamp) {
      errori.push(
        `${nome}: il timestamp deve venire dopo l'ultima migrazione di main (${ultima}); rinnovalo prima del merge`,
      );
    }
    if (numeriUsati.has(numero)) {
      errori.push(`${nome}: il numero ${numero} è già usato da ${numeriUsati.get(numero)}`);
    }
    numeriUsati.set(numero, nome);
  }
  return errori;
}

function git(argomenti) {
  return execFileSync('git', argomenti, { encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** I file della cartella cambiati dalla PR nel modo indicato (A, M o D), senza cartella. */
function cambiate(base, head, filtro) {
  return git([
    'diff',
    '--name-only',
    '--no-renames',
    `--diff-filter=${filtro}`,
    `${base}...${head}`,
    '--',
    CARTELLA,
  ]).map((file) => file.slice(CARTELLA.length));
}

function main([base, head]) {
  if (!base || !head) {
    console.error('Uso: ordine-migrazioni.js <base-sha> <head-sha>');
    return 2;
  }
  const errori = controllaMigrazioni({
    base: git(['ls-tree', '--name-only', `${base}:${CARTELLA}`]),
    aggiunte: cambiate(base, head, 'A'),
    modificate: cambiate(base, head, 'M'),
    tolte: cambiate(base, head, 'D'),
  });
  for (const errore of errori) console.error(`::error title=Migrazioni::${errore}`);
  if (errori.length === 0) console.log('Migrazioni in ordine');
  return errori.length ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { controllaMigrazioni };
