#!/usr/bin/env node
// Prova un comando con l'orologio della macchina spostato nei momenti che rompono i test da soli:
// Capodanno, cambio dell'ora, fra la mezzanotte italiana e quella UTC, 29 febbraio. Un test che si
// rompe solo quel giorno ferma le PR di tutti senza che nessuno abbia toccato niente (28/12/2026: la
// conferma per il 1° gennaio scrive anche l'anno, e il test non se l'aspettava).
//
// Uso: node scripts/prova-date.js [--data "2027-01-01 11:00 UTC"]... -- <comando> [argomenti]
//   --data  solo questi momenti, al posto dell'elenco qui sotto (ripetibile)
// Esempi: node scripts/prova-date.js -- npx jest --ci
//         node scripts/prova-date.js -- npm run postino:integrazione
//
// Sposta davvero l'orologio (serve essere amministratori) e alla fine lo rimette: solo in un container
// o su una macchina usa e getta, mai su un computer di lavoro né sulla VPS. Con l'ora sbagliata le
// connessioni sicure falliscono, quindi il comando non deve scaricare niente.
// Un salto di mesi può far riavviare le macchine cloud degli agenti: si lancia staccato (setsid), con
// l'uscita in un file, su comandi brevi.
'use strict';

const { spawnSync } = require('node:child_process');

const MOMENTI = [
  '2026-12-31 22:40 UTC', // 23:40 in Italia: fra poco è l'anno nuovo
  '2026-12-31 23:20 UTC', // in Italia è già il 1° gennaio, per i server no
  '2027-01-01 11:00 UTC',
  '2027-03-27 23:30 UTC', // la domenica italiana di 23 ore è appena cominciata
  '2027-10-30 22:30 UTC', // quella di 25 ore
  '2028-02-28 23:30 UTC', // in Italia è già il 29 febbraio
  '2028-10-01 11:00 UTC', // il prossimo cambio dell'ora in Australia è a più di 366 giorni
  '2029-03-26 11:00 UTC', // e qui quello in Italia
];

function leggiArgomenti(argv) {
  const separatore = argv.indexOf('--');
  if (separatore === -1 || separatore === argv.length - 1) return null;
  const date = [];
  for (let i = 0; i < separatore; i += 2) {
    if (argv[i] !== '--data' || i + 1 >= separatore || Number.isNaN(Date.parse(argv[i + 1])))
      return null;
    date.push(argv[i + 1]);
  }
  return { momenti: date.length > 0 ? date : MOMENTI, comando: argv.slice(separatore + 1) };
}

function impostaOrologio(ms) {
  const { status } = spawnSync('date', ['-s', `@${Math.round(ms / 1000)}`], { stdio: 'ignore' });
  if (status !== 0) throw new Error("Non posso spostare l'orologio: serve un container da root.");
}

function main(argv) {
  const argomenti = leggiArgomenti(argv);
  if (!argomenti) {
    console.error('Uso: prova-date.js [--data "2027-01-01 11:00 UTC"]... -- <comando> [argomenti]');
    return 2;
  }
  const [programma, ...resto] = argomenti.comando;
  // `performance.now()` va avanti da solo: ritrova l'ora vera anche dopo aver spostato l'orologio.
  const partenza = Date.now() - performance.now();
  const rimetti = () => impostaOrologio(partenza + performance.now());
  // Ctrl+C ferma il comando, non questo script: l'orologio si rimette comunque.
  process.on('SIGINT', () => {});
  process.on('SIGTERM', () => {});
  const falliti = [];
  for (const momento of argomenti.momenti) {
    console.log(`\n=== ${momento} ===`);
    let esito;
    try {
      impostaOrologio(Date.parse(momento));
      esito = spawnSync(programma, resto, { stdio: 'inherit' });
    } finally {
      rimetti();
    }
    if (esito.status !== 0) falliti.push(momento);
    if (esito.signal) break; // interrotto a mano: non si passa alla data dopo
  }
  if (falliti.length === 0) return 0;
  console.error(`\nFallito con l'orologio a: ${falliti.join(', ')}`);
  return 1;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { leggiArgomenti, MOMENTI };
