// Il postino contro un database vero (migrazioni del progetto) e un servizio push finto.
// Serve lo stack locale avviato (npm run db:avvia nella radice). Lavora su dati suoi (utenti
// @postino.test, barbiere e servizio "Postino prova") e svuota la coda delle notifiche locale.
// POSTINO_TEST_DB_URL cambia il database (predefinito: quello di `supabase start`).

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import pg from 'pg';
import { accodaAvvisi, accodaPromemoriaConferma, creaCoda } from '../../src/coda.ts';
import { creaSpedizioneEmail } from '../../src/email.ts';
import { creaServizioExpo } from '../../src/expo.ts';
import { logMuto } from '../../src/log.ts';
import { creaPostino } from '../../src/postino.ts';
import { avviaServizioFinto, tuttoOk } from '../servizio-finto.ts';
import { avviaSmtpFinto } from '../smtp-finto.ts';

const URL_ADMIN =
  process.env.POSTINO_TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
// Password del ruolo postino solo per questo database locale; in produzione la dà lo script dei segreti.
const PASSWORD_LOCALE = 'postino-solo-in-locale';

let admin: pg.Client;
let pools: pg.Pool[] = [];
let finto: Awaited<ReturnType<typeof avviaServizioFinto>>;
let smtp: Awaited<ReturnType<typeof avviaSmtpFinto>>;
let barbiere: string;
let servizio: string;
let ore = 0;

const q = async <T extends pg.QueryResultRow = Record<string, unknown>>(
  sql: string,
  valori: unknown[] = [],
) => (await admin.query<T>(sql, valori)).rows;

function poolPostino() {
  const u = new URL(URL_ADMIN);
  const pool = new pg.Pool({
    host: u.hostname,
    port: Number(u.port || 5432),
    database: u.pathname.slice(1) || 'postgres',
    user: 'postino',
    password: PASSWORD_LOCALE,
    max: 2,
  });
  pools.push(pool);
  return pool;
}

function postino(pool = poolPostino(), sito: string | null = null) {
  const email = creaSpedizioneEmail({
    host: '127.0.0.1',
    port: smtp.porta,
    tls: false,
    utente: 'u',
    password: 'p',
    mittente: 'noreply@salone.test',
    nomeMittente: 'Salone di prova',
    sito,
  });
  return creaPostino({
    coda: creaCoda(pool),
    push: creaServizioExpo(finto.url, 'token-di-prova'),
    log: logMuto,
    email,
  });
}

async function cliente(telefoni: number, promozioni = false) {
  const id = randomUUID();
  // Con il consenso l'indirizzo nasce già confermato: confermarlo dopo lo spegnerebbe (0090).
  await q(
    `insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, case when $4 then now() end, $3, '{}', now(), now())`,
    [id, `${id}@postino.test`, { nome: 'Prova', consenso_promozioni: promozioni }, promozioni],
  );
  const token: string[] = [];
  for (let i = 0; i < telefoni; i += 1) {
    const t = `ExponentPushToken[${id.replaceAll('-', '').slice(0, 20)}${i}]`;
    await q(
      `insert into public.dispositivi_notifiche (utente_id, token, piattaforma) values ($1, $2, 'ios')`,
      [id, t],
    );
    token.push(t);
  }
  return { id, token };
}

/** Un appuntamento inserito dal salone tra qualche giorno, ognuno in un'ora diversa. */
async function appuntamento(clienteId: string) {
  ore += 1;
  const [r] = await q<{ id: string }>(
    `insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
     values ($1, $2, $3, tstzrange(date_trunc('hour', now()) + interval '3 days' + make_interval(hours => $4), null, '[)'))
     returning id`,
    [clienteId, barbiere, servizio, ore],
  );
  return r!.id;
}

const righe = (appuntamentoId: string) =>
  q<{
    id: string;
    tipo: string;
    stato: string;
    tentativi: number;
    errore: string | null;
    ritardo_s: number;
  }>(
    `select id, tipo::text, stato::text, tentativi, errore,
            extract(epoch from invia_dopo - now())::integer as ritardo_s
     from private.coda_notifiche where appuntamento_id = $1 order by id`,
    [appuntamentoId],
  );

/** Rende pronto subito un messaggio della coda (come se fosse arrivata la sua ora). */
const pronto = (appuntamentoId: string, tipo: string) =>
  q(
    `update private.coda_notifiche set invia_dopo = now(), previsto_il = now()
     where appuntamento_id = $1 and tipo = $2::private.tipo_notifica and stato = 'in_attesa'`,
    [appuntamentoId, tipo],
  );

before(async () => {
  admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  await q(`alter role postino login password '${PASSWORD_LOCALE}'`);
  await q(`delete from auth.users where email like '%@postino.test'`);
  await q(
    `delete from public.appuntamenti where barbiere_id in (select id from public.barbieri where nome = 'Postino prova')`,
  );
  await q(`delete from public.barbieri where nome = 'Postino prova'`);
  await q(`delete from public.servizi where nome = 'Postino prova'`);
  [{ id: barbiere }] = (await q<{ id: string }>(
    `insert into public.barbieri (nome) values ('Postino prova') returning id`,
  )) as [{ id: string }];
  [{ id: servizio }] = (await q<{ id: string }>(
    `insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('Postino prova', 30, 0) returning id`,
  )) as [{ id: string }];
  finto = await avviaServizioFinto();
  smtp = await avviaSmtpFinto();
});

beforeEach(async () => {
  await q('delete from private.ricevute_push');
  await q('delete from private.coda_notifiche');
  await q('delete from private.email_di_righe_tolte');
  finto.rispondi(tuttoOk);
  finto.richieste.length = 0;
  smtp.ricevute.length = 0;
  smtp.rispondiRcpt('250 ok');
});

after(async () => {
  await Promise.all(pools.map((p) => p.end()));
  pools = [];
  await q(`delete from auth.users where email like '%@postino.test'`);
  await q(`delete from public.appuntamenti where barbiere_id = $1`, [barbiere]);
  await q(`delete from public.barbieri where id = $1`, [barbiere]);
  await q(`delete from public.servizi where id = $1`, [servizio]);
  await q('alter role postino nologin password null');
  await admin.end();
  await finto.chiudi();
  await smtp.chiudi();
});

test('il ruolo postino non legge né scrive le tabelle, chiama solo le sue funzioni', async () => {
  const pool = poolPostino();
  for (const sql of [
    'select * from private.coda_notifiche',
    'select * from public.dispositivi_notifiche',
    'select email from auth.users',
    'select * from public.profili',
    "update private.coda_notifiche set stato = 'inviata'",
    'select private.togli_promemoria(gen_random_uuid(), $$x$$)',
  ]) {
    await assert.rejects(pool.query(sql), /permission denied/, sql);
  }
  const { rows } = await pool.query('select count(*)::int as n from private.prendi_lotto(1)');
  assert.equal(rows[0].n, 0);
});

test('conferma: un messaggio per telefono, testo giusto, riga inviata con le ricevute', async () => {
  const c = await cliente(2);
  const app = await appuntamento(c.id);
  assert.deepEqual(await postino().giro(), { presi: 1, ancora: false });

  const messaggi = finto.messaggi();
  assert.deepEqual(messaggi.map((m) => m.to).sort(), [...c.token].sort());
  assert.equal(messaggi[0]?.title, 'Prenotazione confermata');
  // L'anno c'è solo se l'appuntamento cade in un altro anno: succede negli ultimi giorni di dicembre.
  assert.match(
    messaggi[0]?.body ?? '',
    /^Postino prova con Postino prova, \S+ \d+ \S+(?: \d{4})? all'?e? ?\d{1,2}:\d{2}\.$/,
  );
  assert.deepEqual(messaggi[0]?.data, { tipo: 'confermata', appuntamento_id: app });
  assert.equal(finto.richieste[0]?.intestazioni.authorization, 'Bearer token-di-prova');

  const stato = await righe(app);
  assert.deepEqual(
    stato.map((r) => [r.tipo, r.stato]),
    [
      ['confermata', 'inviata'],
      ['promemoria_giorno_prima', 'in_attesa'],
      ['promemoria_ora_prima', 'in_attesa'],
    ],
  );
  const [{ n }] = (await q<{ n: number }>(
    'select count(*)::int as n from private.ricevute_push',
  )) as [{ n: number }];
  assert.equal(n, 2);
  // Un secondo giro non rimanda niente.
  assert.deepEqual(await postino().giro(), { presi: 0, ancora: false });
  assert.equal(finto.messaggi().length, 2);
});

test("DeviceNotRegistered all'invio: telefono tolto, poi il messaggio passa all'email", async () => {
  const c = await cliente(1);
  const app = await appuntamento(c.id);
  finto.rispondi(() => ({
    stato: 200,
    corpo: {
      data: [
        { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } },
      ],
    },
  }));
  await postino().giro();
  const [{ n }] = (await q<{ n: number }>(
    'select count(*)::int as n from public.dispositivi_notifiche where utente_id = $1',
    [c.id],
  )) as [{ n: number }];
  assert.equal(n, 0);
  let [conferma] = await righe(app);
  assert.equal(conferma?.stato, 'in_attesa');
  assert.equal(conferma?.tentativi, 1);

  assert.equal(smtp.ricevute.length, 0);
  // Al giro dopo il cliente non ha più telefoni: il database chiede l'email (T2-11).
  await pronto(app, 'confermata');
  await postino().giro();
  [conferma] = await righe(app);
  assert.equal(conferma?.stato, 'inviata');
  assert.equal(smtp.ricevute.length, 1);
  assert.match(smtp.ricevute[0]?.a[0] ?? '', new RegExp(c.id));
  assert.match(smtp.ricevute[0]?.grezza ?? '', /text\/calendar/);
});

test('429 e 5xx: si riprova dopo 1 e 5 minuti, poi parte', async () => {
  const c = await cliente(1);
  const app = await appuntamento(c.id);
  finto.rispondi(() => ({
    stato: 429,
    corpo: { errors: [{ code: 'TOO_MANY_REQUESTS', message: 'piano' }] },
  }));
  await postino().giro();
  let [r] = await righe(app);
  assert.equal(r?.stato, 'in_attesa');
  assert.equal(r?.tentativi, 1);
  assert.ok(r && r.ritardo_s > 50 && r.ritardo_s <= 60, `ritardo ${r?.ritardo_s}`);

  await pronto(app, 'confermata');
  finto.rispondi(() => ({ stato: 503, corpo: {} }));
  await postino().giro();
  [r] = await righe(app);
  assert.equal(r?.tentativi, 2);
  assert.ok(r && r.ritardo_s > 290 && r.ritardo_s <= 300, `ritardo ${r?.ritardo_s}`);

  await pronto(app, 'confermata');
  finto.rispondi(tuttoOk);
  await postino().giro();
  [r] = await righe(app);
  assert.equal(r?.stato, 'inviata');
});

test('ricevute dopo 15 minuti: DeviceNotRegistered toglie il telefono, le altre si chiudono', async () => {
  const c = await cliente(2);
  await appuntamento(c.id);
  await postino().giro();
  const ticket = await q<{ ticket: string; token: string }>(
    `select r.ticket, d.token from private.ricevute_push r join public.dispositivi_notifiche d on d.id = r.dispositivo_id order by d.token`,
  );
  assert.equal(ticket.length, 2);
  // Appena spedite non si controllano.
  assert.equal(await postino().controllaRicevute(), 0);

  await q(`update private.ricevute_push set creata_il = now() - interval '16 minutes'`);
  finto.rispondi(() => ({
    stato: 200,
    corpo: {
      data: {
        [ticket[0]!.ticket]: { status: 'ok' },
        [ticket[1]!.ticket]: { status: 'error', details: { error: 'DeviceNotRegistered' } },
      },
    },
  }));
  assert.equal(await postino().controllaRicevute(), 2);
  assert.deepEqual(await q('select * from private.ricevute_push'), []);
  const rimasti = await q<{ token: string }>(
    'select token from public.dispositivi_notifiche where utente_id = $1',
    [c.id],
  );
  assert.deepEqual(
    rimasti.map((r) => r.token),
    [ticket[0]!.token],
  );
});

test('ricevute non ancora pronte restano da controllare', async () => {
  const c = await cliente(1);
  await appuntamento(c.id);
  await postino().giro();
  await q(`update private.ricevute_push set creata_il = now() - interval '16 minutes'`);
  finto.rispondi(() => ({ stato: 200, corpo: { data: {} } }));
  assert.equal(await postino().controllaRicevute(), 0);
  const [{ n }] = (await q<{ n: number }>(
    'select count(*)::int as n from private.ricevute_push',
  )) as [{ n: number }];
  assert.equal(n, 1);
});

test("appuntamento annullato tra la presa e l'invio: il promemoria non risulta inviato", async () => {
  const c = await cliente(1);
  const app = await appuntamento(c.id);
  await postino().giro(); // la conferma
  await pronto(app, 'promemoria_giorno_prima');
  finto.rispondi(async (r) => {
    // Il salone annulla mentre il postino sta spedendo.
    await q(
      `update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = $1`,
      [app],
    );
    return tuttoOk(r);
  });
  await postino().giro();
  const stato = await righe(app);
  const promemoria = stato.find((r) => r.tipo === 'promemoria_giorno_prima');
  assert.equal(promemoria?.stato, 'annullata');
  assert.equal(promemoria?.errore, 'appuntamento cambiato');
  // L'avviso del salone è in coda e parte al giro dopo.
  assert.equal(stato.find((r) => r.tipo === 'annullata_dal_salone')?.stato, 'in_attesa');
  const [{ n }] = (await q<{ n: number }>(
    `select count(*)::int as n from private.ricevute_push r join private.coda_notifiche c on c.id = r.notifica_id where c.tipo = 'promemoria_giorno_prima'`,
  )) as [{ n: number }];
  assert.equal(n, 0);
  finto.rispondi(tuttoOk);
  await postino().giro();
  assert.equal(finto.messaggi().at(-1)?.title, "Il salone ha annullato l'appuntamento");
});

test('preferenza spenta dopo la creazione, o promemoria in ritardo: scartato senza spedire', async () => {
  const c = await cliente(1);
  const app = await appuntamento(c.id);
  await postino().giro();
  const prima = finto.messaggi().length;

  await q('update public.profili set promemoria_ora_prima = false where id = $1', [c.id]);
  await pronto(app, 'promemoria_ora_prima');
  await q(
    `update private.coda_notifiche set previsto_il = now() - interval '31 minutes'
     where appuntamento_id = $1 and tipo = 'promemoria_giorno_prima'`,
    [app],
  );
  await q(
    `update private.coda_notifiche set invia_dopo = now() where appuntamento_id = $1 and tipo = 'promemoria_giorno_prima'`,
    [app],
  );
  await postino().giro();
  assert.equal(finto.messaggi().length, prima);
  const stato = await righe(app);
  assert.equal(stato.find((r) => r.tipo === 'promemoria_ora_prima')?.errore, 'promemoria spento');
  assert.equal(
    stato.find((r) => r.tipo === 'promemoria_giorno_prima')?.errore,
    'promemoria in ritardo',
  );
});

test('due postini insieme: ogni messaggio spedito una volta sola', async () => {
  const appuntamenti: string[] = [];
  for (let i = 0; i < 60; i += 1) appuntamenti.push(await appuntamento((await cliente(1)).id));
  finto.rispondi(async (r) => {
    await new Promise((ok) => setTimeout(ok, 5)); // un servizio push lento allarga la finestra
    return tuttoOk(r);
  });
  const [a, b] = [postino(), postino()];
  const presi = await Promise.all([a.giro(), b.giro(), a.giro(), b.giro()]);
  assert.equal(
    presi.reduce((s, g) => s + g.presi, 0),
    60,
  );
  const spediti = finto.messaggi().map((m) => m.data.appuntamento_id);
  assert.equal(spediti.length, 60);
  assert.deepEqual(new Set(spediti), new Set(appuntamenti));
  const [{ n }] = (await q<{ n: number }>(
    `select count(*)::int as n from private.coda_notifiche where tipo = 'confermata' and stato <> 'inviata'`,
  )) as [{ n: number }];
  assert.equal(n, 0);
});

test('email: chi ha un telefono non la riceve; gli avvisi del salone vanno su telefono ed email', async () => {
  const conTelefono = await cliente(1);
  const app = await appuntamento(conTelefono.id);
  await postino().giro();
  assert.equal(smtp.ricevute.length, 0);
  assert.equal(finto.messaggi().length, 1);

  await q(
    `update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = $1`,
    [app],
  );
  await postino().giro();
  assert.equal(finto.messaggi().length, 2);
  assert.equal(smtp.ricevute.length, 1);
  // L'email riporta il telefono del salone, letto dal lotto (migrazione 0027).
  const [imp] = await q<{ telefono: string | null }>(
    'select telefono from public.impostazioni_salone',
  );
  if (imp?.telefono) assert.ok(smtp.ricevute[0]?.grezza.includes(imp.telefono));
  const annullo = (await righe(app)).find((r) => r.tipo === 'annullata_dal_salone');
  assert.equal(annullo?.stato, 'inviata');
});

test('email rifiutata: definitiva senza riprova; server che chiede di riprovare: si riprova', async () => {
  const senza = await cliente(0);
  const app = await appuntamento(senza.id);
  smtp.rispondiRcpt('550 5.1.1 utente inesistente');
  await postino().giro();
  let [r] = await righe(app);
  assert.equal(r?.stato, 'fallita');
  assert.doesNotMatch(r?.errore ?? '', /@/);

  const altro = await cliente(0);
  const app2 = await appuntamento(altro.id);
  smtp.rispondiRcpt('451 4.7.1 riprova');
  await postino().giro();
  [r] = await righe(app2);
  assert.equal(r?.stato, 'in_attesa');
  assert.equal(r?.tentativi, 1);
});

test("avviso del salone: push partita ed email da riprovare, al giro dopo parte solo l'email", async () => {
  const c = await cliente(1);
  const app = await appuntamento(c.id);
  await postino().giro(); // la conferma, sul telefono
  await q(
    `update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = $1`,
    [app],
  );
  smtp.rispondiRcpt('451 4.7.1 riprova');
  await postino().giro();
  assert.equal(finto.messaggi().length, 2);
  let avviso = (await righe(app)).find((r) => r.tipo === 'annullata_dal_salone');
  assert.equal(avviso?.stato, 'in_attesa');
  assert.equal(avviso?.tentativi, 1);
  const [canali] = await q<{ push_fatta: boolean; email_fatta: boolean }>(
    `select push_fatta, email_fatta from private.coda_notifiche where appuntamento_id = $1 and tipo = 'annullata_dal_salone'`,
    [app],
  );
  assert.deepEqual(canali, { push_fatta: true, email_fatta: false });

  smtp.rispondiRcpt('250 ok');
  await q(`update private.coda_notifiche set invia_dopo = now() where appuntamento_id = $1`, [app]);
  await postino().giro();
  // Nessuna seconda push: solo l'email mancata.
  assert.equal(finto.messaggi().length, 2);
  assert.equal(smtp.ricevute.length, 1);
  avviso = (await righe(app)).find((r) => r.tipo === 'annullata_dal_salone');
  assert.equal(avviso?.stato, 'inviata');
});

test("ricevuta DeviceNotRegistered sull'unico telefono: la conferma riparte per email", async () => {
  const c = await cliente(1);
  const app = await appuntamento(c.id);
  await postino().giro();
  assert.equal(smtp.ricevute.length, 0);
  await q(`update private.ricevute_push set creata_il = now() - interval '16 minutes'`);
  const [{ ticket }] = (await q<{ ticket: string }>(
    'select ticket from private.ricevute_push',
  )) as [{ ticket: string }];
  finto.rispondi(() => ({
    stato: 200,
    corpo: { data: { [ticket]: { status: 'error', details: { error: 'DeviceNotRegistered' } } } },
  }));
  assert.equal(await postino().controllaRicevute(), 1);
  const [conferma] = await righe(app);
  assert.equal(conferma?.stato, 'in_attesa');

  finto.rispondi(tuttoOk);
  await postino().giro();
  assert.equal(smtp.ricevute.length, 1);
  assert.equal((await righe(app))[0]?.stato, 'inviata');
});

test('tetto del giorno: oltre, la push parte e l’email aspetta domani alle 8 senza tentativo', async () => {
  const [{ tetto }] = (await q<{ tetto: number }>(
    'select email_al_giorno as tetto from public.impostazioni_salone',
  )) as [{ tetto: number }];
  await q('update public.impostazioni_salone set email_al_giorno = 2');
  try {
    const clienti = [await cliente(0), await cliente(0), await cliente(1)];
    const app = [];
    for (const c of clienti) app.push(await appuntamento(c.id));
    await postino().giro(); // conferme: due email (i clienti senza telefono), una push
    assert.equal(smtp.ricevute.length, 2);
    // Il salone annulla il terzo: la push parte subito, l'email è oltre il tetto.
    await q(
      `update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = $1`,
      [app[2]],
    );
    await postino().giro();
    assert.equal(smtp.ricevute.length, 2);
    assert.equal(finto.messaggi().length, 2);
    const [r] = await q<{
      stato: string;
      tentativi: number;
      push_fatta: boolean;
      email_inviata_il: Date | null;
      ora_locale: string;
      giorni: number;
    }>(
      `select c.stato::text, c.tentativi, c.push_fatta, c.email_inviata_il,
              to_char(c.invia_dopo at time zone i.fuso_orario, 'HH24:MI') as ora_locale,
              (c.invia_dopo at time zone i.fuso_orario)::date - (now() at time zone i.fuso_orario)::date as giorni
       from private.coda_notifiche c, public.impostazioni_salone i
       where c.appuntamento_id = $1 and c.tipo = 'annullata_dal_salone'`,
      [app[2]],
    );
    assert.deepEqual(r, {
      stato: 'in_attesa',
      tentativi: 0,
      push_fatta: true,
      email_inviata_il: null,
      ora_locale: '08:00',
      giorni: 1,
    });
    const [{ contate }] = (await q<{ contate: number }>(
      `select private.email_inviate_il((now() at time zone fuso_orario)::date) as contate from public.impostazioni_salone`,
    )) as [{ contate: number }];
    assert.equal(contate, 2);

    // Il mattino dopo (qui: si sposta indietro il conteggio di ieri) parte solo l'email, con il
    // calendario che toglie l'evento.
    await q(
      `update private.coda_notifiche set email_inviata_il = email_inviata_il - interval '1 day'
       where email_inviata_il is not null`,
    );
    await q(`update private.coda_notifiche set invia_dopo = now() where appuntamento_id = $1`, [
      app[2],
    ]);
    await postino().giro();
    assert.equal(finto.messaggi().length, 2);
    assert.equal(smtp.ricevute.length, 3);
    assert.match(smtp.ricevute[2]?.grezza ?? '', /method=CANCEL/);
    assert.match(smtp.ricevute[2]?.grezza ?? '', new RegExp(`UID:${app[2]}@galluccio`));
    const annullo = (await righe(app[2]!)).find((x) => x.tipo === 'annullata_dal_salone');
    assert.equal(annullo?.stato, 'inviata');
  } finally {
    await q('update public.impostazioni_salone set email_al_giorno = $1', [tetto]);
  }
});

test('tetto del giorno: prima chi non ha telefoni, poi l’appuntamento più vicino', async () => {
  const [{ tetto }] = (await q<{ tetto: number }>(
    'select email_al_giorno as tetto from public.impostazioni_salone',
  )) as [{ tetto: number }];
  try {
    const conTelefono = await cliente(1);
    const lontano = await cliente(0);
    const vicino = await cliente(0);
    // Inseriti in quest'ordine, così i messaggi dell'annullamento nascono nello stesso ordine: il
    // primo senza telefono è quello con l'appuntamento più lontano.
    const app = [await appuntamento(conTelefono.id)];
    const [l] = await q<{ id: string }>(
      `insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
       values ($1, $2, $3, tstzrange(date_trunc('hour', now()) + interval '20 days', null, '[)'))
       returning id`,
      [lontano.id, barbiere, servizio],
    );
    app.push(l!.id, await appuntamento(vicino.id));
    await postino().giro(); // le conferme
    const prima = smtp.ricevute.length;
    // Resta posto per una sola email oggi.
    await q(
      `update public.impostazioni_salone set email_al_giorno =
         private.email_inviate_il((now() at time zone fuso_orario)::date) + 1`,
    );
    // Il salone annulla tutti e tre insieme, come una chiusura.
    await q(
      `update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone' where id = any($1::uuid[])`,
      [app],
    );
    await postino().giro();
    assert.equal(smtp.ricevute.length, prima + 1);
    assert.deepEqual(smtp.ricevute.at(-1)?.a, [`RCPT TO:<${vicino.id}@postino.test>`]);
    const attesa = await q<{ appuntamento_id: string; push_fatta: boolean; giorni: number }>(
      `select c.appuntamento_id, c.push_fatta,
              (c.invia_dopo at time zone i.fuso_orario)::date - (now() at time zone i.fuso_orario)::date as giorni
       from private.coda_notifiche c, public.impostazioni_salone i
       where c.tipo = 'annullata_dal_salone' and c.stato = 'in_attesa' and c.appuntamento_id = any($1::uuid[])
       order by c.appuntamento_id = $2 desc`,
      [app, app[0]],
    );
    // Chi ha il telefono ha la push; la sua email e quella del più lontano aspettano domani.
    assert.deepEqual(
      attesa.map((r) => [r.appuntamento_id, r.push_fatta, r.giorni]),
      [
        [app[0], true, 1],
        [app[1], false, 1],
      ],
    );
  } finally {
    await q('update public.impostazioni_salone set email_al_giorno = $1', [tetto]);
  }
});

// ---------------------------------------------------------------------------------------------
// Messaggi senza appuntamento (migrazione 0065)

test('carta piena: arriva sul telefono con i timbri, e la riga si chiude', async () => {
  const c = await cliente(1);
  const [carta] = await q<{ id: string }>('select id from public.carte where cliente_id = $1', [
    c.id,
  ]);
  await q(
    `insert into public.premi (carta_id, sconto_percento, testo, timbri_spesi)
     values ($1, 20, 'prova', 10)`,
    [carta!.id],
  );
  // I dieci minuti passati, e un fuso in cui adesso è mezzogiorno: niente ore di silenzio.
  await q(
    `update private.coda_notifiche set invia_dopo = now(), previsto_il = now() where destinatario_id = $1`,
    [c.id],
  );
  const [prima] = await q<{ fuso_orario: string }>(
    'select fuso_orario from public.impostazioni_salone',
  );
  const scarto = 12 - new Date().getUTCHours();
  try {
    await q('update public.impostazioni_salone set fuso_orario = $1', [
      `Etc/GMT${scarto > 0 ? '-' : '+'}${Math.abs(scarto)}`,
    ]);
    await postino().giro();
  } finally {
    await q('update public.impostazioni_salone set fuso_orario = $1', [prima!.fuso_orario]);
  }
  const arrivati = finto.messaggi().filter((m) => m.to === c.token[0]);
  assert.equal(arrivati.length, 1);
  assert.match(arrivati[0]!.body, /^Hai completato i 10 timbri\./);
  assert.deepEqual(arrivati[0]!.data, { tipo: 'premio_pronto' });
  const [riga] = await q(
    'select stato::text from private.coda_notifiche where destinatario_id = $1',
    [c.id],
  );
  assert.equal(riga!.stato, 'inviata');
});

test('giornata da confermare: telefono ed email al proprietario, una volta sola', async () => {
  const p = await cliente(1);
  const c = await cliente(0);
  await q(`insert into public.ruoli_utente (utente_id, ruolo) values ($1, 'proprietario')`, [p.id]);
  await q(
    `insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
     values ($1, $2, $3, tstzrange(now() - interval '2 hours', null, '[)'))`,
    [c.id, barbiere, servizio],
  );
  await q(`delete from private.coda_notifiche`);
  await q(
    `insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, previsto_il)
     select $1, 'fine_giornata', 'push_e_email',
            ((now() - interval '2 hours') at time zone fuso_orario)::date, now()
     from public.impostazioni_salone`,
    [p.id],
  );
  const pool = poolPostino();
  await postino(pool).giro();
  await postino(pool).giro();
  const arrivati = finto.messaggi().filter((m) => m.to === p.token[0]);
  assert.equal(arrivati.length, 1);
  assert.match(arrivati[0]!.body, /^Hai \d+ appuntament[io] da confermare\.$/);
  const [riga] = await q(
    'select stato::text, errore from private.coda_notifiche where destinatario_id = $1',
    [p.id],
  );
  assert.deepEqual(riga, { stato: 'inviata', errore: null });
  assert.equal(smtp.ricevute.length, 1);
  // Il ruolo del postino può davvero accodare da solo.
  assert.equal(typeof (await accodaPromemoriaConferma(pool)), 'number');
  await q('delete from public.ruoli_utente where utente_id = $1', [p.id]);
});

// ---------------------------------------------------------------------------------------------
// Avvisi ai clienti (migrazione 0086)

test('avviso: notifica a chi ha il telefono, email con il collegamento a chi non ce l’ha', async () => {
  const conTelefono = await cliente(1, true);
  const senza = await cliente(0, true);
  const senzaConsenso = await cliente(1);
  await q(`update auth.users set email_confirmed_at = now() where id = $1`, [senzaConsenso.id]);
  const [prima] = await q<{ fuso_orario: string; tetto: number }>(
    'select fuso_orario, email_promozionali_al_giorno as tetto from public.impostazioni_salone',
  );
  const scarto = 12 - new Date().getUTCHours();
  const [a] = await q<{ id: string }>(
    `insert into public.avvisi (titolo, testo, azione, email, a_chi, invia_il, richiesta)
     values ('Novità & <sorprese>', 'Ciao [nome], ti aspettiamo.', 'prenota', true, 'tutti', now(), gen_random_uuid())
     returning id`,
  );
  try {
    await q(
      'update public.impostazioni_salone set fuso_orario = $1, email_promozionali_al_giorno = 30',
      [`Etc/GMT${scarto > 0 ? '-' : '+'}${Math.abs(scarto)}`],
    );
    const pool = poolPostino();
    assert.ok((await accodaAvvisi(pool)) >= 2);
    await postino(pool, 'https://salone.test').giro();
    await accodaAvvisi(pool);
    await postino(pool, 'https://salone.test').giro();

    const push = finto.messaggi().filter((m) => m.to === conTelefono.token[0]);
    assert.equal(push.length, 1);
    assert.equal(push[0]!.body, 'Ciao Prova, ti aspettiamo.');
    assert.equal(push[0]!.channelId, 'novita');
    assert.equal(finto.messaggi().filter((m) => m.to === senzaConsenso.token[0]).length, 0);

    const email = smtp.ricevute.filter((e) => e.a.some((x) => x.includes(senza.id)));
    assert.equal(email.length, 1);
    const [g] = await q<{ gettone: string }>(
      'select gettone from private.disiscrizioni where cliente_id = $1',
      [senza.id],
    );
    assert.ok(
      email[0]!.grezza
        .replace(/\r\n\s+/g, ' ')
        .includes(`List-Unsubscribe: <https://salone.test/disiscrizione#g=${g!.gettone}>`),
    );
    const [stato] = await q('select stato::text from public.avvisi where id = $1', [a!.id]);
    assert.equal(stato!.stato, 'inviato');
  } finally {
    await q('delete from public.avvisi where id = $1', [a!.id]);
    await q(
      'update public.impostazioni_salone set fuso_orario = $1, email_promozionali_al_giorno = $2',
      [prima!.fuso_orario, prima!.tetto],
    );
  }
});
