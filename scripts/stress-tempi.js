// Misure dei tempi nelle prove di robustezza (scripts/stress-*.js).
//
// Ogni misura lancia la query prima a vuoto (riscaldamento: piani e cataloghi in cache, come in
// esercizio) e poi la cronometra più volte nella stessa sessione; conta la mediana, così un
// picco del runner non decide l'esito. Le soglie sono quelle della specifica sul database locale;
// in CI (variabile CI) valgono il doppio, perché i runner condivisi vanno anche a metà velocità
// da un lancio all'altro. Un peggioramento vero (piano sbagliato, indice perso) resta ben sopra.
'use strict';

const MARGINE_CI = 2;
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

module.exports = { copioneTempi, tempiDa, mediana, soglia, MARGINE_CI };
