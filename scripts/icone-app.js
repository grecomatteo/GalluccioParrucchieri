#!/usr/bin/env node
/*
 * Genera icona dell'app, icona adattiva Android, favicon e anteprima per i social dal logo (decisione T1-04:
 * logo completo su nero, dentro la zona sicura dell'icona adattiva).
 * Colori da design/tokens.json, disegno da design/logo/galluccio-oro-piatto.svg.
 * Uso: npm run icone. Playwright non è tra le dipendenze (serve solo qui):
 *   npx playwright install chromium   (una volta: Playwright è tra le dipendenze di sviluppo)
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// La radice della repo è la cartella sopra quella dello script, da qualunque cartella lo si lanci.
const radice = path.resolve(path.dirname(process.argv[1]), '..');
const token = JSON.parse(fs.readFileSync(path.join(radice, 'design/tokens.json'), 'utf8'));
const svg = fs
  .readFileSync(path.join(radice, 'design/logo/galluccio-oro-piatto.svg'), 'utf8')
  .replace(/<\?xml[^>]*>/, '')
  .replace(/<title[^>]*>[\s\S]*?<\/title>/, '');

const ORO = token.colore.oro.valore;
const NERO = token.colore['sfondo-profondo'].valore;
const BIANCO = '#FFFFFF'; // l'icona monocroma la colora il sistema: conta solo la forma
const [LARGHEZZA, ALTEZZA] = token.logo.proporzione.split(':').map(Number);

// Android ritaglia l'icona adattiva in forme diverse: è sicuro solo il cerchio centrale di
// 66 dp su 108 (61%). Il logo ci sta con la sua diagonale, più un piccolo margine.
const ZONA_SICURA = 66 / 108;
const DIAGONALE = Math.hypot(1, ALTEZZA / LARGHEZZA);
const LARGHEZZA_SICURA = (ZONA_SICURA * 0.97) / DIAGONALE;

const icone = [
  // iOS e icona generica: quadrato pieno, senza trasparenza (App Store la rifiuta). Largo 74%:
  // attorno resta libero un quarto dell'altezza del logo, come chiede DESIGN.md.
  { file: 'assets/images/icon.png', lato: 1024, fondo: NERO, colore: ORO, larghezza: 0.74 },
  {
    file: 'assets/images/android-icon-foreground.png',
    lato: 1024,
    fondo: null,
    colore: ORO,
    larghezza: LARGHEZZA_SICURA,
  },
  {
    file: 'assets/images/android-icon-monochrome.png',
    lato: 1024,
    fondo: null,
    colore: BIANCO,
    larghezza: LARGHEZZA_SICURA,
  },
  // Favicon: le schede del browser non ritagliano, vale solo lo spazio libero attorno al logo.
  { file: 'assets/images/favicon.png', lato: 196, fondo: NERO, colore: ORO, larghezza: 0.74 },
  // Anteprima per i social della pagina pubblica (SW-02): 1200 × 630 con il logo su `sfondo`.
  // Sta in public/, che il sito pubblica così com'è all'indirizzo /anteprima-social.png.
  {
    file: 'public/anteprima-social.png',
    lato: 1200,
    altezza: 630,
    fondo: token.colore.sfondo.valore,
    colore: ORO,
    larghezza: 0.36,
  },
];

async function principale() {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('Manca Playwright: lancia npm ci, poi una volta npx playwright install chromium');
    process.exit(1);
  }
  const browser = await chromium.launch();
  for (const icona of icone) {
    const altezza = icona.altezza ?? icona.lato;
    const pagina = await browser.newPage({ viewport: { width: icona.lato, height: altezza } });
    const larghezza = Math.round(icona.lato * icona.larghezza);
    const disegno = svg.replace(/fill="#[0-9A-Fa-f]{6}"/, `fill="${icona.colore}"`);
    await pagina.setContent(
      `<!DOCTYPE html><html><body style="margin:0;width:${icona.lato}px;height:${altezza}px;display:flex;align-items:center;justify-content:center;background:${icona.fondo ?? 'transparent'}"><div style="width:${larghezza}px;line-height:0">${disegno.replace('<svg ', '<svg style="width:100%;height:auto" ')}</div></body></html>`,
    );
    await pagina.screenshot({
      path: path.join(radice, icona.file),
      omitBackground: icona.fondo === null,
    });
    await pagina.close();
    console.log(`Scritto ${icona.file} (${icona.lato} × ${altezza} px, logo largo ${larghezza})`);
  }
  await browser.close();
}

principale().catch((errore) => {
  console.error(errore);
  process.exit(1);
});
