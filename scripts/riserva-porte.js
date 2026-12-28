#!/usr/bin/env node
// Tiene libere le porte del Supabase locale (54320-54329) su una macchina di GitHub, prima di avviarlo.
//
// Quelle porte cadono tra quelle che Linux dà a caso alle connessioni in uscita. Riservarle evita che
// le prenda una connessione nuova, ma non libera quella che una connessione già aperta tiene (per
// esempio dell'agente di GitHub, che resta collegato per tutto il job): il 26/12/2026 la 54322 era
// occupata così e tre avvii su tre sono falliti. Quindi, dopo averle riservate, si chiudono le
// connessioni che ne usano una (chi le aveva si ricollega, da un'altra porta) e si controlla che siano
// libere davvero. Un programma in ascolto non si tocca: è un errore da capire, e il job si ferma qui
// dicendo chi è.
//
// Solo per la CI: su un computer con Supabase acceso chiuderebbe le sue connessioni.
'use strict';

const { spawnSync } = require('node:child_process');
const net = require('node:net');

const PRIMA = 54320;
const ULTIMA = 54329;
const FILTRO = `( sport >= :${PRIMA} and sport <= :${ULTIMA} )`;

function comando(programma, ...argomenti) {
  const { status, stdout, stderr, error } = spawnSync('sudo', [programma, ...argomenti], {
    encoding: 'utf8',
  });
  if (error || status !== 0)
    throw new Error(`${programma} non riuscito: ${error?.message ?? stderr.trim()}`);
  return stdout.trim();
}

/** Prova ad ascoltare su una porta come farà Docker: `true` se è libera. */
function libera(porta) {
  return new Promise((risolvi) => {
    const server = net.createServer();
    server.once('error', () => risolvi(false));
    server.listen({ port: porta, host: '0.0.0.0', exclusive: true }, () =>
      server.close(() => risolvi(true)),
    );
  });
}

/** Le porte occupate da `prima` a `ultima`. */
async function occupate(prima = PRIMA, ultima = ULTIMA) {
  const porte = Array.from({ length: ultima - prima + 1 }, (_, i) => prima + i);
  const esiti = await Promise.all(porte.map(libera));
  return porte.filter((_, i) => !esiti[i]);
}

async function main() {
  if (process.env.GITHUB_ACTIONS !== 'true') {
    console.error('riserva-porte.js serve solo alle macchine della CI.');
    return 2;
  }
  console.log(comando('sysctl', '-w', `net.ipv4.ip_local_reserved_ports=${PRIMA}-${ULTIMA}`));
  const prese = await occupate();
  if (prese.length === 0) return 0;
  console.log(`Porte già occupate: ${prese.join(', ')}. Chiudo le connessioni che le tengono:`);
  console.log(comando('ss', '-Ktnp', 'state', 'connected', FILTRO));
  const ancora = await occupate();
  if (ancora.length === 0) return 0;
  console.error(`::error title=Porte occupate::ancora occupate: ${ancora.join(', ')}`);
  console.error(comando('ss', '-tanp', FILTRO));
  return 1;
}

if (require.main === module)
  main().then(
    (codice) => process.exit(codice),
    (errore) => {
      console.error(errore.message);
      process.exit(1);
    },
  );

module.exports = { occupate };
