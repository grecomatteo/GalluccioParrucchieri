#!/usr/bin/env node
/*
 * Genera i dati del logo per l'app da design/logo/galluccio-oro-piatto.svg.
 * Per ogni gruppo (elementi-1…6) tiene i tracciati e il loro riquadro
 * (React Native SVG non ha transform-box: i perni si calcolano qui).
 * Uso: npm run logo (scrive) · node scripts/logo-svg.js --controlla
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// La radice della repo è la cartella sopra quella dello script, da qualunque cartella lo si lanci.
const radice = path.resolve(path.dirname(process.argv[1]), '..');
const sorgente = path.join(radice, 'design/logo/galluccio-oro-piatto.svg');
const destinazione = path.join(radice, 'src/components/logo/logo-dati.ts');

function estremiCubica(p0, p1, p2, p3) {
  // Valori di t in (0,1) dove la derivata della cubica si annulla.
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const ts = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) ts.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const r = Math.sqrt(disc);
      ts.push((-b + r) / (2 * a), (-b - r) / (2 * a));
    }
  }
  return ts
    .filter((t) => t > 0 && t < 1)
    .map((t) => {
      const u = 1 - t;
      return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
    });
}

function riquadro(d) {
  const token = d.match(/[MCLZ]|-?\d*\.?\d+(?:e-?\d+)?/gi);
  let i = 0;
  let x = 0;
  let y = 0;
  let inizioX = 0;
  let inizioY = 0;
  const xs = [];
  const ys = [];
  const num = () => Number(token[i++]);
  let comando = '';
  while (i < token.length) {
    if (/[A-Za-z]/.test(token[i])) comando = token[i++];
    if (comando === 'M') {
      x = num();
      y = num();
      inizioX = x;
      inizioY = y;
      xs.push(x);
      ys.push(y);
      comando = 'L';
    } else if (comando === 'L') {
      x = num();
      y = num();
      xs.push(x);
      ys.push(y);
    } else if (comando === 'C') {
      const [x1, y1, x2, y2, x3, y3] = [num(), num(), num(), num(), num(), num()];
      xs.push(x3, ...estremiCubica(x, x1, x2, x3));
      ys.push(y3, ...estremiCubica(y, y1, y2, y3));
      x = x3;
      y = y3;
    } else if (comando === 'Z') {
      x = inizioX;
      y = inizioY;
    } else {
      throw new Error(`Comando SVG non gestito: ${comando}`);
    }
  }
  const r = (v) => Math.round(v * 100) / 100;
  return {
    x: r(Math.min(...xs)),
    y: r(Math.min(...ys)),
    larghezza: r(Math.max(...xs) - Math.min(...xs)),
    altezza: r(Math.max(...ys) - Math.min(...ys)),
  };
}

function genera() {
  const svg = fs.readFileSync(sorgente, 'utf8');
  const [, larghezza, altezza] = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  const gruppi = {};
  for (const m of svg.matchAll(/<g id="(elementi-\d)"[^>]*>([\s\S]*?)<\/g>/g)) {
    gruppi[m[1]] = [...m[2].matchAll(/ d="([^"]*)"/g)].map(([, d]) => ({
      d,
      riquadro: riquadro(d),
    }));
  }
  const corpo = JSON.stringify(
    { larghezza: Number(larghezza), altezza: Number(altezza), gruppi },
    null,
    2,
  );
  return `// File generato da scripts/logo-svg.js da design/logo/galluccio-oro-piatto.svg: non modificarlo a mano.\n// Per ogni gruppo del logo: i tracciati e il loro riquadro nelle coordinate del viewBox, da cui\n// l'apertura calcola i perni delle rotazioni (React Native SVG non ha transform-box).\n\nexport const datiLogo = ${corpo} as const;\n`;
}

// Stesso formato di Prettier, così l'hook di commit non cambia il file generato.
async function principale() {
  const prettier = require('prettier');
  const opzioni = (await prettier.resolveConfig(destinazione)) ?? {};
  const testo = await prettier.format(genera(), { ...opzioni, parser: 'typescript' });
  if (process.argv.includes('--controlla')) {
    const attuale = fs.existsSync(destinazione) ? fs.readFileSync(destinazione, 'utf8') : '';
    if (attuale !== testo) {
      console.error(
        'src/components/logo/logo-dati.ts non è allineato al logo: lancia npm run logo',
      );
      process.exit(1);
    }
    console.log('Logo allineato al file SVG');
  } else {
    fs.mkdirSync(path.dirname(destinazione), { recursive: true });
    fs.writeFileSync(destinazione, testo);
    console.log(`Scritto ${path.relative(radice, destinazione)}`);
  }
}

principale().catch((errore) => {
  console.error(errore);
  process.exit(1);
});
