// Misure dei tempi nelle prove di robustezza (scripts/stress-*.js).
//
// Ogni misura lancia la query prima a vuoto (riscaldamento: piani e cataloghi in cache, come in
// esercizio) e poi la cronometra più volte nella stessa sessione; conta la mediana, così un
// picco del runner non decide l'esito. Se la mediana è oltre la soglia, la misura si rifà da capo
// dopo una pausa, fino a TENTATIVI volte, e conta la migliore: un momento in cui il computer fa
// altro passa, una query lenta davvero è lenta tutte le volte e ferma. Le soglie sono quelle della specifica sul database locale;
// in CI (variabile CI) valgono il doppio, perché i runner condivisi vanno anche a metà velocità
// da un lancio all'altro. Un peggioramento vero (piano sbagliato, indice perso) resta ben sopra.
'use strict';

const MARGINE_CI = 2;
const TENTATIVI = 3;
const PAUSA_MS = 3000;
const PREFISSO = 'tempo_ms:';

/** Copione psql: riscaldamento, poi una riga `tempo_ms:<ms>` per ogni misura. */
function copioneTempi(sql, { volte = 7, riscaldamento = 1 } = {}) {
  if (!Number.isInteger(volte) || volte < 1 || volte % 2 === 0) {
    throw new Error(`le misure devono essere in numero dispari (ricevuto ${volte})`);
  }
  const aVuoto = Array.from({ length: riscaldamento }, () => `${sql} \\g /dev/null`);
  const misure = Array.from(
    { length: volte },
    () => `select clock_timestamp() as t0 \\gset
${sql} \\g /dev/null
select '${PREFISSO}' || round(extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000, 2);`,
  );
  return [...aVuoto, ...misure].join('\n');
}

/** I tempi (in ms) dalle righe stampate dal copione. */
function tempiDa(righe) {
  const tempi = righe
    .filter((riga) => riga.startsWith(PREFISSO))
    .map((riga) => {
      const ms = Number(riga.slice(PREFISSO.length));
      if (!Number.isFinite(ms)) throw new Error(`tempo non valido: ${riga}`);
      return ms;
    });
  if (tempi.length === 0) throw new Error('nessun tempo nelle righe della misura');
  return tempi;
}

function mediana(numeri) {
  const ordinati = [...numeri].sort((a, b) => a - b);
  return ordinati[Math.floor(ordinati.length / 2)];
}

/** La soglia della specifica, con il margine dei runner in CI. */
const soglia = (ms, env = process.env) => (env.CI ? ms * MARGINE_CI : ms);

/** Ferma lo script: `query` di stress-db.js è sincrona, quindi lo sono anche le misure. */
const fermati = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Misura un tempo e dice se sta sotto il limite (in ms, escluso). `misura` restituisce i ms già
 * riassunti (di solito la mediana) e deve poter ripartire: se il primo tempo è oltre il limite si
 * rilancia dopo una pausa, al massimo TENTATIVI volte in tutto.
 * Restituisce { ok, ms, dettaglio }: `ms` è il tempo migliore, `dettaglio` elenca tutti i tentativi.
 */
function misuraEntro(limite, misura, { pausa = fermati } = {}) {
  if (!(limite > 0)) throw new Error(`limite non valido: ${limite}`);
  const tempi = [];
  do {
    if (tempi.length > 0) pausa(PAUSA_MS * tempi.length);
    const ms = misura();
    if (typeof ms !== 'number' || Number.isNaN(ms)) throw new Error(`tempo non valido: ${ms}`);
    tempi.push(ms);
  } while (tempi.at(-1) >= limite && tempi.length < TENTATIVI);
  const ms = Math.min(...tempi);
  const elenco = tempi.map((t) => `${t} ms`).join(', poi ');
  const dettaglio = `${elenco}, soglia ${limite} ms`;
  if (tempi.length > 1) console.log(`     misura ripetuta: ${dettaglio}`);
  return { ok: ms < limite, ms, dettaglio };
}

module.exports = {
  copioneTempi,
  tempiDa,
  mediana,
  soglia,
  misuraEntro,
  MARGINE_CI,
  TENTATIVI,
};
