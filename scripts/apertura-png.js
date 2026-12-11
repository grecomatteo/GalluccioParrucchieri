#!/usr/bin/env node
/*
 * Genera le immagini dei pezzi del logo per l'apertura sul telefono (assets/apertura/) e il modulo che
 * le elenca (src/components/apertura/immagini.ts). Sul telefono un disegno SVG si rasterizza sul
 * thread dell'interfaccia al primo fotogramma; un PNG già pronto si decodifica fuori e costa poco:
 * l'apertura parte prima (docs/adr/0004-animazioni-dell-apertura.md). Il sito usa ancora i tracciati.
 * Ogni pezzo è un tracciato dei gruppi 1–5 di logo-dati.ts, più "L.G. Hair Style" intero (gruppo 6)
 * e il logo intero nel colore del riflesso. Scala 3×: nitido fino agli schermi a densità 3.
 * Uso: npm run apertura (dopo `npm run logo` se cambia il disegno). Playwright non è tra le
 * dipendenze: npm i --no-save playwright@1.63.0 && npx playwright install chromium
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const radice = path.resolve(path.dirname(process.argv[1]), '..');
const token = JSON.parse(fs.readFileSync(path.join(radice, 'design/tokens.json'), 'utf8'));
const testoDati = fs.readFileSync(path.join(radice, 'src/components/logo/logo-dati.ts'), 'utf8');
// logo-dati.ts è generato da noi (scripts/logo-svg.js): un oggetto letterale, senza codice.
const datiLogo = new Function(
  `return ${testoDati.slice(testoDati.indexOf('{'), testoDati.lastIndexOf('}') + 1)}`,
)();

const ORO = token.colore.oro.valore;
const RIFLESSO = token.movimento.apertura.riflesso.colore;
const LARGHEZZA_APERTURA = token.logo.apertura.larghezza;
/** Margine attorno a ogni pezzo, in unità del disegno: deve valere quanto MARGINE in logo-animato. */
const MARGINE = 3;
const DENSITA = 3;
const SCALA = (DENSITA * LARGHEZZA_APERTURA) / datiLogo.larghezza;

function scatola(parti) {
  const x0 = Math.min(...parti.map((p) => p.riquadro.x)) - MARGINE;
  const y0 = Math.min(...parti.map((p) => p.riquadro.y)) - MARGINE;
  const x1 = Math.max(...parti.map((p) => p.riquadro.x + p.riquadro.larghezza)) + MARGINE;
  const y1 = Math.max(...parti.map((p) => p.riquadro.y + p.riquadro.altezza)) + MARGINE;
  return { x0, y0, l: x1 - x0, a: y1 - y0 };
}

const pezzi = [];
for (const gruppo of ['elementi-1', 'elementi-2', 'elementi-3', 'elementi-4', 'elementi-5']) {
  datiLogo.gruppi[gruppo].forEach((parte, i) => {
    pezzi.push({ nome: `${gruppo}-${i}`, gruppo, indice: i, parti: [parte], colore: ORO });
  });
}
pezzi.push({
  nome: 'elementi-6',
  gruppo: 'elementi-6',
  parti: datiLogo.gruppi['elementi-6'],
  colore: ORO,
});
pezzi.push({
  nome: 'riflesso',
  gruppo: 'riflesso',
  parti: Object.values(datiLogo.gruppi).flat(),
  colore: RIFLESSO,
});

function svgDi(pezzo) {
  const { x0, y0, l, a } = scatola(pezzo.parti);
  const larghezza = Math.round(l * SCALA);
  const altezza = Math.round(a * SCALA);
  const tracciati = pezzo.parti.map((p) => `<path d="${p.d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" id="${pezzo.nome}" width="${larghezza}" height="${altezza}" viewBox="${x0} ${y0} ${l} ${a}" style="display:block"><g fill="${pezzo.colore}">${tracciati}</g></svg>`;
}

async function genera() {
  const { chromium } = require('playwright');
  const cartella = path.join(radice, 'assets/apertura');
  fs.rmSync(cartella, { recursive: true, force: true });
  fs.mkdirSync(cartella, { recursive: true });
  const browser = await chromium.launch();
  const pagina = await browser.newPage({ deviceScaleFactor: 1 });
  await pagina.setContent(
    `<html><body style="margin:0;background:transparent">${pezzi.map(svgDi).join('')}</body></html>`,
  );
  for (const pezzo of pezzi) {
    await pagina
      .locator(`[id="${pezzo.nome}"]`)
      .screenshot({ path: path.join(cartella, `${pezzo.nome}.png`), omitBackground: true });
  }
  await browser.close();

  const voce = (nome) => `require('../../../assets/apertura/${nome}.png')`;
  const gruppi = ['elementi-1', 'elementi-2', 'elementi-3', 'elementi-4', 'elementi-5']
    .map(
      (gruppo) =>
        `  '${gruppo}': [${pezzi
          .filter((p) => p.gruppo === gruppo)
          .map((p) => voce(p.nome))
          .join(', ')}],`,
    )
    .join('\n');
  const modulo = `// File generato da scripts/apertura-png.js: non modificarlo a mano (npm run apertura).
// Immagini dei pezzi del logo per l'apertura sul telefono, nello stesso ordine di logo-dati.ts.
import type { ImageSourcePropType } from 'react-native';

export const immaginiApertura: {
  gruppi: Record<'elementi-1' | 'elementi-2' | 'elementi-3' | 'elementi-4' | 'elementi-5', ImageSourcePropType[]>;
  sottotitolo: ImageSourcePropType;
  riflesso: ImageSourcePropType;
} = {
  gruppi: {
${gruppi}
  },
  sottotitolo: ${voce('elementi-6')},
  riflesso: ${voce('riflesso')},
};
`;
  const destinazione = path.join(radice, 'src/components/apertura/immagini.ts');
  const prettier = require('prettier');
  const opzioni = (await prettier.resolveConfig(destinazione)) ?? {};
  fs.writeFileSync(
    destinazione,
    await prettier.format(modulo, { ...opzioni, filepath: destinazione }),
  );
  console.log(`${pezzi.length} immagini in assets/apertura/, modulo in ${destinazione}`);
}

genera().catch((errore) => {
  console.error(errore);
  process.exit(1);
});
