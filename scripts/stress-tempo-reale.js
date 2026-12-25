// Prova di robustezza dell'agenda in tempo reale e delle notifiche ai barbieri (migrazione 0034),
// chiamata da scripts/stress-db.js.
// - Raffica: 480 prenotazioni dall'app in 8 sessioni parallele su tre barbieri (due con l'account
//   collegato), mentre un barbiere accende e spegne le sue notifiche e il proprietario scollega e
//   ricollega l'altro e gli toglie e ridà il ruolo. Poi: mai 40P01 né errori, un segnale per prenotazione (uno per istruzione),
//   mai notifiche al barbiere senza account, ognuna a un account del salone.
// - Costo del segnale: 200 prenotazioni una per istruzione, con e senza i trigger del segnale; la
//   differenza resta sotto 1 ms ad appuntamento (soglia della spec, doppia in CI).
// - Chiusura di 200 appuntamenti in un'istruzione: un segnale solo.
// - Invio fallito: senza partizioni di realtime.messages (Realtime spento da giorni) la
//   prenotazione va a buon fine con un avviso nel log, mai un errore. Serve supabase_admin, l'unico
//   che stacca le partizioni: tutto in una transazione annullata.
'use strict';

const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { mediana, soglia, misuraEntro } = require('./stress-tempi');

const SESSIONI = 8;
const PER_SESSIONE = 60;
const SLOT_AL_GIORNO = 24; // dalle 8 alle 20, ogni 30 minuti

const uuid = (r) => /^[0-9a-f-]{36}$/.test(r);

async function tempoRealeSottoCarico({ dati, psql, query, come, q, verifica, conta, contenitore }) {
  const servizio = dati.servizi[1]; // 30 minuti
  let barbieri = [];
  try {
    barbieri = query(`
begin;
insert into public.barbieri (nome, attivo)
select 'Stress Tempo ' || i, true from generate_series(1, 3) i returning id;
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, ${q(servizio)} from public.barbieri b where b.nome like 'Stress Tempo %';
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, '08:00', '20:00' from public.barbieri b, generate_series(1, 7) g where b.nome like 'Stress Tempo %';
commit;`).filter(uuid);
    const staff = barbieri.slice(0, 2).map((b, i) => {
      const id = randomUUID();
      query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tempo-staff-${i}@stress.test', '{"nome":"Stress","cognome":"Staff"}', '{}', now(), now());
insert into public.ruoli_utente (utente_id, ruolo) values (${q(id)}, 'barbiere');
insert into private.account_barbieri (barbiere_id, utente_id) values (${q(b)}, ${q(id)});`);
      return id;
    });
    const totale = SESSIONI * PER_SESSIONE;
    const clienti = query(`
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'tempo-' || i || '@stress.test', '{"nome":"Stress","cognome":"Cliente"}', '{}', now(), now()
from generate_series(1, ${totale}) i
returning id;`).filter(uuid);
    const ora = (k) => {
      const giorno = 40 + Math.floor(k / (3 * SLOT_AL_GIORNO));
      const slot = Math.floor(k / 3) % SLOT_AL_GIORNO;
      return `(((current_date + ${giorno})::timestamp + time '08:00' + make_interval(mins => ${30 * slot})) at time zone (select fuso_orario from public.impostazioni_salone))`;
    };

    // --- Raffica con avvisi accesi e spenti, account scollegato e ricollegato
    const inizioRaffica = query('select clock_timestamp()')[0];
    const via = new Date(Date.now() + 1500).toISOString();
    const attesa = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
    const sessioni = Array.from({ length: SESSIONI }, (_, s) => {
      let copione = attesa;
      for (let j = 0; j < PER_SESSIONE; j += 1) {
        const k = s * PER_SESSIONE + j;
        copione += come(
          clienti[k],
          `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbieri[k % 3])}, ${q(servizio)}, tstzrange(${ora(k)}, null)) \\g /dev/null`,
        );
      }
      return psql(copione);
    });
    let disturbo = attesa;
    for (let j = 0; j < 40; j += 1) {
      disturbo += come(
        staff[0],
        `update public.profili set avvisi_staff_prenotazioni = ${j % 2 === 0 ? 'false' : 'true'} where id = ${q(staff[0])};`,
      );
      disturbo += `delete from private.account_barbieri where utente_id = ${q(staff[1])};
insert into private.account_barbieri (barbiere_id, utente_id) values (${q(barbieri[1])}, ${q(staff[1])});
delete from public.ruoli_utente where utente_id = ${q(staff[1])};
insert into public.ruoli_utente (utente_id, ruolo) values (${q(staff[1])}, 'barbiere');
select pg_sleep(0.02) \\g /dev/null\n`;
    }
    const inizio = Date.now();
    const esiti = await Promise.all([...sessioni, psql(disturbo)]);
    const secondi = (Date.now() - inizio) / 1000;
    const errori = conta(esiti.map((e) => e.err).join('\n'));
    verifica(
      Object.keys(errori).length === 0,
      'tempo reale: raffica di prenotazioni con notifiche accese e spente, account scollegato e ruolo tolto, mai errori né 40P01',
      JSON.stringify(errori),
    );
    const lista = barbieri.map(q).join(',');
    const [prenotati, segnali, alSenzaAccount, aEstranei, avvisiCollegato] = query(`
select (select count(*) from public.appuntamenti where barbiere_id in (${lista}) and stato = 'prenotato'),
  (select count(*) from realtime.messages m where m.topic = 'agenda' and m.inserted_at >= ${q(inizioRaffica)}
     and exists (select 1 from jsonb_array_elements_text(m.payload -> 'barbieri') b where b in (${lista}))),
  (select count(*) from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
     where a.barbiere_id = ${q(barbieri[2])} and c.tipo::text like 'staff%'),
  (select count(*) from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
     where a.barbiere_id in (${lista}) and c.tipo::text like 'staff%'
       and c.destinatario_id not in (${staff.map(q).join(',')})),
  (select count(*) from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
     where a.barbiere_id = ${q(barbieri[1])} and c.tipo = 'staff_nuova');`)[0]
      .split('|')
      .map(Number);
    console.log(
      `     tempo reale: ${prenotati} prenotazioni in ${secondi.toFixed(1)} s (${SESSIONI} sessioni), ${segnali} segnali`,
    );
    verifica(
      prenotati === totale,
      'tempo reale: tutte le prenotazioni della raffica riuscite',
      `${prenotati}/${totale}`,
    );
    const partizioni = Number(
      query(`select count(*) from pg_inherits where inhparent = 'realtime.messages'::regclass`)[0],
    );
    if (partizioni > 0) {
      verifica(
        segnali === totale,
        'tempo reale: un segnale per prenotazione',
        `${segnali}/${totale}`,
      );
    } else {
      console.log('     (realtime.messages senza partizioni: conteggio dei segnali saltato)');
    }
    verifica(
      alSenzaAccount === 0,
      'notifiche ai barbieri: nessuno per il barbiere senza account collegato',
      `${alSenzaAccount}`,
    );
    verifica(
      aEstranei === 0,
      "notifiche ai barbieri: sempre e solo all'account del barbiere",
      `${aEstranei}`,
    );
    // Il secondo barbiere resta scollegato solo per istanti: la maggior parte delle sue
    // prenotazioni porta l'avviso (il controllo sopra non è vuoto).
    verifica(
      avvisiCollegato > 0,
      'notifiche ai barbieri: partono per il barbiere collegato',
      `${avvisiCollegato}`,
    );

    // --- Costo del segnale: stesso lavoro con e senza i trigger, transazioni annullate
    const lotto = (conSegnale) => `begin;
${conSegnale ? '' : 'alter table public.appuntamenti disable trigger segnala_agenda_inserimento;'}
select clock_timestamp() as t0 \\gset
do $$
declare
  c uuid[] := array(select id from auth.users where email like 'tempo-%@stress.test' and email not like 'tempo-staff%' order by email limit 200);
  i int;
begin
  for i in 1 .. 200 loop
    insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
    values (c[i], ${q(barbieri[2])}, ${q(servizio)},
      tstzrange(((current_date + 100 + i / 24)::timestamp + time '08:00' + make_interval(mins => 30 * (i % 24))) at time zone 'Europe/Rome',
                ((current_date + 100 + i / 24)::timestamp + time '08:30' + make_interval(mins => 30 * (i % 24))) at time zone 'Europe/Rome'));
  end loop;
end $$;
select 'ms:' || extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000;
rollback;`;
    const misura = (conSegnale) =>
      Number(
        query(lotto(conSegnale))
          .find((r) => r.startsWith('ms:'))
          .slice(3),
      );
    misura(true); // riscaldamento
    const costo = misuraEntro(soglia(1), () => {
      const con = [];
      const senza = [];
      for (let i = 0; i < 5; i += 1) {
        senza.push(misura(false));
        con.push(misura(true));
      }
      const perAppuntamento = (mediana(con) - mediana(senza)) / 200;
      console.log(
        `     segnale: 200 prenotazioni ${mediana(senza).toFixed(1)} ms senza, ${mediana(con).toFixed(1)} ms con (${perAppuntamento.toFixed(3)} ms ad appuntamento)`,
      );
      return Number(perAppuntamento.toFixed(3));
    });
    verifica(
      costo.ok,
      'tempo reale: il segnale costa meno di 1 ms ad appuntamento',
      costo.dettaglio,
    );

    // --- Una chiusura che annulla 200 appuntamenti: un segnale solo
    const [segnaliChiusura] = query(`begin;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select u.id, ${q(barbieri[2])}, ${q(servizio)},
  tstzrange(((current_date + 200 + n / 24)::timestamp + time '08:00' + make_interval(mins => 30 * (n % 24))) at time zone 'Europe/Rome',
            ((current_date + 200 + n / 24)::timestamp + time '08:30' + make_interval(mins => 30 * (n % 24))) at time zone 'Europe/Rome')
from (select id, (row_number() over (order by email))::int as n from auth.users
      where email like 'tempo-%@stress.test' and email not like 'tempo-staff%' limit 200) u;
select clock_timestamp() as t1 \\gset
update public.appuntamenti set stato = 'annullato', motivo_annullamento = 'salone'
where barbiere_id = ${q(barbieri[2])} and lower(periodo) >= current_date + 200;
select count(*) from realtime.messages where topic = 'agenda' and inserted_at >= :'t1'::timestamptz;
rollback;`);
    if (partizioni > 0) {
      verifica(
        Number(segnaliChiusura) === 1,
        'tempo reale: 200 appuntamenti annullati insieme, un segnale solo',
        segnaliChiusura,
      );
    }

    // --- Invio fallito: senza partizioni la prenotazione passa lo stesso
    const r = spawnSync(
      'docker',
      [
        'exec',
        '-i',
        contenitore,
        'psql',
        '-U',
        'supabase_admin',
        '-d',
        'postgres',
        '-X',
        '-q',
        '-tA',
        '-v',
        'ON_ERROR_STOP=1',
      ],
      {
        input: `begin;
do $$
declare p record;
begin
  for p in select inhrelid::regclass as t from pg_inherits where inhparent = 'realtime.messages'::regclass loop
    execute format('alter table realtime.messages detach partition %s', p.t);
  end loop;
end $$;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select id, ${q(barbieri[2])}, ${q(servizio)},
  tstzrange((current_date + 300 + time '10:00') at time zone 'Europe/Rome', (current_date + 300 + time '10:30') at time zone 'Europe/Rome')
from auth.users where email = 'tempo-1@stress.test';
select 'righe:' || count(*) from public.appuntamenti where barbiere_id = ${q(barbieri[2])} and lower(periodo) >= current_date + 300;
rollback;`,
      },
    );
    const uscita = String(r.stdout);
    verifica(
      r.status === 0 && uscita.includes('righe:1') && /WARNING/.test(String(r.stderr)),
      'tempo reale: senza partizioni il segnale fallisce con un avviso e la prenotazione resta',
      r.status === 0 ? '' : String(r.stderr).slice(0, 300),
    );
  } finally {
    if (barbieri.length > 0) {
      const lista = barbieri.map(q).join(',');
      query(`delete from public.appuntamenti where barbiere_id in (${lista});
delete from public.barbieri where id in (${lista});`);
    }
    query(`create temporary table tempo_via as select id from auth.users where email like 'tempo-%@stress.test';
delete from auth.users where id in (select id from tempo_via);
delete from private.account_eliminati where id in (select id from tempo_via);`);
    // Centinaia di righe appena tolte: come farebbe l'autovacuum in esercizio, così le misure dei
    // tempi che vengono dopo non leggono righe morte.
    query(`vacuum (analyze) public.appuntamenti;
vacuum (analyze) private.coda_notifiche;
vacuum (analyze) public.profili;`);
  }
}

module.exports = { tempoRealeSottoCarico };
