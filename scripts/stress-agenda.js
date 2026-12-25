// Prova di robustezza dell'agenda dello staff (migrazione 0030), lanciata da scripts/stress-db.js.
//
// 1. Proprietari che si eliminano insieme: a ogni giro due proprietari (gli unici del database)
//    chiamano elimina_account nello stesso istante, mentre un barbiere elimina il suo e alcuni
//    clienti prenotano con lui. Ne deve restare sempre esattamente uno (lock consultivo "staff"),
//    l'altro riceve ultimo_proprietario; nessuno stallo, nessun errore inatteso; la scheda del
//    barbiere eliminato e i suoi appuntamenti restano al salone.
// 2. Tempi di agenda_salone con lo storico della prova (21.000 appuntamenti): un giorno sotto
//    30 ms, una settimana sotto 60 ms (specifica della tappa 3, regola 16); annullati_salone (0039)
//    di una settimana con 200 annullati sotto 30 ms.
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const GIRI = 8;

function creaAccount(query, q, email) {
  const id = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${q(email)}, '{"nome":"Stress"}', '{}', now(), now());`);
  return id;
}

async function staffInParallelo({ dati, psql, query, come, q, verifica, conta }) {
  // Gli altri proprietari (quello della prova e chiunque altro nel database locale) si tolgono per
  // la durata dello scenario, così i due di ogni giro sono davvero gli unici; poi si rimettono.
  // Tutto dentro il try: se qualcosa fallisce a metà, il finally rimette i proprietari.
  const altri = query(`select utente_id from public.ruoli_utente where ruolo = 'proprietario'`);
  let barbiere;
  let rimasti = 0;
  let versioniCambiate = 0;
  const inattesi = {};
  try {
    query(`delete from public.ruoli_utente where ruolo = 'proprietario'`);
    [barbiere] = query(`
insert into public.barbieri (nome, attivo) values ('Stress Agenda', true) returning id;`);
    query(`
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (${q(barbiere)}, ${q(dati.servizi[1])});
delete from public.orari_settimanali where barbiere_id = ${q(barbiere)};
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select ${q(barbiere)}, g, '08:00', '20:00' from generate_series(1, 7) g;`);
    for (let giro = 0; giro < GIRI; giro += 1) {
      const a = creaAccount(query, q, `prop-a-${giro}@stress.test`);
      const b = creaAccount(query, q, `prop-b-${giro}@stress.test`);
      const barbiereUtente = creaAccount(query, q, `barbiere-${giro}@stress.test`);
      query(`
insert into public.ruoli_utente (utente_id, ruolo) values (${q(a)}, 'proprietario'), (${q(b)}, 'proprietario'),
  (${q(barbiereUtente)}, 'barbiere');
delete from private.account_barbieri where barbiere_id = ${q(barbiere)};
insert into private.account_barbieri (barbiere_id, utente_id) values (${q(barbiere)}, ${q(barbiereUtente)});`);
      // Il proprietario A inserisce un appuntamento al banco: quando si elimina, creato_da diventa
      // null, ma la versione (aggiornato_il) non deve cambiare (revisione della PR 1).
      const banco = await psql(
        come(
          a,
          `insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
values (${q(dati.bancoDi(barbiere))}, ${q(barbiere)}, ${q(dati.servizi[1])}, tstzrange((((current_date + ${3 + giro})::timestamp + time '16:00') at time zone (select fuso_orario from public.impostazioni_salone)), null, '[)'))
returning id, aggiornato_il;`,
        ),
        ['-tA'],
      );
      if (banco.err) inattesi[banco.err.trim()] = (inattesi[banco.err.trim()] ?? 0) + 1;
      const riga = /^([0-9a-f-]{36})\|(.+)$/m.exec(banco.out) ?? [];
      const [, idBanco, versioneBanco] = riga;
      const via = new Date(Date.now() + 1500).toISOString();
      const attesa = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
      const giorno = 3 + giro;
      // Clienti nuovi a ogni giro: quelli della prova li usano (e li eliminano) altri scenari.
      const clienti = [0, 1, 2].map((i) =>
        creaAccount(query, q, `agenda-${giro}-${i}@stress.test`),
      );
      const prenota = (cliente, i) =>
        psql(
          attesa +
            come(
              cliente,
              `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbiere)}, ${q(dati.servizi[1])}, tstzrange((((current_date + ${giorno})::timestamp + make_time(${9 + i}, 0, 0)) at time zone (select fuso_orario from public.impostazioni_salone)), null, '[)'));`,
            ),
        );
      const esiti = await Promise.all([
        psql(attesa + come(a, 'select public.elimina_account();')),
        psql(attesa + come(b, 'select public.elimina_account();')),
        psql(attesa + come(barbiereUtente, 'select public.elimina_account();')),
        ...clienti.map(prenota),
      ]);
      for (const [errore, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n')))) {
        if (!/unico proprietario/.test(errore)) inattesi[errore] = (inattesi[errore] ?? 0) + n;
      }
      rimasti += Number(
        query(
          `select count(*) from public.ruoli_utente where ruolo = 'proprietario' and utente_id in (${q(a)}, ${q(b)})`,
        )[0],
      );
      if (!idBanco) {
        inattesi['appuntamento al banco senza id'] =
          (inattesi['appuntamento al banco senza id'] ?? 0) + 1;
      } else {
        const [stessa] = query(
          `select (aggiornato_il = ${q(versioneBanco)}::timestamptz)::text from public.appuntamenti where id = ${q(idBanco)}`,
        );
        if (stessa !== 'true') versioniCambiate += 1;
      }
      // Il proprietario rimasto si toglie a mano (come farà "Chi può entrare"), per il giro dopo.
      query(
        `delete from auth.users where id in (${q(a)}, ${q(b)}, ${q(barbiereUtente)});
delete from private.account_eliminati where id in (${q(a)}, ${q(b)}, ${q(barbiereUtente)});`,
      );
    }
    const [scheda, prenotati] = query(`
select (select count(*) from public.barbieri where id = ${q(barbiere)})::text
union all
select count(*)::text from public.appuntamenti where barbiere_id = ${q(barbiere)} and stato = 'prenotato';`);
    verifica(
      scheda === '1' && Number(prenotati) > 0,
      'staff: la scheda del barbiere eliminato e i suoi appuntamenti restano al salone',
      `${prenotati} prenotati`,
    );
  } finally {
    // Il barbiere della prova e i suoi appuntamenti si tolgono: non devono cambiare gli orari
    // liberi misurati dopo né le invarianti sulle prenotazioni dei clienti.
    if (barbiere) {
      query(`delete from public.appuntamenti where barbiere_id = ${q(barbiere)};
delete from public.barbieri where id = ${q(barbiere)};`);
    }
    if (altri.length) {
      query(`insert into public.ruoli_utente (utente_id, ruolo)
select u, 'proprietario' from unnest(array[${altri.map(q).join(',')}]::uuid[]) u
where exists (select 1 from auth.users where id = u) on conflict do nothing;`);
    }
  }
  verifica(
    rimasti === GIRI,
    'staff: due proprietari che si eliminano insieme ne lasciano sempre uno',
    `${rimasti}/${GIRI}`,
  );
  verifica(
    versioniCambiate === 0,
    'staff: gli appuntamenti inseriti da chi si elimina non cambiano versione',
    `${versioniCambiate}/${GIRI} cambiati`,
  );
  verifica(
    Object.keys(inattesi).length === 0,
    'staff: eliminazioni dello staff con prenotazioni in corso senza stalli né errori inattesi',
    JSON.stringify(inattesi),
  );
}

function prestazioniAgenda({ dati, query, come, q, verifica }) {
  const oggi = `(now() at time zone (select fuso_orario from public.impostazioni_salone))::date`;
  // Una settimana piena (4 barbieri, ogni mezz'ora 9–19) sopra lo storico della prova. Anche le ore di
  // oggi già passate, da svolte, e con un orario per oggi anche la domenica e il lunedì: la misura di
  // un giorno pesa uguale a qualunque ora e giorno si lanci (di sera la giornata era quasi vuota).
  const orarioDiOggi =
    query(`insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, extract(isodow from ${oggi})::int, '09:00', '19:00'
from unnest(array[${dati.barbieri.slice(0, 4).map(q).join(',')}]::uuid[]) b
where not exists (select 1 from public.orari_settimanali o
                  where o.barbiere_id = b and o.giorno_settimana = extract(isodow from ${oggi}))
returning id;`);
  dati.barbieri.slice(0, 4).forEach((b) => dati.bancoDi(b));
  query(`
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
select sch.id, b, ${q(dati.servizi[1])}, tstzrange(t, t + interval '30 minutes'),
       case when t > now() then 'prenotato' else 'svolto' end::public.stato_appuntamento
from unnest(array[${dati.barbieri
    .slice(0, 4)
    .map(q)
    .join(
      ',',
    )}]::uuid[]) b join public.clienti_senza_app sch on sch.nome = 'Stress banco' and sch.cognome = b::text,
     generate_series(0, 6) g, generate_series(0, 19) k,
     lateral (select ((${oggi} + g)::timestamp + time '09:00' + k * interval '30 minutes')
                     at time zone (select fuso_orario from public.impostazioni_salone) as t) x
on conflict do nothing;`);
  // Lo storico arriva a 21.000 appuntamenti anche se gli scenari prima ne hanno lasciati pochi:
  // quelli che mancano, svolti, tra 750 e 1.000 giorni fa.
  query(`
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
select (array[${dati.barbieri
    .slice(0, 4)
    .map((b) => q(dati.bancoDi(b)))
    .join(',')}]::uuid[])[1 + (i % 4)], (array[${dati.barbieri
    .slice(0, 4)
    .map(q)
    .join(
      ',',
    )}]::uuid[])[1 + (i % 4)], ${q(dati.servizi[1])}, tstzrange(t, t + interval '30 minutes'), 'svolto'
from generate_series(0, greatest(0, 21000 - (select count(*) from public.appuntamenti)::int) - 1) i,
     lateral (select date_trunc('day', now()) - interval '1000 days' + (i / 32) * interval '1 day'
                     + interval '9 hours' + ((i % 32) / 4) * interval '30 minutes' as t) x
on conflict do nothing;`);
  // Come in stress-clienti.js: dopo aver caricato tutto insieme si aggiornano le statistiche, come fa
  // Postgres da solo in esercizio. Senza, il tempo dipendeva da quando passava l'autovacuum.
  query('vacuum (analyze) public.appuntamenti;');
  const totale = Number(query(`select count(*) from public.appuntamenti`)[0]);
  const misura = (limite, sql) =>
    misuraEntro(soglia(limite), () =>
      mediana(tempiDa(query(come(dati.proprietario, copioneTempi(sql))))),
    );
  const giorno = misura(30, `select public.agenda_salone(${oggi})`);
  const settimana = misura(60, `select public.agenda_salone(${oggi}, 7)`);
  // Le misure dopo contano gli appuntamenti fuori orario: si torna agli orari di prima.
  if (orarioDiOggi.length > 0) {
    query(`delete from public.orari_settimanali where id in (${orarioDiOggi.map(q).join(',')});`);
  }
  console.log(
    `     agenda_salone con ${totale} appuntamenti: un giorno ${giorno.ms} ms, una settimana ${settimana.ms} ms`,
  );
  verifica(
    totale >= 21000 && giorno.ok,
    'agenda_salone di un giorno sotto i 30 ms con 21.000 appuntamenti',
    giorno.dettaglio,
  );
  verifica(settimana.ok, 'agenda_salone di una settimana sotto i 60 ms', settimana.dettaglio);

  // annullati_salone (0039): 3.000 annullati nello storico e 200 in questa settimana (una chiusura
  // del salone), letti con l'indice parziale. Gli annullati non pesano sui vincoli: si sovrappongono.
  query(`
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
select ${q(dati.bancoDi(dati.barbieri[0]))}, ${q(dati.barbieri[0])}, ${q(dati.servizi[1])},
       tstzrange(t, t + interval '30 minutes'), 'annullato'
from generate_series(0, 3199) i,
     lateral (select case when i < 200 then date_trunc('day', now()) + (i % 7) * interval '1 day'
                                            + interval '9 hours' + (i % 20) * interval '30 minutes'
                          else date_trunc('day', now()) - (i % 900) * interval '1 day' + interval '10 hours'
                     end as t) x;`);
  const annullatiSettimana = misura(30, `select public.annullati_salone(${oggi}, 7)`);
  console.log(
    `     annullati_salone di una settimana con 200 annullati: ${annullatiSettimana.ms} ms`,
  );
  verifica(
    annullatiSettimana.ok,
    'annullati_salone di una settimana sotto i 30 ms',
    annullatiSettimana.dettaglio,
  );
}

module.exports = { staffInParallelo, prestazioniAgenda };
