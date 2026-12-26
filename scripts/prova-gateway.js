// Prova dell'indirizzo dei calendari collegati (migrazione 0088, ADR 0008) attraverso il gateway di
// produzione: Envoy e PostgREST nelle versioni di infra/compose.yml e con la loro configurazione,
// davanti al database locale. Il Supabase locale ha un gateway diverso e questi errori non li vede.
//
// Uso: npm run gateway:prova (con il Supabase locale acceso). Lavora solo su dati suoi (nomi
// "Stress …", utente @stress.test) e alla fine toglie dati, container e rete.
'use strict';

const { spawn, spawnSync } = require('node:child_process');
const { createHash, createHmac, randomBytes, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const ICAL = require('ical.js');

const RADICE = path.join(__dirname, '..');
const leggi = (...parti) => readFileSync(path.join(RADICE, ...parti), 'utf8');
const compose = leggi('infra', 'compose.yml');
const progetto = /"project_id"\s*:\s*"([^"]+)"/.exec(leggi('supabase', 'config.jsonc'))[1];
const database = process.env.DB_CONTAINER || `supabase_db_${progetto}`;
const RETE = 'prova-gateway';
const REST = 'prova-gateway-rest';
const GATEWAY = 'prova-gateway-envoy';
// Il gateway passa la chiave a PostgREST come JWT: quella pubblica è vera, con un segreto di questo giro.
const SEGRETO = randomBytes(32).toString('hex');
const base64 = (dati) => Buffer.from(dati).toString('base64url');
const corpo = `${base64('{"alg":"HS256","typ":"JWT"}')}.${base64('{"role":"anon"}')}`;
const CHIAVE = `${corpo}.${createHmac('sha256', SEGRETO).update(corpo).digest('base64url')}`;
const SERVIZIO = 'Stress taglio, barba; e "sfumatura" perché così la riga è più lunga di 75 byte';

function docker(argomenti, { input, tollera = false } = {}) {
  const r = spawnSync('docker', argomenti, {
    input,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  });
  if (r.status !== 0 && !tollera)
    throw new Error(`docker ${argomenti.slice(0, 3).join(' ')}: ${r.error ?? r.stderr}`);
  return `${r.stdout ?? ''}${argomenti[0] === 'logs' ? (r.stderr ?? '') : ''}`;
}
const query = (sql) =>
  docker(['exec', '-i', database, 'psql', '-U', 'postgres', '-XqtA', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
  })
    .trim()
    .split('\n');

function immagine(nome) {
  const trovata = new RegExp(`image: (${nome}:\\S+)`).exec(compose)?.[1];
  if (!trovata) throw new Error(`immagine ${nome} non trovata in infra/compose.yml`);
  return trovata;
}

// Lo stesso livello del registro della produzione: è quello che tiene fuori il gettone.
const LIVELLO_REGISTRO = /PGRST_LOG_LEVEL: (\S+)/.exec(compose)?.[1] ?? 'error';

/** fetch riscrive da solo `..`: qui il percorso parte così com'è scritto. */
const statoGrezzo = (indirizzo, dove) =>
  new Promise((ok, ko) => {
    const { hostname, port } = new URL(indirizzo);
    http
      .request({ hostname, port, path: dove }, (r) => {
        r.resume();
        r.on('end', () => ok(r.statusCode));
      })
      .on('error', ko)
      .end();
  });

/** Tiene ferma la tabella dei calendari finché non si chiama la funzione restituita. */
async function fermaCalendari() {
  const psql = spawn('docker', ['exec', '-i', database, 'psql', '-U', 'postgres', '-XqtA']);
  const finito = new Promise((ok) => psql.on('close', ok));
  psql.stdin.write(
    `begin; lock table private.calendari_collegati in access exclusive mode; select 'ferma';\n`,
  );
  await new Promise((ok, ko) => {
    psql.stdout.once('data', ok);
    psql.once('close', () => ko(new Error('la tabella dei calendari non si è fermata')));
  });
  return () => {
    psql.stdin.end('rollback;\n');
    return finito;
  };
}

let problemi = 0;
function verifica(condizione, descrizione, dettaglio = '') {
  console.log(
    `${condizione ? 'ok  ' : 'NO  '} ${descrizione}${dettaglio ? ` (${dettaglio})` : ''}`,
  );
  if (!condizione) problemi += 1;
}

const PULIZIA = `
create temp table nostri as select id from auth.users where email = 'gateway@stress.test';
delete from public.appuntamenti where barbiere_id in (select id from public.barbieri where nome = 'Stress gateway');
delete from auth.users where id in (select id from nostri);
delete from public.barbieri where nome = 'Stress gateway';
delete from public.servizi where nome like 'Stress taglio, barba%';
delete from private.account_eliminati where id in (select id from nostri);`;

function pulisci() {
  docker(['rm', '-f', GATEWAY, REST], { tollera: true });
  docker(['network', 'rm', RETE], { tollera: true });
  query(PULIZIA);
}

/** Un barbiere con il suo calendario e tre appuntamenti, uno annullato. */
function dati(gettone) {
  const utente = randomUUID();
  const impronta = createHash('sha256').update(gettone).digest('hex');
  return query(`begin;
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ('${utente}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'gateway@stress.test', '{"nome": "Stress"}', '{}', now(), now());
insert into public.ruoli_utente (utente_id, ruolo) values ('${utente}', 'barbiere');
insert into public.barbieri (nome, attivo) values ('Stress gateway', true);
insert into private.account_barbieri (barbiere_id, utente_id) select id, '${utente}' from public.barbieri where nome = 'Stress gateway';
insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values ('${SERVIZIO}', 30, 1800);
insert into private.calendari_collegati (persona_id, barbiere_id, nome, impronta)
select '${utente}', id, 'Prova', '\\x${impronta}' from public.barbieri where nome = 'Stress gateway';
set local session_replication_role = replica;
insert into public.appuntamenti (barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, motivo_annullamento)
select b.id, s.id, tstzrange(t, t + interval '30 minutes'), 1800, (case when n = 3 then 'annullato' else 'prenotato' end)::public.stato_appuntamento,
       case when n = 3 then 'disdetta_cliente'::public.motivo_annullamento end
from public.barbieri b, public.servizi s, generate_series(1, 3) n, lateral (select date_trunc('hour', now()) + n * interval '1 day') x (t)
where b.nome = 'Stress gateway' and s.nome = '${SERVIZIO}';
commit;
select a.id || ' ' || to_char(lower(a.periodo) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
from public.appuntamenti a join public.barbieri b on b.id = a.barbiere_id
where b.nome = 'Stress gateway' and a.stato <> 'annullato' order by lower(a.periodo);`).map((r) =>
    r.split(' '),
  );
}

async function accendi() {
  const rete = docker([
    'inspect',
    '-f',
    '{{range $nome, $_ := .NetworkSettings.Networks}}{{$nome}}{{end}}',
    database,
  ]).trim();
  docker(['network', 'create', RETE]);
  docker([
    'run',
    '-d',
    '--name',
    REST,
    '--network',
    rete,
    '-e',
    `PGRST_DB_URI=postgres://authenticator:postgres@${database}:5432/postgres`,
    '-e',
    'PGRST_DB_SCHEMAS=public',
    '-e',
    'PGRST_DB_ANON_ROLE=anon',
    '-e',
    `PGRST_JWT_SECRET=${SEGRETO}`,
    '-e',
    `PGRST_LOG_LEVEL=${LIVELLO_REGISTRO}`,
    immagine('postgrest/postgrest'),
  ]);
  docker(['network', 'connect', '--alias', 'rest', RETE, REST]);
  const envoy = (file) =>
    path.join(process.env.CARTELLA_ENVOY || path.join(RADICE, 'infra/supabase/api/envoy'), file);
  docker([
    'run',
    '-d',
    '--name',
    GATEWAY,
    '--network',
    RETE,
    '-p',
    '127.0.0.1::8000',
    ...['envoy.yaml', 'cds.yaml', 'lds.template.yaml'].flatMap((f) => [
      '-v',
      `${envoy(f)}:/etc/envoy/${f}:ro`,
    ]),
    '-v',
    `${envoy('docker-entrypoint.sh')}:/docker-entrypoint.sh:ro`,
    '-e',
    `ANON_KEY=${CHIAVE}`,
    '-e',
    'SERVICE_ROLE_KEY=chiave-segreta-di-prova',
    '-e',
    'DASHBOARD_USERNAME=prova',
    '-e',
    'DASHBOARD_PASSWORD=prova',
    '--entrypoint',
    '/bin/sh',
    immagine('envoyproxy/envoy'),
    '/docker-entrypoint.sh',
  ]);
  const porta = docker(['port', GATEWAY, '8000']).trim().split(':').pop();
  const indirizzo = `http://127.0.0.1:${porta}`;
  // Pronto quando il gateway arriva fino al database con la chiave.
  for (let i = 0; i < 60; i += 1) {
    const risposta = await fetch(`${indirizzo}/rest/v1/servizi?select=id&limit=1`, {
      headers: { apikey: CHIAVE },
    }).catch(() => null);
    if (risposta?.status === 200) return indirizzo;
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw new Error(`il gateway non risponde:\n${docker(['logs', '--tail', '20', GATEWAY])}`);
}

async function main() {
  const inizio = String(Math.floor(Date.now() / 1000));
  const gettone = randomBytes(32).toString('hex');
  const attesi = dati(gettone);
  const base = await accendi();
  const file = `${base}/rest/v1/rpc/calendario`;

  // I calendari chiedono ognuno a modo suo: con */*, con text/calendar o senza dire niente di utile.
  for (const accept of ['*/*', 'text/calendar', 'text/html,application/json;q=0.9']) {
    const r = await fetch(`${file}?g=${gettone}`, { headers: { accept } });
    verifica(
      r.status === 200 &&
        r.headers.get('content-type') === 'text/calendar; charset=utf-8' &&
        r.headers.get('cache-control') === 'no-store',
      `senza chiave, Accept "${accept}": 200 con text/calendar e no-store`,
      `${r.status} ${r.headers.get('content-type')} ${r.headers.get('cache-control')}`,
    );
  }

  const testo = await (await fetch(`${file}?g=${gettone}`)).text();
  const eventi = new ICAL.Component(ICAL.parse(testo))
    .getAllSubcomponents('vevent')
    .map((v) => new ICAL.Event(v));
  verifica(
    JSON.stringify(eventi.map((e) => [e.uid, e.startDate.toString()])) === JSON.stringify(attesi) &&
      eventi.every(
        (e) => e.summary === `${SERVIZIO} · 30 min` && e.duration.toSeconds() === 30 * 60,
      ),
    'un lettore iCalendar vero ritrova appuntamenti, ore e testo intero, senza quello annullato',
    `${eventi.length} eventi, "${eventi[0]?.summary}"`,
  );

  const testa = await fetch(`${file}?g=${gettone}`, { method: 'HEAD' });
  verifica(testa.status === 200, 'HEAD risponde come GET', String(testa.status));

  const rifiuti = await Promise.all(
    [`?g=${'0'.repeat(64)}`, '?g=', '', `?g=${gettone.toUpperCase()}`, '?g=%25'].map(async (g) => {
      const r = await fetch(file + g);
      return `${r.status} ${r.headers.get('content-type')} ${await r.text()}`;
    }),
  );
  verifica(
    new Set(rifiuti).size === 1 && rifiuti[0].startsWith('404 '),
    'gettone sbagliato, vuoto o mancante: sempre lo stesso 404',
    rifiuti[0],
  );

  const chiusi = await Promise.all(
    [
      ['GET', '/rest/v1/rpc/miei_calendari'],
      ['GET', '/rest/v1/barbieri'],
      ['GET', '/rest/v1/'],
      ['GET', `/rest/v1/rpc/calendario/?g=${gettone}`],
      ['GET', `/rest/v1/rpc/calendario2?g=${gettone}`],
      ['POST', '/rest/v1/rpc/calendario'],
      ['DELETE', `/rest/v1/rpc/calendario?g=${gettone}`],
    ].map(async ([method, dove]) => `${method} ${(await fetch(base + dove, { method })).status}`),
  );
  verifica(
    chiusi.every((r) => r.endsWith(' 401')),
    'senza chiave tutto il resto resta chiuso: altre funzioni, tabelle, altri metodi',
    chiusi.join(', '),
  );

  const giri = [
    ['/rest/v1/rpc/calendario/../miei_calendari', 401],
    ['/rest/v1/rpc/calendario/%2e%2e/miei_calendari', 401],
    ['/rest/v1/rpc//miei_calendari', 401],
    ['/rest/v1/rpc/calendario%2f..%2fmiei_calendari', 400],
  ];
  const usciti = await Promise.all(giri.map(([dove]) => statoGrezzo(base, dove)));
  verifica(
    usciti.every((stato, i) => stato === giri[i][1]),
    'dalla rotta aperta non si esce con .., // o le loro forme codificate',
    usciti.join(', '),
  );

  // Una lettura che scade risponde 500: è il caso in cui PostgREST scriverebbe tutto l'indirizzo.
  const libera = await fermaCalendari();
  const scaduta = await fetch(`${file}?g=${gettone}`).finally(libera);
  verifica(
    scaduta.status >= 500 && !(await scaduta.text()).includes(gettone),
    'database fermo: errore del server, senza il gettone nella risposta',
    String(scaduta.status),
  );

  // Envoy scrive il registro a blocchi: si aspetta che ci siano tutte le richieste.
  let registro = '';
  for (let i = 0; i < 30 && !registro.includes('DELETE'); i += 1) {
    await new Promise((ok) => setTimeout(ok, 500));
    registro = docker(['logs', GATEWAY]);
  }
  verifica(
    registro.includes('GET /rest/v1/rpc/calendario HTTP') && registro.includes('DELETE'),
    'il registro del gateway dice quale percorso è stato chiesto',
  );
  for (const [nome, righe] of [
    ['del gateway', registro],
    ['di PostgREST', docker(['logs', REST])],
    ['del database', docker(['logs', '--since', inizio, database])],
  ])
    verifica(!righe.toLowerCase().includes(gettone), `nel registro ${nome} il gettone non c'è`);
}

pulisci();
main()
  .catch((errore) => {
    console.error(errore);
    problemi += 1;
  })
  .finally(() => {
    pulisci();
    console.log(problemi ? `\n${problemi} controlli falliti` : '\nTutti i controlli sono passati');
    process.exitCode = problemi ? 1 : 0;
  });
