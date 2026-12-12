import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as aspetta } from 'node:timers/promises';
import { creaCiclo } from '../src/ciclo.ts';

test('mai due giri insieme; una sveglia durante un giro ne fa partire uno solo dopo', async () => {
  let attivi = 0;
  let massimo = 0;
  let giri = 0;
  const ciclo = creaCiclo(async () => {
    attivi += 1;
    massimo = Math.max(massimo, attivi);
    giri += 1;
    await aspetta(20);
    attivi -= 1;
  }, 60_000);
  await aspetta(5); // primo giro all'avvio, in corso
  for (let i = 0; i < 10; i += 1) ciclo.sveglia();
  await aspetta(80);
  await ciclo.ferma();
  assert.equal(massimo, 1);
  assert.equal(giri, 2);
});

test('il timer sveglia da solo; dopo ferma non parte più niente', async () => {
  let giri = 0;
  const ciclo = creaCiclo(async () => {
    giri += 1;
  }, 10);
  await aspetta(55);
  await ciclo.ferma();
  const fatti = giri;
  assert.ok(fatti >= 2, `giri: ${fatti}`);
  ciclo.sveglia();
  await aspetta(30);
  assert.equal(giri, fatti);
});

test('ferma aspetta il giro in corso', async () => {
  let finito = false;
  const ciclo = creaCiclo(async () => {
    await aspetta(30);
    finito = true;
  }, 60_000);
  await aspetta(5);
  await ciclo.ferma();
  assert.equal(finito, true);
});

test('un giro che lancia un errore non ferma il ciclo', async () => {
  let giri = 0;
  const ciclo = creaCiclo(async () => {
    giri += 1;
    throw new Error('boom');
  }, 10);
  await aspetta(45);
  await ciclo.ferma();
  assert.ok(giri >= 2);
});
