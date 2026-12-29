#!/usr/bin/env node
// Una macchina di GitHub ogni tanto è circa dieci volte più lenta delle altre: le schermate, che di
// solito finiscono in 8-15 minuti, non ci stanno più e il job scade senza dire niente sul codice
// (27 e 28/12/2026). Si vede già dalla preparazione (Node, npm ci, Chromium): in 630 job sta tra 20 e
// 90 secondi, una volta sola 179, e nei due job scaduti 306 e 309. Oltre la soglia il gruppo passa a
// un'altra macchina (job `schermate-riserva` di ci.yml), che lo prova per intero.
//
// Uso: node scripts/macchina-lenta.js <inizio in secondi> <true|false: può passare la mano?>
// Scrive "lenta=true" o "lenta=false", nel formato di GITHUB_OUTPUT.
'use strict';

const SOGLIA_SECONDI = 240;

function macchinaLenta({ inizio, adesso, puoPassare }) {
  const secondi = adesso - inizio;
  if (!Number.isInteger(inizio) || inizio <= 0 || secondi < 0)
    throw new Error(`Inizio della preparazione non valido: ${inizio}`);
  return puoPassare && secondi > SOGLIA_SECONDI;
}

if (require.main === module) {
  const inizio = Number(process.argv[2]);
  const adesso = Math.floor(Date.now() / 1000);
  const lenta = macchinaLenta({ inizio, adesso, puoPassare: process.argv[3] === 'true' });
  console.error(`Preparazione in ${adesso - inizio} s (soglia ${SOGLIA_SECONDI} s).`);
  if (lenta)
    console.error(
      "::warning title=Macchina di GitHub troppo lenta::questo gruppo di schermate passa a un'altra macchina",
    );
  console.log(`lenta=${lenta}`);
}

module.exports = { macchinaLenta, SOGLIA_SECONDI };
