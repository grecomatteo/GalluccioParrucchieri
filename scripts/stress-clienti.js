// Prova di robustezza dei clienti senza app e della ricerca (migrazione 0031), chiamata da
// scripts/stress-db.js.
// - Due barbieri creano insieme la stessa persona con lo stesso telefono (scritto in modi diversi):
//   nasce una scheda sola, l'altro riceve telefono_esistente; con crea_comunque ne nascono due.
// - cerca_clienti con 5.000 clienti dell'app e 3.000 schede senza app resta sotto i 20 ms, anche
//   con due lettere che trovano centinaia di persone e dopo che Postgres passa al piano generico.
// - La pulizia notturna insieme ad appuntamenti futuri sulle stesse schede: nessun appuntamento
//   futuro resta senza scheda.
'use strict';

const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const GIRI = 10;
const NOMI = [
  'Mario',
  'Marco',
  'Maria',
  'Luca',
  'Giulia',
  'Francesco',
  'Sara',
  'Andrea',
  'Chiara',
  'Matteo',
  'Nicolò',
  'Lorenzo',
  'Giorgia',
  'Alessandro',
  'Martina',
  'Davide',
  'Federica',
  'Simone',
  'Elena',
  'Gabriele',
];
const COGNOMI = [
  'Rossi',
  'Russo',
  'Ferrari',
  'Esposito',
  'Bianchi',
  'Romano',
  'Colombo',
  'Ricci',
  'Marino',
  'Greco',
  'Bruno',
  'Gallo',
  'Conti',
  'De Luca',
  'Mancini',
  'Costa',
  'Giordano',
  'Rizzo',
  'Lombardi',
  'Moretti',
  "D'Angelo",
  'Barbieri',
  'Fontana',
  'Santoro',
  'Mariani',
  'Rinaldi',
  'Caruso',
  'Ferrara',
  'Galli',
  'Martini',
];

async function schedeInParallelo({ psql, query, q, verifica, conta }) {
  let doppie = 0;
  let mancanti = 0;
  let comunque = 0;
  const inattesi = {};
  const creata = (nome, telefono, forza = false) =>
    `select private.crea_cliente_senza_app(${q(nome)}, 'Parallelo', ${q(telefono)}, ${forza});`;
  try {
    for (let giro = 0; giro < GIRI; giro += 1) {
      const numero = `+39 340 ${String(1000000 + giro).padStart(7, '0')}`;
      const via = new Date(Date.now() + 800).toISOString();
      const attesa = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
      // Stesso numero, scritto con e senza spazi: il lock è sulle cifre, non sul testo.
      const esiti = await Promise.all([
        psql(attesa + creata('Stress Doppio', numero)),
        psql(attesa + creata('Stress Doppio', numero.replace(/\s/g, ''))),
      ]);
      for (const [errore, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n')))) {
        if (!/ce l'ha già un cliente/.test(errore)) inattesi[errore] = (inattesi[errore] ?? 0) + n;
      }
      const schede = Number(
        query(
          `select count(*) from public.clienti_senza_app where telefono = ${q(numero.replace(/\s/g, ''))}`,
        )[0],
      );
      if (schede > 1) doppie += 1;
      if (schede === 0) mancanti += 1;
      // Padre e figlio: con crea_comunque ne nascono due, anche insieme.
      await Promise.all([
        psql(attesa + creata('Stress Figlio', numero, true)),
        psql(attesa + creata('Stress Figlio', numero, true)),
      ]);
      const tutte = Number(
        query(
          `select count(*) from public.clienti_senza_app where telefono = ${q(numero.replace(/\s/g, ''))}`,
        )[0],
      );
      if (tutte === schede + 2) comunque += 1;
    }
  } finally {
    query(`delete from public.clienti_senza_app where cognome = 'Parallelo';`);
  }
  verifica(
    doppie === 0 && mancanti === 0,
    'schede: due barbieri che creano insieme la stessa persona ne creano una sola',
    `${doppie} doppie, ${mancanti} mancanti su ${GIRI}`,
  );
  verifica(
    comunque === GIRI,
    'schede: con crea_comunque nascono tutte e due (stesso telefono)',
    `${comunque}/${GIRI}`,
  );
  verifica(
    Object.keys(inattesi).length === 0,
    'schede: nessun errore inatteso né stallo',
    JSON.stringify(inattesi),
  );
}

// La pulizia notturna mentre il salone segna appuntamenti futuri su schede ferme da 25 mesi: o la
// scheda sparisce prima (l'appuntamento fallisce sulla chiave esterna) o resta con il suo
// appuntamento. Mai un appuntamento futuro rimasto senza scheda.
async function puliziaEPrenotazioni({ dati, psql, query, q, verifica }) {
  const SCHEDE = 30;
  let orfani = 0;
  let salvate = 0;
  let tolte = 0;
  const inattesi = [];
  try {
    for (let giro = 0; giro < 4; giro += 1) {
      const schede = query(`
insert into public.clienti_senza_app (nome, cognome, creato_il)
select 'Stress Vecchia', 'Pulizia ' || i, now() - interval '25 months'
from generate_series(1, ${SCHEDE}) i
returning id;`);
      // La carta nasce con la scheda: si invecchia con lei (0106).
      query(
        `update public.carte set creata_il = now() - interval '25 months' where cliente_senza_app_id = any (array[${schede.map(q).join(',')}]::uuid[]);`,
      );
      const via = new Date(Date.now() + 800).toISOString();
      const alVia = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
      const esiti = await Promise.all([
        psql(
          `${alVia}select private.pulisci_clienti_senza_app() \\g /dev/null\nselect private.pulisci_clienti_senza_app() \\g /dev/null`,
        ),
        psql(`${alVia}select private.pulisci_clienti_senza_app() \\g /dev/null`),
        ...schede.map((s, i) =>
          psql(`${alVia}insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (${q(s)}, ${q(dati.barbieri[0])}, ${q(dati.servizi[1])},
        tstzrange(date_trunc('hour', now()) + make_interval(days => ${700 + giro * SCHEDE + i}), null, '[)'));`),
        ),
      ]);
      for (const riga of esiti.flatMap((e) => e.err.split('\n'))) {
        if (
          /ERROR/.test(riga) &&
          !/appuntamenti_cliente_senza_app_id_fkey|violates foreign key/.test(riga)
        ) {
          inattesi.push(riga);
        }
      }
      const [o, s, t] = query(`
select count(*) filter (where a.cliente_senza_app_id is null and a.cliente_id is null)
from public.appuntamenti a
where a.barbiere_id = ${q(dati.barbieri[0])} and lower(a.periodo) > now() + interval '690 days';
select count(*) from public.clienti_senza_app where nome = 'Stress Vecchia';
select ${SCHEDE} - count(*) from public.clienti_senza_app where id = any (array[${schede.map(q).join(',')}]::uuid[]);`);
      orfani += Number(o);
      salvate += Number(s);
      tolte += Number(t);
      query(`delete from public.appuntamenti where barbiere_id = ${q(dati.barbieri[0])} and lower(periodo) > now() + interval '690 days';
delete from public.clienti_senza_app where nome = 'Stress Vecchia';`);
    }
  } finally {
    query(`delete from public.appuntamenti where barbiere_id = ${q(dati.barbieri[0])} and lower(periodo) > now() + interval '690 days';
delete from public.clienti_senza_app where nome = 'Stress Vecchia';`);
  }
  verifica(
    orfani === 0 && inattesi.length === 0,
    'schede: pulizia notturna insieme ad appuntamenti futuri sulle stesse schede: nessun appuntamento futuro resta senza scheda',
    `orfani ${orfani}, schede salvate ${salvate}, tolte ${tolte}, errori inattesi ${inattesi.slice(0, 3).join(' / ')}`,
  );
}

function prestazioniRicerca({ dati, query, come, q, verifica }) {
  // 5.000 clienti dell'app (account @stress.test, tolti dalla pulizia finale) e 3.000 schede.
  query(`
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'ricerca' || i || '@stress.test',
       jsonb_build_object('nome', (array[${NOMI.map(q).join(',')}])[1 + i % ${NOMI.length}],
                          'cognome', (array[${COGNOMI.map(q).join(',')}])[1 + (i / ${NOMI.length}) % ${COGNOMI.length}]),
       '{}', now(), now()
from generate_series(1, 5000) i;
update public.profili p set telefono = '+39 3' || lpad((abs(hashtext(p.id::text)) % 1000000000)::text, 9, '0')
from auth.users u where u.id = p.id and u.email like 'ricerca%@stress.test';`);
  const schede = query(`
insert into public.clienti_senza_app (nome, cognome, telefono)
select (array[${NOMI.map(q).join(',')}])[1 + (i * 7) % ${NOMI.length}],
       (array[${COGNOMI.map(q).join(',')}])[1 + (i * 3) % ${COGNOMI.length}],
       case when i % 3 = 0 then null else '+393' || lpad((i * 7919 % 1000000000)::text, 9, '0') end
from generate_series(1, 3000) i
returning id;`);
  try {
    // Un po' di storico per i conteggi e l'ordine: un appuntamento svolto ogni 10 schede.
    query(`
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
select s, ${q(dati.barbieri[0])}, ${q(dati.servizi[1])},
       tstzrange(date_trunc('day', now()) - interval '2000 days' + n * interval '1 hour',
                 date_trunc('day', now()) - interval '2000 days' + n * interval '1 hour' + interval '30 minutes'),
       'svolto'
from unnest(array[${schede.map(q).join(',')}]::uuid[]) with ordinality x (s, n)
where n % 10 = 0;
-- Le carte hanno l'età delle schede ferme, o la pulizia non ne toglierebbe nessuna (0106).
update public.carte set creata_il = now() - interval '2000 days' where cliente_senza_app_id = any (array[${schede.map(q).join(',')}]::uuid[]);
-- Come farebbe l'autovacuum in esercizio: statistiche e mappa di visibilità aggiornate.
vacuum (analyze) public.profili;
vacuum (analyze) public.clienti_senza_app;
vacuum (analyze) public.carte;
vacuum (analyze) public.appuntamenti;`);
    const misura = (testo) =>
      misuraEntro(soglia(20), () =>
        mediana(
          tempiDa(
            query(
              come(
                dati.proprietario,
                copioneTempi(`select * from public.cerca_clienti(${q(testo)})`, { volte: 9 }),
              ),
            ),
          ),
        ),
      );
    const casi = {
      ma: misura('ma'),
      mar: misura('mar'),
      'rossi m': misura('rossi m'),
      dangel: misura("d'angel"),
      '340 12': misura('340 12'),
      zzz: misura('zzz'),
    };
    console.log(
      `     cerca_clienti con 5.000 clienti dell'app e 3.000 senza app: ${Object.entries(casi)
        .map(([t, { ms }]) => `"${t}" ${ms} ms`)
        .join(', ')} (mediane)`,
    );
    // La pulizia notturna con lo storico sbilanciato (migliaia di appuntamenti sulla scheda del
    // banco): una lettura degli appuntamenti per scheda costerebbe secondi. Annullata ogni volta.
    // La ricerca costa circa 6 ms: il resto è togliere davvero le 300 schede con lo storico vecchio e,
    // dalla 0053, le loro carte con timbri e premi (80–145 ms in tutto, una volta per notte).
    const pulizia = misuraEntro(soglia(200), () =>
      mediana(
        tempiDa(
          query(
            copioneTempi('begin;\nselect private.pulisci_clienti_senza_app();\nrollback', {
              volte: 5,
            }),
          ),
        ),
      ),
    );
    console.log(`     pulizia notturna delle schede con 3.000 schede: ${pulizia.ms} ms (mediana)`);
    verifica(pulizia.ok, 'pulizia notturna delle schede sotto i 200 ms', pulizia.dettaglio);
    const lente = Object.entries(casi).filter(([, tempo]) => !tempo.ok);
    verifica(
      lente.length === 0,
      'cerca_clienti sotto i 20 ms con 8.000 persone',
      lente.map(([testo, { dettaglio }]) => `"${testo}" ${dettaglio}`).join('; ') ||
        `peggiore ${Math.max(...Object.values(casi).map(({ ms }) => ms))} ms, soglia ${soglia(20)} ms`,
    );
    prestazioniElenco({ dati, query, come, q, verifica }, schede);
  } finally {
    query(`delete from public.appuntamenti where cliente_senza_app_id = any (array[${schede.map(q).join(',')}]::uuid[]);
delete from public.clienti_senza_app where id = any (array[${schede.map(q).join(',')}]::uuid[]);
create temporary table ricerca_via as select id from auth.users where email like 'ricerca%@stress.test';
delete from auth.users where id in (select id from ricerca_via);
delete from private.account_eliminati where id in (select id from ricerca_via);`);
  }
}

/** Elenco, scheda e storico (0056), con le 8.000 persone di prestazioniRicerca. */
function prestazioniElenco({ dati, query, come, q, verifica }, schede) {
  // Uno su dieci con uno sconto pronto.
  query(`select private.muovi_carta(c.id, 'a_mano', 12) from public.carte c
where c.cliente_senza_app_id = any (array[${schede
    .filter((_, i) => i % 10 === 0)
    .map(q)
    .join(',')}]::uuid[]) \\g /dev/null
vacuum (analyze) public.carte;
vacuum (analyze) public.premi;`);
  // Dove comincia la pagina 50: la chiave della riga 2.450.
  const [pagina50] = query(`select jsonb_build_object('nome', x.chiave, 'id', x.id) from (
  select private.chiave_nome(nome_normalizzato, cognome_normalizzato) collate "C" as chiave, id from public.profili
  union all
  select private.chiave_nome(nome_normalizzato, cognome_normalizzato), id from public.clienti_senza_app
) x order by x.chiave, x.id offset 2449 limit 1`);
  // La scheda del banco: migliaia di appuntamenti, molto oltre un cliente vero.
  const banco = dati.bancoDi(dati.barbieri[0]);
  const [quanti] = query(
    `select count(*) from public.appuntamenti where cliente_senza_app_id = ${q(banco)}`,
  );
  const elenco = (testo, filtro, dopo = 'null') =>
    `select public.elenco_clienti(${q(testo)}, ${q(filtro)}, ${dopo})`;
  for (const [nome, sql, limite] of [
    ['elenco_clienti, prima pagina', elenco('', 'tutti'), 30],
    ['elenco_clienti, pagina 50', elenco('', 'tutti', `${q(pagina50)}::jsonb`), 30],
    ['elenco_clienti, sconto pronto', elenco('', 'premio_pronto'), 30],
    ['elenco_clienti, "mar" senza app', elenco('mar', 'senza_app'), 30],
    ['scheda_cliente', `select public.scheda_cliente(${q(schede[9])})`, 20],
    ['storico_cliente', `select public.storico_cliente(${q(schede[9])})`, 25],
    [`scheda_cliente con ${quanti} appuntamenti`, `select public.scheda_cliente(${q(banco)})`, 20],
    [
      `storico_cliente con ${quanti} appuntamenti`,
      `select public.storico_cliente(${q(banco)})`,
      25,
    ],
  ]) {
    const tempo = misuraEntro(soglia(limite), () =>
      mediana(tempiDa(query(come(dati.proprietario, copioneTempi(sql))))),
    );
    verifica(tempo.ok, `${nome} sotto i ${soglia(limite)} ms`, tempo.dettaglio);
  }
}

module.exports = { schedeInParallelo, puliziaEPrenotazioni, prestazioniRicerca };
