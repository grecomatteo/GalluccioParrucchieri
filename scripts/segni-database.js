// Ricorda quali prove con il database sono già passate, per non ripeterle a ogni push: rifarle
// costa più di dieci minuti anche quando il commit nuovo cambia solo un testo o una schermata.
// Lo usano l'hook pre-push e `node scripts/controllo-push.js database` (scripts/controllo-push.js).
//
// Una prova si salta solo se è passata con la stessa impronta, fatta di:
//   - il contenuto dei file che quella prova guarda, com'è nella cartella (anche non nel commit);
//   - il database locale di adesso: quale contenitore, quando è partito e le migrazioni applicate
//     davvero, con il loro testo. Un riavvio o un `npm run db:reset` fa rifare le prove.
// Non si vede una funzione cambiata a mano con psql: lo schema si cambia solo con le migrazioni.
// Nel dubbio (impronta che non si può calcolare, segni illeggibili) la prova si fa.
// I segni stanno nella cartella .git: non si condividono e la CI non li usa, rifà sempre tutto.
'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');

const DIPENDENZE = ['package.json', 'package-lock.json'];

/**
 * Impronta dei file che contano (`riguarda`) e del database locale; null se questo non si conosce.
 * `leggi(file)` dà il contenuto, o null se il file non c'è più.
 */
function impronta({ file, riguarda, leggi, database }) {
  if (!database) return null;
  const hash = createHash('sha256').update(`database\0${database}\0`);
  const scelti = file.filter((f) => riguarda(f) || DIPENDENZE.includes(f));
  for (const nome of [...new Set(scelti)].sort()) {
    const contenuto = leggi(nome);
    if (contenuto === null) continue;
    hash.update(`${nome}\0${contenuto.length}\0`).update(contenuto);
  }
  return hash.digest('hex');
}

/** I segni salvati in `percorso`: un'impronta per ogni prova. */
function segni(percorso) {
  const tutti = () => {
    try {
      return JSON.parse(fs.readFileSync(percorso, 'utf8')) ?? {};
    } catch {
      return {};
    }
  };
  return {
    passata: (prova, valore) => valore !== null && tutti()[prova] === valore,
    segna(prova, valore) {
      if (valore !== null)
        fs.writeFileSync(percorso, `${JSON.stringify({ ...tutti(), [prova]: valore })}\n`);
    },
  };
}

/**
 * Lancia la prova se non è già passata. L'impronta si prende prima: se durante la prova qualcuno
 * cambia un file o il database, quella di dopo è diversa e il segno non si mette.
 */
function unaVoltaSola({ prova, calcola, registro, lancia, avvisa = console.log }) {
  const prima = calcola();
  if (registro.passata(prova, prima)) {
    avvisa(`\n${prova} è già passata con gli stessi file e lo stesso database: non la ripeto.`);
    return true;
  }
  if (!lancia(prova)) return false;
  if (calcola() === prima) registro.segna(prova, prima);
  return true;
}

module.exports = { impronta, segni, unaVoltaSola };
