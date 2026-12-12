import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { creaServizioExpo, type MessaggioPush } from '../src/expo.ts';
import { avviaServizioFinto, tuttoOk } from './servizio-finto.ts';

let finto: Awaited<ReturnType<typeof avviaServizioFinto>>;
before(async () => (finto = await avviaServizioFinto()));
after(() => finto.chiudi());

const msg = (to: string): MessaggioPush => ({
  to,
  title: 't',
  body: 'b',
  data: {},
  sound: 'default',
  channelId: 'appuntamenti',
});
const TOKEN = 'ExponentPushToken[abcdefgh12345678]';

test("manda il token d'accesso e riceve un ticket per messaggio", async () => {
  finto.rispondi(tuttoOk);
  const expo = creaServizioExpo(finto.url, 'segreto-di-prova');
  const esito = await expo.invia([msg(TOKEN), msg(TOKEN)]);
  assert.equal(esito.tipo, 'ok');
  assert.equal(esito.tipo === 'ok' && esito.ticket.every((t) => t.stato === 'ok'), true);
  const ultima = finto.richieste.at(-1);
  assert.equal(ultima?.intestazioni.authorization, 'Bearer segreto-di-prova');
  assert.equal(ultima?.percorso, '/--/api/v2/push/send');
});

test('ticket con errore: codice letto, token tolto dal messaggio', async () => {
  finto.rispondi(() => ({
    stato: 200,
    corpo: {
      data: [
        {
          status: 'error',
          message: `"${TOKEN}" is not a registered push notification recipient`,
          details: { error: 'DeviceNotRegistered' },
        },
      ],
    },
  }));
  const esito = await creaServizioExpo(finto.url, 'x').invia([msg(TOKEN)]);
  assert.deepEqual(esito, {
    tipo: 'ok',
    ticket: [
      {
        stato: 'errore',
        codice: 'DeviceNotRegistered',
        messaggio: '"[token]" is not a registered push notification recipient',
      },
    ],
  });
});

test('429, 5xx, 401 e rete assente sono temporanei; 400 è definitivo', async () => {
  const expo = creaServizioExpo(finto.url, 'x');
  for (const stato of [429, 500, 502, 503, 401, 403]) {
    finto.rispondi(() => ({ stato, corpo: { errors: [{ code: 'X', message: 'no' }] } }));
    assert.equal((await expo.invia([msg(TOKEN)])).tipo, 'temporaneo', `HTTP ${stato}`);
  }
  finto.rispondi(() => ({
    stato: 400,
    corpo: { errors: [{ code: 'VALIDATION_ERROR', message: `bad ${TOKEN} a@b.it` }] },
  }));
  assert.deepEqual(await expo.invia([msg(TOKEN)]), {
    tipo: 'definitivo',
    errore: 'HTTP 400 VALIDATION_ERROR: bad [token] [email]',
  });

  const spento = creaServizioExpo('http://127.0.0.1:1/--/api/v2/push', 'x');
  assert.equal((await spento.invia([msg(TOKEN)])).tipo, 'temporaneo');
});

test('risposte strane: corpo non JSON, numero di ticket sbagliato, ticket senza id', async () => {
  const expo = creaServizioExpo(finto.url, 'x');
  finto.rispondi(() => ({ stato: 200, corpo: '<html>' }));
  assert.equal((await expo.invia([msg(TOKEN)])).tipo, 'temporaneo');
  finto.rispondi(() => ({ stato: 200, corpo: { data: [] } }));
  assert.equal((await expo.invia([msg(TOKEN)])).tipo, 'temporaneo');
  finto.rispondi(() => ({ stato: 200, corpo: { data: [{ status: 'ok' }] } }));
  const esito = await expo.invia([msg(TOKEN)]);
  assert.equal(esito.tipo === 'ok' && esito.ticket[0]?.stato, 'errore');
});

test('mai più di 100 messaggi o 1000 ricevute per richiesta', async () => {
  const expo = creaServizioExpo(finto.url, 'x');
  await assert.rejects(expo.invia(Array.from({ length: 101 }, () => msg(TOKEN))), RangeError);
  await assert.rejects(expo.ricevute(Array.from({ length: 1001 }, (_, i) => `t${i}`)), RangeError);
});

test('ricevute: ok, errore con codice, mancanti', async () => {
  finto.rispondi(() => ({
    stato: 200,
    corpo: {
      data: {
        a: { status: 'ok' },
        b: { status: 'error', details: { error: 'DeviceNotRegistered' } },
        c: 'strano',
      },
    },
  }));
  const esito = await creaServizioExpo(finto.url, 'x').ricevute(['a', 'b', 'c', 'd']);
  assert.equal(esito.tipo, 'ok');
  if (esito.tipo !== 'ok') return;
  assert.deepEqual(esito.ricevute.get('a'), { stato: 'ok' });
  assert.deepEqual(esito.ricevute.get('b'), { stato: 'errore', codice: 'DeviceNotRegistered' });
  assert.equal(esito.ricevute.has('c'), false);
  assert.equal(esito.ricevute.has('d'), false);
  assert.deepEqual(finto.richieste.at(-1)?.corpo, { ids: ['a', 'b', 'c', 'd'] });

  finto.rispondi(() => ({ stato: 503, corpo: {} }));
  assert.equal((await creaServizioExpo(finto.url, 'x').ricevute(['a'])).tipo, 'errore');
});

test('servizio push appeso: dopo il tempo massimo è un errore temporaneo', async () => {
  finto.rispondi(() => new Promise(() => {}));
  const inizio = Date.now();
  const esito = await creaServizioExpo(finto.url, 'x', fetch, 200).invia([msg(TOKEN)]);
  assert.equal(esito.tipo, 'temporaneo');
  assert.ok(Date.now() - inizio < 2000);
});
