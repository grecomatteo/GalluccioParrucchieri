// Il servizio intero come gira nel compose: processo vero, NOTIFY, file di salute, SIGTERM.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as aspetta } from 'node:timers/promises';
import pg from 'pg';
import { avviaServizioFinto } from '../servizio-finto.ts';

const URL_ADMIN =
  process.env.POSTINO_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const PASSWORD_LOCALE = 'postino-solo-in-locale';
let admin: pg.Client;
let finto: Awaited<ReturnType<typeof avviaServizioFinto>>;

before(async () => {
  admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  await admin.query(`alter role postino login password '${PASSWORD_LOCALE}'`);
  await admin.query('delete from private.ricevute_push');
  await admin.query('delete from private.coda_notifiche');
  await admin.query('delete from private.email_di_righe_tolte');
  finto = await avviaServizioFinto();
});

after(async () => {
  await admin.query(`delete from auth.users where email like '%@postino.test'`);
  await admin.query(
    `delete from public.appuntamenti where barbiere_id in (select id from public.barbieri where nome = 'Postino servizio')`,
  );
  await admin.query(`delete from public.barbieri where nome = 'Postino servizio'`);
  await admin.query(`delete from public.servizi where nome = 'Postino servizio'`);
  await admin.query('alter role postino nologin password null');
  await admin.end();
  await finto.chiudi();
});

async function aspettaFinche(condizione: () => boolean, ms: number) {
  const fine = Date.now() + ms;
  while (!condizione()) {
    if (Date.now() > fine) return false;
    await aspetta(50);
  }
  return true;
}

// Il servizio gira in un container Linux, dove la chiusura arriva con SIGTERM; Windows non ha i
// segnali POSIX e la prova si salta (report di prova della 0.2.0, P5). La CI, su Linux, la fa sempre.
const suPosix = process.platform === 'win32' ? test.skip : test;

suPosix(
  'si sveglia con NOTIFY, scrive il file di salute, si chiude pulito con SIGTERM',
  async () => {
    const u = new URL(URL_ADMIN);
    const cartella = mkdtempSync(join(tmpdir(), 'postino-'));
    const salute = join(cartella, 'vivo');
    const segreto = join(cartella, 'db');
    await import('node:fs/promises').then((fs) => fs.writeFile(segreto, `${PASSWORD_LOCALE}\n`));

    const figlio = spawn(process.execPath, ['src/main.ts'], {
      env: {
        PATH: process.env.PATH,
        POSTINO_DB_HOST: u.hostname,
        POSTINO_DB_PORT: u.port || '5432',
        POSTINO_DB_NAME: u.pathname.slice(1) || 'postgres',
        POSTINO_DB_PASSWORD_FILE: segreto,
        EXPO_ACCESS_TOKEN: 'token-di-prova',
        POSTINO_EXPO_URL: finto.url,
        POSTINO_INTERVALLO_SECONDI: '600', // così solo NOTIFY può svegliarlo in tempo
        POSTINO_FILE_SALUTE: salute,
      },
    });
    let log = '';
    figlio.stdout.on('data', (d) => (log += d));
    figlio.stderr.on('data', (d) => (log += d));
    const uscita = new Promise<number | null>((ok) => figlio.on('exit', (codice) => ok(codice)));

    try {
      assert.ok(await aspettaFinche(() => log.includes('ascolto_attivo'), 10_000), log);
      assert.ok(
        await aspettaFinche(() => {
          try {
            return statSync(salute).size > 0;
          } catch {
            return false;
          }
        }, 5_000),
      );

      const id = randomUUID();
      const email = `${id}@postino.test`;
      const token = `ExponentPushToken[${id.replaceAll('-', '').slice(0, 22)}]`;
      await admin.query(
        `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '{}', '{}', now(), now())`,
        [id, email],
      );
      await admin.query(
        `insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values ($1, $2, 'android')`,
        [id, token],
      );
      const {
        rows: [b],
      } = await admin.query(
        `insert into public.barbieri (nome) values ('Postino servizio') returning id`,
      );
      const {
        rows: [s],
      } = await admin.query(
        `insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Postino servizio', 30, 0) returning id`,
      );
      const inizio = Date.now();
      await admin.query(
        `insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
       values ($1, $2, $3, tstzrange(now() + interval '2 days', null, '[)'))`,
        [id, b.id, s.id],
      );
      assert.ok(
        await aspettaFinche(() => finto.messaggi().some((m) => m.to === token), 5_000),
        'messaggio non arrivato',
      );
      assert.ok(Date.now() - inizio < 5_000);

      figlio.kill('SIGTERM');
      assert.equal(await uscita, 0);
      assert.match(log, /"evento":"chiuso"/);
      // Nei log niente email, token o testi.
      assert.doesNotMatch(log, new RegExp(email.replace(/\./g, '\\.')));
      assert.doesNotMatch(log, /ExponentPushToken\[/);
      assert.doesNotMatch(log, /Postino servizio/);
      assert.ok(readFileSync(salute, 'utf8').length > 0);
    } finally {
      figlio.kill('SIGKILL');
    }
  },
);

test('senza segreti non parte, e lo dice senza mostrare niente di riservato', async () => {
  const figlio = spawn(process.execPath, ['src/main.ts'], {
    env: { PATH: process.env.PATH, EXPO_ACCESS_TOKEN: 'abc-segreto' },
  });
  let log = '';
  figlio.stdout.on('data', (d) => (log += d));
  const codice = await new Promise<number | null>((ok) => figlio.on('exit', ok));
  assert.equal(codice, 1);
  assert.match(log, /configurazione_non_valida/);
  assert.doesNotMatch(log, /abc-segreto/);
});
