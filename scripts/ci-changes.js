#!/usr/bin/env node
// Decide se una PR richiede la CI completa o basta quella leggera.
// La CI leggera vale solo se ogni file cambiato è documentazione, design o skill per agenti.
// --no-renames: uno spostamento conta come cancellazione più aggiunta, così un file di codice
// spostato in docs/ fa comunque partire la CI completa.
// Uso in CI: node scripts/ci-changes.js <base-sha> <head-sha>
//   stampa "code=true|false" e "renovate=true|false" (renovate.json modificato)
'use strict';

const { execFileSync } = require('node:child_process');

const LIGHT_PATTERNS = [
  /^docs\/.+\.(md|png|jpe?g|webp|svg|pdf)$/i,
  /^design\/.+\.(md|png|jpe?g|webp|gif|svg|pdf|pen|fig|riv|lottie|json|mp4|mov)$/i,
  /^\.claude\/skills\//,
  /^[^/]+\.md$/,
];

// File di design/ che entrano nell'app: i token li legge il tema, dal logo si genera il componente.
const APP_DESIGN_PATTERNS = [/^design\/tokens\.json$/, /^design\/logo\//];

function isLight(file) {
  if (APP_DESIGN_PATTERNS.some((pattern) => pattern.test(file))) return false;
  return LIGHT_PATTERNS.some((pattern) => pattern.test(file));
}

function needsFullCi(files) {
  if (files.length === 0) return true;
  return files.some((file) => !isLight(file));
}

function main([base, head]) {
  if (!base || !head) {
    console.error('Uso: ci-changes.js <base-sha> <head-sha>');
    return 2;
  }
  const output = execFileSync('git', ['diff', '--name-only', '--no-renames', `${base}...${head}`], {
    encoding: 'utf8',
  });
  const files = output.split('\n').filter(Boolean);
  console.log(`code=${needsFullCi(files)}`);
  console.log(`renovate=${files.includes('renovate.json')}`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { needsFullCi };
