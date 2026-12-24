#!/usr/bin/env node
/*
 * Misura la fluidità della carta fedeltà sul sito, con il processore rallentato (ADR 0004):
 * trascinamento, giro e mouse che passa sopra, sulla carta da sola (/prova-carta). Soglia della specifica
 * della tappa 4: 55 fotogrammi al secondo di media, nessuno oltre 32 ms.
 * Vale solo con il codice di produzione: in sviluppo salta fotogrammi anche la pagina ferma.
 * Uso: npx expo start --web --no-dev --minify --port 8099, con il rimando alla Home tolto a mano da
 * src/app/(sviluppo)/_layout.tsx, poi node scripts/fluidita-carta.js [rallentamento]
 */
'use strict';

const { chromium } = require('playwright');

const indirizzo = process.env.PAGINA ?? 'http://localhost:8099/prova-carta';
const rallentamento = Number(process.argv[2] ?? 4);
const SOGLIA_MEDIA = 55;
const SOGLIA_PEGGIORE = 32;

async function misura(pagina, nome, azione) {
  await pagina.evaluate(() => {
    const tempi = [];
    let prima = null;
    window.__fermaMisura = null;
    const giro = (t) => {
      if (prima !== null) tempi.push(t - prima);
      prima = t;
      if (window.__fermaMisura) window.__fermaMisura(tempi);
      else requestAnimationFrame(giro);
    };
    requestAnimationFrame(giro);
  });
  await azione();
  const tempi = await pagina.evaluate(
    () =>
      new Promise((risolvi) => {
        window.__fermaMisura = risolvi;
      }),
  );
  const media = (1000 * tempi.length) / tempi.reduce((a, b) => a + b, 0);
  const peggiore = Math.max(...tempi);
  const passa = media >= SOGLIA_MEDIA && peggiore <= SOGLIA_PEGGIORE;
  console.log(
    `${passa ? 'ok ' : 'NO '} ${nome}: ${media.toFixed(1)} fps, peggiore ${peggiore.toFixed(1)} ms, ${tempi.length} fotogrammi`,
  );
  return passa;
}

async function main() {
  const browser = await chromium.launch();
  const pagina = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await pagina.goto(indirizzo, { timeout: 120_000 });
  const carta = pagina.getByTestId('carta-viva');
  await carta.waitFor({ timeout: 60_000 });
  await carta.scrollIntoViewIfNeeded();
  await pagina.waitForTimeout(2000);
  const { x, y, width, height } = await carta.boundingBox();
  const cx = x + width / 2;
  const cy = y + height / 2;
  const cdp = await pagina.context().newCDPSession(pagina);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: rallentamento });

  const cerchio = async (passi) => {
    for (let i = 0; i <= passi; i++) {
      const a = (i / passi) * 4 * Math.PI;
      await pagina.mouse.move(cx + Math.sin(a) * 110, cy + Math.sin(2 * a) * 50);
      await pagina.waitForTimeout(12);
    }
  };
  const esiti = [];
  esiti.push(await misura(pagina, 'ferma (base)', () => pagina.waitForTimeout(1500)));
  esiti.push(await misura(pagina, 'mouse che passa sopra', () => cerchio(120)));
  esiti.push(
    await misura(pagina, 'trascinamento e ritorno', async () => {
      await pagina.mouse.move(cx, cy);
      await pagina.mouse.down();
      await cerchio(120);
      await pagina.mouse.up();
      await pagina.waitForTimeout(1200);
    }),
  );
  esiti.push(
    await misura(pagina, 'giro, quattro volte', async () => {
      for (let i = 0; i < 4; i++) {
        await pagina.mouse.click(cx, cy);
        await pagina.waitForTimeout(900);
      }
    }),
  );
  await browser.close();
  process.exitCode = esiti.every(Boolean) ? 0 : 1;
}

main().catch((errore) => {
  console.error(errore);
  process.exit(1);
});
