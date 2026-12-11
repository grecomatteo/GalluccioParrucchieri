#!/usr/bin/env node
// Rilancia un comando solo quando fallisce per un problema d'infrastruttura (rete, registro delle
// immagini Docker, porte del runner), mai per un errore vero: un test, una migrazione con un errore
// SQL o un controllo che non passa falliscono subito, al primo tentativo.
//
// Uso: node scripts/riprova-infra.js [--tentativi N] [--pulizia "<comando>"] -- <comando> [argomenti]
//   --tentativi  quanti tentativi in tutto (predefinito 3)
//   --pulizia    comando da lanciare prima di ogni nuovo tentativo (es. fermare Supabase)
// Il comando gira senza shell; l'uscita è mostrata subito e letta per riconoscere la causa.
'use strict';

const { spawn, spawnSync } = require('node:child_process');

// Segni di un problema dell'ambiente, non del codice. Ogni voce viene da un errore visto davvero
// in CI o dalla documentazione dello strumento (docs/guida/controlli-automatici.md).
const SEGNI_INFRASTRUTTURA = [
  /address already in use/i, // porta del runner già presa (avvio di Supabase, 11/12/2026)
  /rate exceeded|toomanyrequests|too many requests/i, // registro delle immagini (public.ecr.aws)
  /failed to pull|error pulling image|manifest unknown: .*timeout/i,
  /TLS handshake timeout|i\/o timeout|context deadline exceeded/i,
  /connection reset by peer|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|socket hang up/i,
  /\b50[234]\b.*(gateway|unavailable|timeout)|(gateway|unavailable).*\b50[234]\b/i,
  /network (is )?unreachable|getaddrinfo|no such host|failed to do request/i,
];

// Segni di un errore vero: anche se nell'uscita compare un segno d'infrastruttura, questi vincono.
const SEGNI_ERRORE_VERO = [
  /SQLSTATE/, // migrazione o SQL sbagliato
  /^\s*(not ok|# Failed test)/m, // test pgTAP
  /\bFAIL\b.*\.test\./, // test Jest
];

function problemaDiInfrastruttura(uscita) {
  if (SEGNI_ERRORE_VERO.some((segno) => segno.test(uscita))) return false;
  return SEGNI_INFRASTRUTTURA.some((segno) => segno.test(uscita));
}

function leggiArgomenti(argv) {
  const separatore = argv.indexOf('--');
  if (separatore === -1 || separatore === argv.length - 1) return null;
  const opzioni = argv.slice(0, separatore);
  const comando = argv.slice(separatore + 1);
  let tentativi = 3;
  let pulizia = null;
  for (let i = 0; i < opzioni.length; i += 1) {
    if (opzioni[i] === '--tentativi') tentativi = Number(opzioni[++i]);
    else if (opzioni[i] === '--pulizia') pulizia = opzioni[++i];
    else return null;
  }
  if (!Number.isInteger(tentativi) || tentativi < 1 || tentativi > 5) return null;
  return { tentativi, pulizia, comando };
}

function lancia([programma, ...argomenti]) {
  return new Promise((risolvi) => {
    let uscita = '';
    const figlio = spawn(programma, argomenti, {
      stdio: ['inherit', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    figlio.stdout.on('data', (pezzo) => {
      process.stdout.write(pezzo);
      uscita += pezzo;
    });
    figlio.stderr.on('data', (pezzo) => {
      process.stderr.write(pezzo);
      uscita += pezzo;
    });
    figlio.on('error', (errore) => risolvi({ codice: 1, uscita: String(errore) }));
    figlio.on('close', (codice) => risolvi({ codice: codice ?? 1, uscita }));
  });
}

const aspetta = (ms) => new Promise((risolvi) => setTimeout(risolvi, ms));

async function main(argv) {
  const argomenti = leggiArgomenti(argv);
  if (!argomenti) {
    console.error(
      'Uso: riprova-infra.js [--tentativi 1-5] [--pulizia "<comando>"] -- <comando> [argomenti]',
    );
    return 2;
  }
  const { tentativi, pulizia, comando } = argomenti;
  for (let tentativo = 1; ; tentativo += 1) {
    const { codice, uscita } = await lancia(comando);
    if (codice === 0) return 0;
    if (tentativo >= tentativi || !problemaDiInfrastruttura(uscita)) return codice;
    const attesa = 15_000 * tentativo;
    // Annotazione visibile nel riepilogo dell'esecuzione su GitHub.
    console.log(
      `::warning title=Problema d'infrastruttura::tentativo ${tentativo} di ${tentativi} fallito per ` +
        `rete, registro o porte del runner; riprovo tra ${attesa / 1000} s`,
    );
    if (pulizia) spawnSync(pulizia, { shell: true, stdio: 'inherit' });
    await aspetta(attesa);
  }
}

if (require.main === module) main(process.argv.slice(2)).then((codice) => process.exit(codice));

module.exports = { problemaDiInfrastruttura, leggiArgomenti };
