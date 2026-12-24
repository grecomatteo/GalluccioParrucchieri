// Prova di robustezza di orari e accessi dal gestionale (migrazione 0037), lanciata da
// scripts/stress-db.js.
//
// 1. Orario salvato contro prenotazioni: il proprietario salva 20 volte la settimana tipo di un
//    barbiere con salva_orario, alternando "senza pausa" (9–19) e "con la pausa" (9–13, 15–19),
//    mentre 30 clienti prenotano nella pausa dello stesso giorno. Solo errori previsti (niente
//    stalli); nessuna prenotazione fuori da 9–19; l'ultimo salvataggio "con la pausa" dice
//    esattamente quante prenotazioni lascia fuori, e sono quelle che poi elenca
//    appuntamenti_fuori_orario (revisione del piano, M7).
// 2. Disattivazione contro prenotazioni: a ogni giro il proprietario disattiva un barbiere nello
//    stesso istante in cui alcuni clienti lo prenotano. O la disattivazione è rifiutata
//    (appuntamenti_futuri) o nessuna prenotazione entra: mai un appuntamento futuro di un barbiere
//    disattivato (T3-12, revisione I4).
// 3. Accessi dello staff in parallelo: a ogni giro due proprietari, gli unici, si tolgono a
//    vicenda (togli_staff e aggiungi_staff da barbiere) mentre uno dei due elimina l'account e un
//    terzo account riceve il ruolo. Resta sempre almeno un proprietario (lock "staff"), nessuno
//    stallo, il registro ha una riga per ogni cambiamento riuscito.
// 4. "Tieni" contro cambi d'orario (revisione R1): un barbiere dello staff preme "Tieni" su 8
//    appuntamenti nella pausa mentre il proprietario alterna "senza pausa" e "con la pausa". Tieni
//    segna solo chi è fuori in quell'istante, quindi alla fine (ultimo salvataggio "con la pausa")
//    ogni appuntamento della pausa è o tenuto o tra i fuori orario elencati, e il conto torna;
//    niente stalli né errori inattesi.
// 5. Tempi: salva_orario con 60 giorni di appuntamenti che finiscono fuori orario sotto i 100 ms.
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const CLIENTI = 30;
const SALVATAGGI = 20;
const GIRI_DISATTIVA = 10;
const GIRI_STAFF = 8;

const fuso = '(select fuso_orario from public.impostazioni_salone)';
const settimana = (fasce) =>
  JSON.stringify(
    [1, 2, 3, 4, 5, 6, 7].flatMap((giorno) =>
      fasce.map(([inizio, fine]) => ({ giorno, inizio, fine })),
    ),
  );
const SENZA_PAUSA = settimana([['09:00', '19:00']]);
const CON_PAUSA = settimana([
  ['09:00', '13:00'],
  ['15:00', '19:00'],
]);

function creaAccount(query, q, email) {
  const id = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${q(email)}, now(), '{"nome":"Stress"}', '{}', now(), now());`);
  return id;
}

function creaBarbiere(query, q, nome, servizi) {
  const [barbiere] = query(
    `insert into public.barbieri (nome, attivo) values (${q(nome)}, true) returning id;`,
  );
  query(`
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select ${q(barbiere)}, s from unnest(array[${servizi.map(q).join(',')}]::uuid[]) s;
delete from public.orari_settimanali where barbiere_id = ${q(barbiere)};
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select ${q(barbiere)}, g, '09:00', '19:00' from generate_series(1, 7) g;`);
  return barbiere;
}

function togliBarbiere(query, q, barbiere) {
  query(`
delete from public.appuntamenti where barbiere_id = ${q(barbiere)};
delete from public.barbieri where id = ${q(barbiere)};`);
}

const alVia = (q, ms) => {
  const via = new Date(Date.now() + ms).toISOString();
  return `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
};

async function orarioSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const servizi = dati.servizi.slice(0, 2); // 15 e 30 minuti
  const barbiere = creaBarbiere(query, q, 'Stress Orari', servizi);
  try {
    const giorno = query(
      `select (now() at time zone fuso_orario)::date + 10 from public.impostazioni_salone`,
    )[0];
    const attesa = alVia(q, 3000);

    // Il proprietario: alterna le due settimane, con la conferma; finisce "con la pausa". Ogni
    // salvataggio stampa una riga "salvato:<settimana>:<lasciati fuori>".
    let copione = attesa;
    for (let i = 0; i < SALVATAGGI; i += 1) {
      const conPausa = i % 2 === 1;
      copione += come(
        dati.proprietario,
        `select 'salvato:${conPausa ? 'pausa' : 'piena'}:' || public.salva_orario(${q(barbiere)}, null, ${q(
          conPausa ? CON_PAUSA : SENZA_PAUSA,
        )}, true);`,
      );
      copione += `select pg_sleep(${(Math.random() * 0.06).toFixed(3)}) \\g /dev/null\n`;
    }

    const tentativi = (cliente, servizio) => {
      const claims = q(JSON.stringify({ sub: cliente, role: 'authenticated' }));
      let sql = `select set_config('request.jwt.claims', ${claims}, false), set_config('role', 'authenticated', false) \\g /dev/null\n${attesa}`;
      for (let t = 0; t < 5; t += 1) {
        const minuti = 13 * 60 + 15 * Math.floor(Math.random() * 8); // 13:00–14:45
        const scelto =
          Math.random() < 0.5
            ? `(select inizio from public.orari_liberi(${q(servizio)}, ${q(barbiere)}, ${q(giorno)}, 1)
                where (inizio at time zone ${fuso})::time between '13:00' and '14:45'
                order by random() limit 1)`
            : `((${q(giorno)}::date + make_time(${Math.floor(minuti / 60)}, ${minuti % 60}, 0)) at time zone ${fuso})`;
        sql += `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
select ${q(barbiere)}, ${q(servizio)}, tstzrange(x.t, null, '[)') from (select ${scelto} as t) x where x.t is not null;
select pg_sleep(${(Math.random() * 0.05).toFixed(3)}) \\g /dev/null\n`;
      }
      return sql;
    };
    // Clienti nuovi: quelli della prova li usano (e alcuni li eliminano) gli scenari prima.
    const clienti = Array.from({ length: CLIENTI }, (_, i) =>
      creaAccount(query, q, `orari-${i}@stress.test`),
    );
    const [proprietario, ...altri] = await Promise.all([
      psql(copione, ['-tA']),
      ...clienti.map((cliente, i) => psql(tentativi(cliente, servizi[i % 2]))),
    ]);

    const previsti =
      /niente_sovrapposizioni|Il barbiere non lavora in questo orario|Hai già un appuntamento/;
    const inattesi = Object.entries(
      conta([proprietario, ...altri].map((e) => e.err).join('\n')),
    ).filter(([messaggio]) => !previsti.test(messaggio));
    for (const [messaggio, n] of inattesi.slice(0, 3)) console.log(`       ${n}× ${messaggio}`);
    const salvati = proprietario.out.split('\n').filter((r) => r.startsWith('salvato:'));
    verifica(
      inattesi.length === 0 && salvati.length === SALVATAGGI,
      `${SALVATAGGI} salvataggi della settimana tipo mentre ${CLIENTI} clienti prenotano: tutti riusciti, solo errori previsti`,
      `${salvati.length} salvati${inattesi.length ? `, ${inattesi.length} errori inattesi` : ''}`,
    );

    const [fuori, nellaPausa] = query(`
select count(*) filter (where (lower(a.periodo) at time zone i.fuso_orario)::time < '09:00'
                          or (upper(a.periodo) at time zone i.fuso_orario) > ${q(giorno)}::date + time '19:00'),
       count(*) filter (where tstzrange((${q(giorno)}::date + time '13:00') at time zone i.fuso_orario,
                                        (${q(giorno)}::date + time '15:00') at time zone i.fuso_orario) && a.periodo)
from public.appuntamenti a, public.impostazioni_salone i
where a.barbiere_id = ${q(barbiere)} and a.stato = 'prenotato';`)[0]
      .split('|')
      .map(Number);
    verifica(
      fuori === 0,
      'orario salvato sotto carico: nessuna prenotazione fuori da 9–19 (mai uno stato a metà)',
      fuori ? `${fuori} fuori` : '',
    );
    // L'ultimo salvataggio è "con la pausa": dopo di lui nessuno prenota nella pausa, quindi il suo
    // conteggio deve essere esattamente le prenotazioni rimaste nella pausa.
    const ultimo = Number(salvati.at(-1)?.split(':')[2]);
    const elencati = Number(
      query(
        come(
          dati.proprietario,
          `select count(*) from public.appuntamenti_fuori_orario(30) f where f.barbiere_id = ${q(barbiere)};`,
        ),
      ).at(-1),
    );
    console.log(
      `     ${SALVATAGGI} salvataggi, ${nellaPausa} prenotazioni nella pausa, l'ultimo salvataggio ne lascia fuori ${ultimo}`,
    );
    verifica(
      ultimo === nellaPausa && elencati === nellaPausa,
      'salva_orario: il numero dei lasciati fuori è esatto anche con le prenotazioni in corso',
      `${ultimo} dal salvataggio, ${elencati} elencati, ${nellaPausa} nella pausa`,
    );
  } finally {
    togliBarbiere(query, q, barbiere);
  }
}

async function disattivazioneSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const servizio = dati.servizi[1];
  let disattivati = 0;
  let rifiutati = 0;
  let violazioni = 0;
  const inattesi = {};
  for (let giro = 0; giro < GIRI_DISATTIVA; giro += 1) {
    const barbiere = creaBarbiere(query, q, `Stress Disattiva ${giro}`, [servizio]);
    try {
      const attesa = alVia(q, 1200);
      const giorno = 3 + giro;
      const clienti = [0, 1, 2].map((i) =>
        creaAccount(query, q, `disattiva-${giro}-${i}@stress.test`),
      );
      // Nei giri pari il proprietario parte un attimo prima e tiene la transazione aperta: i
      // clienti aspettano il lock del barbiere e poi devono trovarlo spento. Nei giri dispari il
      // contrario: il proprietario aspetta le prenotazioni e deve vederle. Così si provano tutte e
      // due le strade della corsa, non solo quella che capita.
      const primoProprietario = giro % 2 === 0;
      const prima = 'select pg_sleep(0.03) \\g /dev/null\n';
      const tieni = 'select pg_sleep(0.15) \\g /dev/null\n';
      const esiti = await Promise.all([
        psql(
          attesa +
            (primoProprietario ? '' : prima) +
            come(
              dati.proprietario,
              `update public.barbieri set attivo = false where id = ${q(barbiere)};\n${primoProprietario ? tieni : ''}`,
            ),
        ),
        ...clienti.map((cliente, i) =>
          psql(
            attesa +
              (primoProprietario ? prima : '') +
              come(
                cliente,
                `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbiere)}, ${q(servizio)}, tstzrange((((current_date + ${giorno})::timestamp + make_time(${10 + i}, 0, 0)) at time zone ${fuso}), null, '[)'));
${primoProprietario ? '' : tieni}`,
              ),
          ),
        ),
      ]);
      for (const [errore, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n')))) {
        if (
          !/appuntament[io] da adesso in poi|Questo barbiere non fa questo servizio/.test(errore)
        ) {
          inattesi[errore] = (inattesi[errore] ?? 0) + n;
        }
      }
      const [attivo, futuri] = query(`
select attivo::text, (select count(*) from public.appuntamenti a
                      where a.barbiere_id = b.id and a.stato = 'prenotato' and upper(a.periodo) > now())::text
from public.barbieri b where b.id = ${q(barbiere)};`)[0].split('|');
      if (attivo === 'false') disattivati += 1;
      if (/appuntament[io] da adesso in poi/.test(esiti[0].err)) rifiutati += 1;
      if (attivo === 'false' && Number(futuri) > 0) violazioni += 1;
    } finally {
      togliBarbiere(query, q, barbiere);
    }
  }
  console.log(
    `     ${GIRI_DISATTIVA} giri: ${disattivati} disattivati prima delle prenotazioni, ${rifiutati} rifiutati per appuntamenti futuri`,
  );
  verifica(
    violazioni === 0 &&
      disattivati + rifiutati === GIRI_DISATTIVA &&
      disattivati > 0 &&
      rifiutati > 0,
    'disattivazione contro prenotazioni: mai un appuntamento futuro di un barbiere disattivato, in tutte e due le strade della corsa',
    `${violazioni} violazioni, ${disattivati} disattivati, ${rifiutati} rifiutati`,
  );
  verifica(
    Object.keys(inattesi).length === 0,
    'disattivazione contro prenotazioni: solo errori previsti, nessuno stallo',
    JSON.stringify(inattesi),
  );
}

async function accessiInParallelo({ psql, query, come, q, verifica, conta }) {
  // Come in stress-agenda.js: gli altri proprietari si tolgono per la durata dello scenario, così i
  // due di ogni giro sono davvero gli unici; il finally li rimette.
  const altri = query(`select utente_id from public.ruoli_utente where ruolo = 'proprietario'`);
  let senzaProprietari = 0;
  let registroSbagliato = 0;
  let azioniDopoTolto = 0;
  const inattesi = {};
  const creati = [];
  try {
    query(`delete from public.ruoli_utente where ruolo = 'proprietario'`);
    for (let giro = 0; giro < GIRI_STAFF; giro += 1) {
      const a = creaAccount(query, q, `staff-a-${giro}@stress.test`);
      const b = creaAccount(query, q, `staff-b-${giro}@stress.test`);
      const c = creaAccount(query, q, `staff-c-${giro}@stress.test`);
      const d = creaAccount(query, q, `staff-d-${giro}@stress.test`);
      creati.push(a, b, c, d);
      query(
        `insert into public.ruoli_utente (utente_id, ruolo) values (${q(a)}, 'proprietario'), (${q(b)}, 'proprietario');`,
      );
      const righePrima = Number(query(`select count(*) from private.storico_staff`)[0]);
      const attesa = alVia(q, 1200);
      // A e B si tolgono a vicenda; nei giri pari B elimina anche l'account, nei dispari A dà il
      // ruolo a C. Intanto B, che forse ha appena perso il ruolo, prova a darlo al suo secondo
      // account D: dopo il suo "tolto" non deve riuscirci (lock "staff" preso prima del controllo
      // del ruolo, revisione della PR).
      const elimina = giro % 2 === 0;
      const esiti = await Promise.all([
        psql(attesa + come(a, `select public.togli_staff(${q(b)});`)),
        psql(attesa + come(b, `select public.togli_staff(${q(a)});`)),
        psql(
          attesa +
            (elimina
              ? come(b, 'select public.elimina_account();')
              : come(a, `select public.aggiungi_staff('staff-c-${giro}@stress.test', true);`)),
        ),
        psql(
          attesa + come(b, `select public.aggiungi_staff('staff-d-${giro}@stress.test', true);`),
        ),
      ]);
      for (const [errore, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n')))) {
        if (
          !/unico proprietario|Solo il proprietario|un accesso da togliere|Nessun account con questa email/.test(
            errore,
          )
        ) {
          inattesi[errore] = (inattesi[errore] ?? 0) + n;
        }
      }
      const proprietari = Number(
        query(`select count(*) from public.ruoli_utente where ruolo = 'proprietario'`)[0],
      );
      if (proprietari === 0) senzaProprietari += 1;
      const riusciti =
        esiti.filter((e, i) => i < 2 && !e.err).length +
        (!elimina && !esiti[2].err ? 1 : 0) +
        (!esiti[3].err ? 1 : 0);
      // Nessuna azione di B registrata dopo la riga che gli toglie il ruolo.
      const dopoTolto = Number(
        query(`select count(*) from private.storico_staff s
where s.fatto_da = ${q(b)}
  and s.id > coalesce((select min(t.id) from private.storico_staff t
                       where t.utente_id = ${q(b)} and t.azione = 'tolto'), 9223372036854775807)`)[0],
      );
      if (dopoTolto > 0) azioniDopoTolto += 1;
      const righe = Number(query(`select count(*) from private.storico_staff`)[0]) - righePrima;
      if (righe !== riusciti) registroSbagliato += 1;
      // Si riparte da zero proprietari per il giro dopo.
      query(
        `delete from public.ruoli_utente where utente_id in (${q(a)}, ${q(b)}, ${q(c)}, ${q(d)});`,
      );
    }
  } finally {
    if (creati.length) {
      query(`delete from private.storico_staff where utente_id in (${creati.map(q).join(',')})
  or fatto_da in (${creati.map(q).join(',')});
delete from auth.users where id in (${creati.map(q).join(',')});
delete from private.account_eliminati where id in (${creati.map(q).join(',')});`);
    }
    if (altri.length) {
      query(`insert into public.ruoli_utente (utente_id, ruolo)
select u, 'proprietario' from unnest(array[${altri.map(q).join(',')}]::uuid[]) u
where exists (select 1 from auth.users where id = u) on conflict do nothing;`);
    }
  }
  verifica(
    senzaProprietari === 0,
    "accessi in parallelo: due proprietari che si tolgono a vicenda (anche eliminando l'account) ne lasciano sempre uno",
    `${senzaProprietari}/${GIRI_STAFF} giri senza proprietari`,
  );
  verifica(
    azioniDopoTolto === 0,
    'accessi in parallelo: un proprietario appena tolto non dà più accessi, nemmeno con una chiamata già partita',
    `${azioniDopoTolto}/${GIRI_STAFF} giri sbagliati`,
  );
  verifica(
    registroSbagliato === 0,
    'accessi in parallelo: una riga del registro per ogni cambiamento riuscito',
    `${registroSbagliato}/${GIRI_STAFF} giri sbagliati`,
  );
  verifica(
    Object.keys(inattesi).length === 0,
    'accessi in parallelo: solo errori previsti, nessuno stallo',
    JSON.stringify(inattesi),
  );
}

function prestazioniOrari({ dati, query, q, verifica }) {
  // 60 giorni con 12 appuntamenti al giorno (9–15, ogni mezz'ora), 4 nella pausa 13–15. Si misura
  // salva_orario alternando le due settimane, con la conferma: ogni salvataggio "con la pausa"
  // lascia fuori 240 appuntamenti. Tutto in una transazione annullata.
  const servizio = dati.servizi[1];
  const barbiere = creaBarbiere(query, q, 'Stress Orari Tempi', [servizio]);
  try {
    const sql = `select public.salva_orario(${q(barbiere)}, null,
  case when exists (select 1 from public.orari_settimanali where barbiere_id = ${q(barbiere)} and inizio = '15:00')
       then ${q(SENZA_PAUSA)} else ${q(CON_PAUSA)} end::jsonb, true)`;
    const conteggi = [];
    const misura = () => {
      const righe = query(`
begin;
with scheda as (insert into public.clienti_senza_app (nome) values ('Stress Orari') returning id)
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select scheda.id, ${q(barbiere)}, ${q(servizio)}, tstzrange(t, t + interval '30 minutes')
from scheda, generate_series(1, 60) g, generate_series(0, 11) k,
     lateral (select ((current_date + g)::timestamp + time '09:00' + k * interval '30 minutes') at time zone ${fuso} as t) x;
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: dati.proprietario, role: 'authenticated' }))}, true), set_config('role', 'authenticated', true) \\g /dev/null
select 'lasciati:' || public.salva_orario(${q(barbiere)}, null, ${q(CON_PAUSA)}, true);
select public.salva_orario(${q(barbiere)}, null, ${q(SENZA_PAUSA)}, true) \\g /dev/null
${copioneTempi(sql, { volte: 9, riscaldamento: 2 })}
rollback;`);
      conteggi.push(Number(righe.find((r) => r.startsWith('lasciati:'))?.slice(9)));
      return mediana(tempiDa(righe));
    };
    const tempo = misuraEntro(soglia(100), misura);
    console.log(
      `     salva_orario con ${conteggi[0]} appuntamenti lasciati fuori in 60 giorni: ${tempo.ms} ms (mediana)`,
    );
    verifica(
      conteggi.every((n) => n === 240) && tempo.ok,
      'salva_orario con 60 giorni di fuori orario sotto i 100 ms',
      tempo.dettaglio,
    );
  } finally {
    togliBarbiere(query, q, barbiere);
  }
}

const GIRI_TIENI = 12;

async function tieniSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const servizio = dati.servizi[1]; // 30 minuti
  const barbiere = creaBarbiere(query, q, 'Stress Tieni', [servizio]);
  const utente = creaAccount(query, q, 'tieni-staff@stress.test');
  query(`insert into public.ruoli_utente (utente_id, ruolo) values (${q(utente)}, 'barbiere');
insert into private.account_barbieri (barbiere_id, utente_id) values (${q(barbiere)}, ${q(utente)});`);
  try {
    // Quattro appuntamenti dalle 13 alle 15 di un giorno fra 12, scritti dal server (nessun controllo).
    const appuntamenti = query(`
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
select ${q(barbiere)}, ${q(servizio)},
       tstzrange(x.t, x.t + interval '30 minutes')
from (select (((now() at time zone ${fuso})::date + 12 + time '13:00' + (i * interval '30 minutes'))
               at time zone ${fuso}) as t
      from generate_series(0, 3) i) x
returning id;`).filter((r) => /^[0-9a-f-]{36}$/.test(r));
    const caso = () => appuntamenti[Math.floor(Math.random() * appuntamenti.length)];

    // Con l'orario 9–19 sono tutti dentro: "Tieni" non ne segna nessuno.
    query(
      come(
        utente,
        appuntamenti
          .map((a) => `select public.tieni_fuori_orario(${q(a)}) \\g /dev/null`)
          .join('\n'),
      ),
    );
    const segnatiDentro = Number(
      query(
        `select count(*) from public.appuntamenti where barbiere_id = ${q(barbiere)} and fuori_orario_ok;`,
      )[0],
    );
    verifica(
      appuntamenti.length === 4 && segnatiDentro === 0,
      '"Tieni" su appuntamenti dentro l\'orario non li segna',
      `${segnatiDentro} segnati su ${appuntamenti.length}`,
    );

    const attesa = alVia(q, 2500);

    let proprietario = attesa;
    for (let i = 0; i < GIRI_TIENI; i += 1) {
      const conPausa = i % 2 === 1;
      proprietario += come(
        dati.proprietario,
        `select public.salva_orario(${q(barbiere)}, null, ${q(conPausa ? CON_PAUSA : SENZA_PAUSA)}, true) \\g /dev/null`,
      );
      proprietario += `select pg_sleep(${(Math.random() * 0.04).toFixed(3)}) \\g /dev/null\n`;
    }
    let staff = attesa;
    for (let i = 0; i < GIRI_TIENI * 2; i += 1) {
      staff += come(utente, `select public.tieni_fuori_orario(${q(caso())}) \\g /dev/null`);
      staff += `select pg_sleep(${(Math.random() * 0.02).toFixed(3)}) \\g /dev/null\n`;
    }
    const esiti = await Promise.all([psql(proprietario), psql(staff)]);
    const inattesi = Object.entries(conta(esiti.map((e) => e.err).join('\n')));
    for (const [messaggio, n] of inattesi.slice(0, 3)) console.log(`       ${n}× ${messaggio}`);

    const [tenuti, totale] = query(`
select count(*) filter (where fuori_orario_ok), count(*)
from public.appuntamenti where barbiere_id = ${q(barbiere)} and stato = 'prenotato';`)[0]
      .split('|')
      .map(Number);
    const elencati = Number(
      query(
        come(
          dati.proprietario,
          `select count(*) from public.appuntamenti_fuori_orario(30) f where f.barbiere_id = ${q(barbiere)};`,
        ),
      ).at(-1),
    );
    console.log(`     ${totale} appuntamenti nella pausa: ${tenuti} tenuti, ${elencati} elencati`);
    verifica(
      inattesi.length === 0 && totale > 0 && tenuti + elencati === totale,
      '"Tieni" contro cambi d\'orario: ogni appuntamento fuori orario è tenuto o elencato, niente stalli',
      `${tenuti} tenuti + ${elencati} elencati su ${totale}${inattesi.length ? `, ${inattesi.length} errori inattesi` : ''}`,
    );
  } finally {
    togliBarbiere(query, q, barbiere);
  }
}

module.exports = {
  orarioSottoCarico,
  tieniSottoCarico,
  disattivazioneSottoCarico,
  accessiInParallelo,
  prestazioniOrari,
};
