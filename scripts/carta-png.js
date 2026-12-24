#!/usr/bin/env node
/*
 * Genera le immagini della carta fedeltà (assets/carta/): logo nero e forbici dei timbri per il
 * telefono, dove un PNG già pronto si decodifica fuori dal thread dell'interfaccia
 * (docs/adr/0004-animazioni-dell-apertura.md), e la sfumatura del riflesso, usata anche dal sito.
 * Densità 3 sulla carta larga (420): nitido sul telefono, dove la carta è più piccola.
 * Uso: node scripts/carta-png.js (dopo `npm run logo` se cambia il disegno). Serve Chromium di Playwright:
 * npx playwright install chromium
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const radice = path.resolve(__dirname, '..');
const leggi = (file) => fs.readFileSync(path.join(radice, file), 'utf8');
const token = JSON.parse(leggi('design/tokens.json'));
const cartella = path.join(radice, 'assets/carta');

const carta = token['carta-fedelta'];
const K = (3 * carta.larga.larghezza) / carta.larghezza;

const oro = token.colore.oro.valore;
const nero = token.colore['su-oro'].valore;

const logo = leggi(token.logo['su-oro']);
const riquadroLogo = /viewBox="([^"]+)"/.exec(logo)[1];
const dentroLogo = logo
  .slice(logo.indexOf('>', logo.indexOf('<svg')) + 1, logo.indexOf('</svg>'))
  .replaceAll('#000000', nero);
const [, , largoLogo, altoLogo] = riquadroLogo.split(/\s+/).map(Number);

const forbici = /'bold',[\s\S]*?d="([^"]+)"/.exec(
  leggi('node_modules/phosphor-react-native/src/defs/Scissors.tsx'),
)[1];

const larghezzaLogo = Math.round(token.logo['carta-fedelta'].larghezza * K);
const misuraForbici = Math.round((carta.timbro / 2) * K);

const pezzi = [
  {
    nome: 'logo-nero',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${larghezzaLogo}" height="${Math.round((larghezzaLogo * altoLogo) / largoLogo)}" viewBox="${riquadroLogo}" fill="${nero}">${dentroLogo}</svg>`,
  },
  {
    nome: 'forbici',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${misuraForbici}" height="${misuraForbici}" viewBox="0 0 256 256"><path fill="${oro}" d="${forbici}"/></svg>`,
  },
  {
    // Si allunga in altezza quanto serve: basta una striscia.
    nome: 'riflesso',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${carta.riflesso.larghezza}" height="4"><defs><linearGradient id="r"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="4" fill="url(#r)"/></svg>`,
  },
];

async function genera() {
  const { chromium } = require('playwright');
  fs.mkdirSync(cartella, { recursive: true });
  const browser = await chromium.launch();
  const pagina = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { nome, svg } of pezzi) {
    await pagina.setContent(
      `<style>body{margin:0;background:transparent}svg{display:block}</style>${svg}`,
    );
    await pagina
      .locator('svg')
      .first()
      .screenshot({ path: path.join(cartella, `${nome}.png`), omitBackground: true });
  }
  await browser.close();
  console.log(`${pezzi.length} immagini in assets/carta/`);
}

genera().catch((errore) => {
  console.error(errore);
  process.exit(1);
});
