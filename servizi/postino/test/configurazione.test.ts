import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErroreConfigurazione, leggiConfigurazione } from '../src/configurazione.ts';

const file: Record<string, string> = {
  '/run/secrets/db': 'pw-dal-file\n',
  '/run/secrets/expo': ' tok \n',
};
const leggi = (p: string) => {
  const v = file[p];
  if (v === undefined) throw new Error('ENOENT');
  return v;
};

test('segreti dai file, valori predefiniti per il resto', () => {
  const c = leggiConfigurazione(
    { POSTINO_DB_PASSWORD_FILE: '/run/secrets/db', EXPO_ACCESS_TOKEN_FILE: '/run/secrets/expo' },
    leggi,
  );
  assert.deepEqual(c.database, {
    host: 'db',
    port: 5432,
    database: 'postgres',
    user: 'postino',
    password: 'pw-dal-file',
  });
  assert.equal(c.expo.tokenAccesso, 'tok');
  assert.equal(c.expo.url, 'https://exp.host/--/api/v2/push');
  assert.equal(c.intervalloMs, 30_000);
  assert.equal(c.fileSalute, '/tmp/postino-vivo');
});

test('il file vince sulla variabile', () => {
  const c = leggiConfigurazione(
    {
      POSTINO_DB_PASSWORD: 'variabile',
      POSTINO_DB_PASSWORD_FILE: '/run/secrets/db',
      EXPO_ACCESS_TOKEN: 't',
    },
    leggi,
  );
  assert.equal(c.database.password, 'pw-dal-file');
});

test("segreti mancanti, vuoti o illeggibili fermano l'avvio", () => {
  const casi = [
    {},
    { POSTINO_DB_PASSWORD: 'x' },
    { POSTINO_DB_PASSWORD: '   ', EXPO_ACCESS_TOKEN: 't' },
    { POSTINO_DB_PASSWORD_FILE: '/non/esiste', EXPO_ACCESS_TOKEN: 't' },
  ];
  for (const env of casi)
    assert.throws(() => leggiConfigurazione(env, leggi), ErroreConfigurazione);
});

test("l'errore non contiene il segreto", () => {
  try {
    leggiConfigurazione(
      { POSTINO_DB_PASSWORD: 'x', EXPO_ACCESS_TOKEN: 't', POSTINO_DB_PORT: 'segreto?' },
      leggi,
    );
    assert.fail();
  } catch (e) {
    assert.ok(e instanceof ErroreConfigurazione);
    assert.doesNotMatch(e.message, /segreto/);
  }
});

test('numeri assurdi e indirizzi in chiaro rifiutati', () => {
  const base = { POSTINO_DB_PASSWORD: 'x', EXPO_ACCESS_TOKEN: 't' };
  for (const extra of [
    { POSTINO_DB_PORT: '0' },
    { POSTINO_DB_PORT: '70000' },
    { POSTINO_INTERVALLO_SECONDI: '1.5' },
    { POSTINO_INTERVALLO_SECONDI: '-1' },
    { POSTINO_EXPO_URL: 'http://exp.host/--/api/v2/push' },
    { POSTINO_EXPO_URL: 'http://localhost.example.com/x' },
    { POSTINO_EXPO_URL: 'non un indirizzo' },
  ]) {
    assert.throws(
      () => leggiConfigurazione({ ...base, ...extra }, leggi),
      ErroreConfigurazione,
      JSON.stringify(extra),
    );
  }
  const locale = leggiConfigurazione(
    { ...base, POSTINO_EXPO_URL: 'http://127.0.0.1:4000/push/' },
    leggi,
  );
  assert.equal(locale.expo.url, 'http://127.0.0.1:4000/push');
  assert.equal(leggiConfigurazione({ ...base, POSTINO_FILE_SALUTE: '' }, leggi).fileSalute, null);
});

test('email: spente senza host; con host servono credenziali e mittente valido', () => {
  const base = { POSTINO_DB_PASSWORD: 'x', EXPO_ACCESS_TOKEN: 't' };
  assert.equal(leggiConfigurazione(base, leggi).email, null);
  const smtp = {
    ...base,
    POSTINO_SMTP_HOST: 'smtp.sweego.io',
    POSTINO_SMTP_USER: 'utente',
    POSTINO_SMTP_PASSWORD_FILE: '/run/secrets/db',
    POSTINO_EMAIL_MITTENTE: 'noreply@salone.it',
  };
  const c = leggiConfigurazione(smtp, leggi).email;
  assert.deepEqual(c, {
    host: 'smtp.sweego.io',
    port: 587,
    tls: true,
    utente: 'utente',
    password: 'pw-dal-file',
    mittente: 'noreply@salone.it',
    nomeMittente: 'Galluccio Parrucchieri',
    sito: null,
  });
  for (const extra of [
    { POSTINO_SMTP_USER: '' },
    { POSTINO_EMAIL_MITTENTE: 'non-una-email' },
    { POSTINO_EMAIL_MITTENTE: 'a@b.it>, x@y.it' },
    { POSTINO_SMTP_TLS: 'no' },
    { POSTINO_SITO_URL: 'http://salone.it' },
    { POSTINO_SMTP_PORT: '0' },
  ]) {
    assert.throws(
      () => leggiConfigurazione({ ...smtp, ...extra }, leggi),
      ErroreConfigurazione,
      JSON.stringify(extra),
    );
  }
  assert.equal(
    leggiConfigurazione({ ...smtp, POSTINO_SMTP_HOST: '127.0.0.1', POSTINO_SMTP_TLS: 'no' }, leggi)
      .email?.tls,
    false,
  );
});
