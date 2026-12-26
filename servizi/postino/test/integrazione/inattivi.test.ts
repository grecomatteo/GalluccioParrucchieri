// Gli avvisi agli account inattivi (migrazione 0029) contro il database vero e un server SMTP
// finto: la pulizia notturna crea l'avviso, il postino lo spedisce con il suo ruolo, la pulizia
// dopo la data elimina l'account. Lavora su utenti @inattivi.test e li toglie alla fine.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { creaSpedizioneAvvisi } from '../../src/email.ts';
import { creaAvvisiInattivita, creaCodaAvvisi } from '../../src/inattivi.ts';
import { logMuto } from '../../src/log.ts';
import { avviaSmtpFinto } from '../smtp-finto.ts';

const URL_ADMIN =
  process.env.POSTINO_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const PASSWORD_LOCALE = 'postino-solo-in-locale';

let admin: pg.Client;
let pool: pg.Pool;
let smtp: Awaited<ReturnType<typeof avviaSmtpFinto>>;

const q = async <T extends pg.QueryResultRow = Record<string, unknown>>(
  sql: string,
  valori: unknown[] = [],
) => (await admin.query<T>(sql, valori)).rows;

/** Un cliente fermo da `mesi` mesi, con l'email confermata e un nome. */
async function inattivo(mesi: number, confermato = true) {
  const id = randomUUID();
  await q(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data,
       created_at, updated_at, last_sign_in_at, email_confirmed_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2,
       '{"nome":"Prova"}', '{}', now() - make_interval(months => $3), now() - make_interval(months => $3),
       now() - make_interval(months => $3), case when $4 then now() - make_interval(months => $3) end)`,
    [id, `${id}@inattivi.test`, mesi, confermato],
  );
  await q(`set session_replication_role = replica`);
  await q(
    `update public.profili set aggiornato_il = now() - make_interval(months => $2) where id = $1`,
    [id, mesi],
  );
  await q(`set session_replication_role = origin`);
  return id;
}

const avviso = (id: string) =>
  q<{ stato: string; giorni: number; errore: string | null }>(
    `select stato, extract(day from cancellazione_dal - now())::integer as giorni, errore
     from private.avvisi_inattivita where utente_id = $1`,
    [id],
  );

function avvisi() {
  return creaAvvisiInattivita({
    coda: creaCodaAvvisi(pool),
    invia: creaSpedizioneAvvisi({
      host: '127.0.0.1',
      port: smtp.porta,
      tls: false,
      utente: 'u',
      password: 'p',
      mittente: 'noreply@salone.test',
      nomeMittente: 'Salone di prova',
      sito: null,
    }),
    log: logMuto,
  });
}

before(async () => {
  admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  await q(`alter role postino login password '${PASSWORD_LOCALE}'`);
  await q(`delete from auth.users where email like '%@inattivi.test'`);
  await q('delete from private.email_di_righe_tolte');
  const u = new URL(URL_ADMIN);
  pool = new pg.Pool({
    host: u.hostname,
    port: Number(u.port || 5432),
    database: u.pathname.slice(1) || 'postgres',
    user: 'postino',
    password: PASSWORD_LOCALE,
    max: 2,
  });
  smtp = await avviaSmtpFinto();
});

after(async () => {
  await q(`delete from auth.users where email like '%@inattivi.test'`);
  await q('delete from private.email_di_righe_tolte');
  await pool.end();
  await admin.end();
  await smtp.chiudi();
});

test("dall'avviso all'eliminazione: email spedita con il ruolo del postino, poi account eliminato alla data", async () => {
  const id = await inattivo(30);
  const mai = await inattivo(30, false);
  await q('select private.gestisci_account_inattivi()');
  assert.equal((await avviso(id))[0]?.stato, 'in_attesa');
  assert.equal((await avviso(mai))[0]?.stato, 'senza_email');

  const prima = smtp.ricevute.length;
  // Il postino potrebbe trovare anche avvisi di altri account del database locale: si guarda il suo.
  await avvisi().spedisci();
  const email = smtp.ricevute
    .slice(prima)
    .find((e) => e.a.some((x) => x.includes(`${id}@inattivi.test`)));
  assert.ok(email, "l'email di avviso è arrivata al cliente");
  assert.match(email.grezza, /Subject: Il tuo account Salone di prova sta per essere eliminato/);
  assert.ok(
    !smtp.ricevute.some((e) => e.a.some((x) => x.includes(`${mai}@inattivi.test`))),
    'mai a un indirizzo non confermato',
  );
  const [dopo] = await avviso(id);
  assert.equal(dopo?.stato, 'inviato');
  assert.ok((dopo?.giorni ?? 0) >= 29, "l'eliminazione è ad almeno 30 giorni dall'invio");

  // Il ruolo del postino non legge la tabella degli avvisi e non lancia la pulizia.
  await assert.rejects(pool.query('select * from private.avvisi_inattivita'), /permission denied/);
  await assert.rejects(
    pool.query('select private.gestisci_account_inattivi()'),
    /permission denied/,
  );

  // Passata la data, la pulizia elimina l'account (e quello mai confermato).
  await q(
    `update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = any($1::uuid[])`,
    [[id, mai]],
  );
  const [{ esito }] = (await q<{ esito: { eliminati: number } }>(
    'select private.gestisci_account_inattivi() as esito',
  )) as [{ esito: { eliminati: number } }];
  assert.ok(esito.eliminati >= 2);
  assert.equal(
    (await q('select 1 from auth.users where id = any($1::uuid[])', [[id, mai]])).length,
    0,
  );
  assert.equal(
    (await q('select 1 from private.account_eliminati where id = any($1::uuid[])', [[id, mai]]))
      .length,
    2,
  );
  await q('delete from private.account_eliminati where id = any($1::uuid[])', [[id, mai]]);
});

test("server email giù a lungo: dopo otto tentativi l'avviso resta da spedire e nessun account si elimina", async () => {
  const id = await inattivo(30);
  await q('select private.gestisci_account_inattivi()');
  const giu = creaAvvisiInattivita({
    coda: creaCodaAvvisi(pool),
    invia: creaSpedizioneAvvisi({
      host: '127.0.0.1',
      port: 1,
      tls: false,
      utente: 'u',
      password: 'p',
      mittente: 'noreply@salone.test',
      nomeMittente: 'Salone di prova',
      sito: null,
    }),
    log: logMuto,
  });
  // Rende pronto solo il suo, così il primo errore riguarda lui.
  await q(
    `update private.avvisi_inattivita set invia_dopo = now() + interval '1 hour' where utente_id <> $1`,
    [id],
  );
  // Otto giri a vuoto (nella realtà un giorno e mezzo di guasto): mai una chiusura.
  for (let i = 0; i < 8; i += 1) {
    await q(`update private.avvisi_inattivita set invia_dopo = now() where utente_id = $1`, [id]);
    await giu.spedisci();
  }
  const [a] = await avviso(id);
  assert.equal(a?.stato, 'in_attesa');
  const [t] = await q<{ tentativi: number }>(
    'select tentativi from private.avvisi_inattivita where utente_id = $1',
    [id],
  );
  assert.equal(t?.tentativi, 8);
  assert.match(a?.errore ?? '', /ECONNREFUSED|connect/i);
  assert.doesNotMatch(a?.errore ?? '', /@inattivi\.test/);
  await q(
    `update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id = $1`,
    [id],
  );
  await q('select private.gestisci_account_inattivi()');
  assert.equal(
    (await q('select 1 from auth.users where id = $1', [id])).length,
    1,
    'account ancora lì',
  );
});
