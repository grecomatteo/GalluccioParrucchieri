// Il postino vero (processo a parte) contro il database vero, un Apple finto e un Expo finto e
// lento: dalla consegna dell'app alla revoca dopo l'eliminazione (migrazione 0102).
// Lavora su utenti @apple.test e li toglie alla fine.

import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { ambienteApple, avviaAppleFinto } from '../apple-finto.ts';
import { avviaServizioFinto, tuttoOk } from '../servizio-finto.ts';

const URL_ADMIN =
  process.env.POSTINO_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const PASSWORD_LOCALE = 'postino-solo-in-locale';

let admin: pg.Client;
let apple: Awaited<ReturnType<typeof avviaAppleFinto>>;
let expo: Awaited<ReturnType<typeof avviaServizioFinto>>;
let figlio: ChildProcess;
let registro = '';

const q = async <T extends pg.QueryResultRow = Record<string, unknown>>(
  sql: string,
  valori: unknown[] = [],
) => (await admin.query<T>(sql, valori)).rows;

async function aspetta(che: () => boolean | Promise<boolean>, ms = 10_000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    if (await che()) return true;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  return false;
}

/** Un cliente entrato con Apple. */
async function cliente() {
  const id = randomUUID();
  await q(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '{}', '{}', now(), now())`,
    [id, `${id}@apple.test`],
  );
  await q(
    `insert into auth.identities (user_id, provider, provider_id, identity_data, created_at, updated_at)
     values ($1::uuid, 'apple', $2, '{}', now(), now())`,
    [id, `apple-${id}`],
  );
  return { id, soggetto: `apple-${id}` };
}

/** Una chiamata come la farebbe l'app, con i permessi di quel cliente. */
async function come<T>(id: string, sql: string, valori: unknown[] = []): Promise<T> {
  await q('begin');
  try {
    await q(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: id, role: 'authenticated' }),
    ]);
    await q('set local role authenticated');
    const [riga] = await q<{ esito: T }>(sql, valori);
    await q('commit');
    return riga!.esito;
  } catch (e) {
    await q('rollback');
    throw e;
  }
}
const consegna = (id: string, origine: string, valore: string) =>
  come<boolean>(id, 'select public.consegna_accesso_apple($1, $2) as esito', [origine, valore]);
const elimina = (id: string) => come<string>(id, 'select public.elimina_account() as esito');
const chiavi = async (id: string) =>
  (
    await q<{ n: number }>(
      'select count(*)::int as n from private.chiavi_apple where utente_id = $1',
      [id],
    )
  )[0]!.n;

const pulisci = async () => {
  await q(
    `delete from public.appuntamenti where barbiere_id in (select id from public.barbieri where nome = 'Postino Apple')`,
  );
  await q(`delete from auth.users where email like '%@apple.test'`);
  await q(`delete from public.barbieri where nome = 'Postino Apple'`);
  await q(`delete from public.servizi where nome = 'Postino Apple'`);
  await q('delete from private.revoche_apple');
  await q('delete from private.email_di_righe_tolte');
};

before(async () => {
  admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  await q(`alter role postino login password '${PASSWORD_LOCALE}'`);
  await pulisci();
  apple = await avviaAppleFinto();
  expo = await avviaServizioFinto();
  const u = new URL(URL_ADMIN);
  figlio = spawn(process.execPath, ['src/main.ts'], {
    env: {
      PATH: process.env.PATH,
      ...ambienteApple(apple.url),
      POSTINO_DB_HOST: u.hostname,
      POSTINO_DB_PORT: u.port || '5432',
      POSTINO_DB_PASSWORD: PASSWORD_LOCALE,
      EXPO_ACCESS_TOKEN: 'segreto-expo',
      POSTINO_EXPO_URL: expo.url,
      POSTINO_INTERVALLO_SECONDI: '1',
      POSTINO_FILE_SALUTE: '',
    },
  });
  for (const uscita of [figlio.stdout!, figlio.stderr!]) uscita.on('data', (d) => (registro += d));
  assert.ok(await aspetta(() => registro.includes('ascolto_attivo')), registro);
});

after(async () => {
  figlio.kill('SIGTERM');
  await new Promise((ok) => (figlio.exitCode === null ? figlio.on('exit', ok) : ok(null)));
  await pulisci();
  await q('alter role postino nologin password null');
  await admin.end();
  await apple.chiudi();
  await expo.chiudi();
});

test('iPhone e browser: la chiave si salva cifrata e si revoca quando l’account sparisce', async () => {
  const anna = await cliente();
  const chiaveBrowser = apple.chiaveBrowser(anna.soggetto);
  assert.equal(await consegna(anna.id, 'iphone', apple.codice(anna.soggetto)), true);
  assert.equal(await consegna(anna.id, 'browser', chiaveBrowser), true);
  assert.ok(await aspetta(async () => (await chiavi(anna.id)) === 2), registro);
  const salvate = JSON.stringify(await q('select chiave_cifrata from private.chiavi_apple'));
  assert.ok(!salvate.includes(chiaveBrowser));
  assert.equal(await elimina(anna.id), 'eliminato');
  assert.ok(await aspetta(() => apple.revocate.length === 2), registro);
  assert.ok(apple.revocate.includes(chiaveBrowser));
  assert.ok(await aspetta(async () => !(await q('select 1 from private.revoche_apple')).length));
});

test('il codice di un altro cliente non dà nessuna chiave: all’eliminazione si fa a mano', async () => {
  const [bea, carla] = [await cliente(), await cliente()];
  await consegna(bea.id, 'iphone', apple.codice(carla.soggetto));
  assert.ok(
    await aspetta(
      async () =>
        !(
          await q(
            'select 1 from private.consegne_apple where utente_id = $1 and valore is not null',
            [bea.id],
          )
        ).length,
    ),
  );
  assert.equal(await chiavi(bea.id), 0);
  const prima = apple.revocate.length;
  assert.equal(await elimina(bea.id), 'apple_a_mano');
  assert.equal(apple.revocate.length, prima);
});

test('eliminazione mentre lo scambio è in corso: la chiave appena nata si revoca lo stesso', async () => {
  const dora = await cliente();
  let sblocca = () => {};
  const bloccato = new Promise<null>((ok) => (sblocca = () => ok(null)));
  apple.guasta((c) => (c.percorso === '/auth/token' ? bloccato : null) as never);
  const prima = apple.revocate.length;
  const chiamate = apple.chiamate.length;
  await consegna(dora.id, 'iphone', apple.codice(dora.soggetto));
  assert.ok(await aspetta(() => apple.chiamate.length > chiamate));
  assert.equal(await elimina(dora.id), 'apple_a_mano');
  sblocca();
  apple.guasta(null);
  assert.ok(await aspetta(() => apple.revocate.length === prima + 1), registro);
});

test('Apple spento: l’account si elimina subito, la revoca aspetta e parte quando Apple torna', async () => {
  const enzo = await cliente();
  await consegna(enzo.id, 'iphone', apple.codice(enzo.soggetto));
  assert.ok(await aspetta(async () => (await chiavi(enzo.id)) === 1));
  apple.guasta(() => ({ stato: 503 }));
  const prima = apple.revocate.length;
  const inizio = Date.now();
  assert.equal(await elimina(enzo.id), 'eliminato');
  assert.ok(Date.now() - inizio < 1000);
  const tentata = () =>
    q('select 1 from private.revoche_apple where tentativi = 1 and presa is null');
  assert.ok(await aspetta(async () => (await tentata()).length === 1), registro);
  apple.guasta(null);
  // Un giorno dopo.
  await q('update private.revoche_apple set prossima_il = now()');
  assert.ok(await aspetta(() => apple.revocate.length === prima + 1), registro);
});

test('mille notifiche in coda con Expo lento: il codice si scambia lo stesso in pochi secondi', async () => {
  const [barbiere] = await q<{ id: string }>(
    `insert into public.barbieri (nome) values ('Postino Apple') returning id`,
  );
  const [servizio] = await q<{ id: string }>(
    `insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Postino Apple', 5, 0) returning id`,
  );
  expo.rispondi(async (r) => {
    await new Promise((ok) => setTimeout(ok, 700));
    return tuttoOk(r);
  });
  await q(
    `with nuovi as (
       insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
       select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'coda' || n || '@apple.test', '{}', '{}', now(), now()
       from generate_series(1, 1000) n returning id)
     select count(*) from nuovi`,
  );
  await q(
    `insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
     select id, 'ExponentPushToken[' || left(replace(id::text, '-', ''), 22) || ']', 'android' from auth.users where email like 'coda%@apple.test'`,
  );
  await q(
    `insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
     select id, $1, $2, tstzrange(date_trunc('hour', now()) + interval '3 days' + make_interval(mins => 5 * n::int), null, '[)')
     from (select id, row_number() over () as n from auth.users where email like 'coda%@apple.test') x`,
    [barbiere!.id, servizio!.id],
  );
  assert.ok(await aspetta(() => expo.messaggi().length > 0), registro);
  const fabio = await cliente();
  const inizio = Date.now();
  await consegna(fabio.id, 'iphone', apple.codice(fabio.soggetto));
  assert.ok(await aspetta(async () => (await chiavi(fabio.id)) === 1), registro);
  const [inCoda] = await q<{ n: number }>(
    `select count(*)::int as n from private.coda_notifiche where stato in ('in_attesa', 'in_invio') and invia_dopo <= now()`,
  );
  assert.ok(inCoda!.n > 0, 'la coda doveva essere ancora piena');
  assert.ok(Date.now() - inizio < 5_000);
});

test('nel registro niente codici, chiavi, persone o segreti', () => {
  assert.match(registro, /"evento":"apple_revoca"/);
  for (const parte of ['c.', 'r.', 'v1.', 'apple-', '@', 'eyJ', 'PRIVATE'])
    assert.ok(!new RegExp(`[":]${parte.replace('.', '\\.')}`).test(registro), parte);
});
