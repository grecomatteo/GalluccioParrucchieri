#!/usr/bin/env node
// Il giro della guida (docs/guida/prova-tappa-6.md) fatto da solo, in un browser vero, con un
// database vero e separato. Uso: npm run giro
//   --solo 25,26   solo queste righe (con quelle dello stesso percorso)
//   --pronto       riusa backend e sito già accesi dall'ultimo giro con --tieni
//   --tieni        alla fine lascia acceso il backend
// Alla fine scrive l'esito, riga per riga, in prove-locali/giro/esito.md.
'use strict';

const { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const ambiente = require('./giro/ambiente');
const { aiuti, verifica } = require('./giro/aiuti');
const prepara = require('./giro/prepara');

const GUIDA = path.join(__dirname, '..', 'docs', 'guida', 'prova-tappa-6.md');
/** Le righe che restano a una persona, con il motivo. */
const A_MANO = {
  37: "serve la tastiera vera dell'iPhone",
  38: "serve l'app su un telefono in modalità aereo",
  39: "serve il testo di sistema dell'iPhone",
};
const INSIEME = 5;

/** Le righe della guida: numero e cosa si fa. */
function righeDellaGuida(testo) {
  const righe = [...testo.matchAll(/^\| (\d+) +\| (.+?) +\| .+\|$/gm)];
  return new Map(righe.map(([, n, cosa]) => [Number(n), cosa]));
}

function rapporto(guida, esiti) {
  const voci = [...guida].map(([n, cosa]) => {
    if (A_MANO[n]) return `| ${n} | ${cosa} | a mano | ${A_MANO[n]} |`;
    const e = esiti.get(n) ?? { stato: 'non provata', nota: '' };
    const nota = e.nota.replace(/\s+/g, ' ').replace(/\|/g, '/').slice(0, 300);
    return `| ${n} | ${cosa} | ${e.stato} | ${nota} |`;
  });
  return ['| N. | Fai | Esito | Nota |', '| --- | --- | --- | --- |', ...voci, ''].join('\n');
}

async function main(argomenti) {
  const pronto = argomenti.includes('--pronto');
  const tieni = argomenti.includes('--tieni') || pronto;
  const solo = argomenti.includes('--solo')
    ? argomenti[argomenti.indexOf('--solo') + 1].split(',').map(Number)
    : null;
  const guida = righeDellaGuida(readFileSync(GUIDA, 'utf8'));
  const memoria = path.join(ambiente.CARTELLA, 'stato.json');
  const sito = path.join(ambiente.CARTELLA, 'sito');
  const schermate = path.join(ambiente.CARTELLA, 'schermate');
  const uscita = path.join(ambiente.CARTELLA, 'esito.md');
  rmSync(schermate, { recursive: true, force: true });
  // Un giro che non parte non deve lasciare in vista l'esito buono di quello prima.
  rmSync(uscita, { force: true });
  mkdirSync(schermate, { recursive: true });

  const { chromium } = require('playwright');
  const esiti = new Map();
  let server, postino, browser, acceso;
  const chiudi = async () => {
    const passi = [() => browser?.close(), () => postino?.kill(), () => server?.close()];
    if (acceso && !tieni) {
      passi.push(
        () => ambiente.spegniBackend(),
        () => rmSync(memoria, { force: true }),
      );
    }
    acceso = false;
    // Uno che non riesce non ferma gli altri.
    for (const passo of passi) {
      try {
        await passo();
      } catch (errore) {
        console.error(`Chiusura: ${errore.message}`);
      }
    }
  };
  for (const segnale of ['SIGINT', 'SIGTERM']) {
    process.once(segnale, () => void chiudi().then(() => process.exit(130)));
  }
  try {
    let stato;
    if (pronto && existsSync(memoria)) stato = JSON.parse(readFileSync(memoria, 'utf8'));
    else {
      console.log('Accendo il database del giro e compilo il sito…');
      acceso = true;
      stato = ambiente.accendiBackend();
      ambiente.compilaSito(stato);
      writeFileSync(memoria, JSON.stringify(stato));
    }
    server = await ambiente.serviSito(sito);
    postino = ambiente.accendiPostino();
    browser = await chromium.launch();
    const h = aiuti(browser, stato);
    await prepara(h, stato);
    const percorsi = ['salone', 'cliente', 'guasti'].flatMap((f) => require(`./giro/${f}`)(h));
    const coda = percorsi.map((percorso) => async () => {
      const pagine = [];
      const seguito = { rotta: null };
      const provate = [...String(percorso).matchAll(/riga\((\d+),/g)].map((m) => Number(m[1]));
      if (solo && !provate.some((n) => solo.includes(n))) return;
      const riga = async (n, prova) => {
        if (seguito.rotta) {
          esiti.set(n, { stato: 'non provata', nota: `si è fermata la riga ${seguito.rotta}` });
          return;
        }
        const inizio = Date.now();
        try {
          await prova();
          const errori = pagine.flatMap((p) => p.errori.splice(0));
          verifica(errori.length === 0, `nessun errore nella pagina (${errori.join('; ')})`);
          await h.fotografaUltima(pagine, `riga-${n}`);
          esiti.set(n, {
            stato: 'a posto',
            nota: `${((Date.now() - inizio) / 1000).toFixed(1)} s`,
          });
        } catch (errore) {
          seguito.rotta = n;
          esiti.set(n, { stato: 'NON VA', nota: errore.message.split('\n').slice(0, 3).join(' ') });
          await h.fotografa(pagine, `riga-${n}`);
        }
        console.log(`${n}: ${esiti.get(n).stato} · ${esiti.get(n).nota}`);
      };
      await h
        .conPagine(pagine, () => percorso(riga))
        .catch((errore) => {
          for (const n of provate) {
            if (!esiti.has(n)) esiti.set(n, { stato: 'NON VA', nota: errore.message });
          }
        });
      await Promise.all(pagine.map((p) => p.context().close()));
    });
    await Promise.all(
      Array.from({ length: INSIEME }, async () => {
        while (coda.length > 0) await coda.shift()();
      }),
    );
  } finally {
    await chiudi();
  }

  const testo = rapporto(guida, esiti);
  writeFileSync(uscita, testo);
  const attese = [...guida.keys()].filter((n) => !A_MANO[n] && (!solo || solo.includes(n)));
  const rotte = attese.filter((n) => esiti.get(n)?.stato !== 'a posto');
  console.log(`\n${attese.length - rotte.length} su ${attese.length} a posto.`);
  if (rotte.length > 0) console.log(`Da guardare: ${rotte.join(', ')} (prove-locali/giro)`);
  return rotte.length > 0 ? 1 : 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (esito) => process.exit(esito),
    (errore) => {
      console.error(errore.message);
      process.exit(1);
    },
  );
}

module.exports = { A_MANO, rapporto, righeDellaGuida };
