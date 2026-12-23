// Prova di robustezza delle correzioni della revisione finale della tappa 3 (migrazione 0050),
// chiamata da scripts/stress-db.js. Giorni 150–157, che nessun altro scenario tocca.
//
// Eliminazione dell'account di una persona dello staff mentre il proprietario annulla gli
// appuntamenti che quella persona aveva scritto. La cascata "on delete set null" di creato_da
// blocca quelle righe nell'ordine del suo piano; prima della 0050 nessuno le bloccava prima, e una
// chiusura o un update del proprietario su più righe in un altro ordine finiva in 40P01.
// - Incrocio forzato, a ogni giro: il proprietario blocca l'ultimo appuntamento (per id), aspetta,
//   poi il primo; l'account si elimina nel mezzo. Prima della 0050 stallo a ogni giro.
// - La stessa persona che annulla dal gestionale mentre elimina l'account da un altro dispositivo:
//   anche qui l'incrocio è forzato (l'account va bloccato prima degli appuntamenti).
// - Corsa vera: chiudi_e_annulla su un giorno con 40 appuntamenti scritti dalla stessa persona,
//   nello stesso istante dell'eliminazione del suo account.
'use strict';

const { randomUUID } = require('node:crypto');

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
const tra = (ms) => new Date(Date.now() + ms).toISOString();
const righeErrore = (stderr) => stderr.split('\n').filter((r) => /ERROR/.test(r));

function nuovoStaff(query, q, nome) {
  const id = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${nome}@stress.test', '{}', '{}', now(), now());
insert into public.ruoli_utente (utente_id, ruolo) values (${q(id)}, 'barbiere');`);
  return id;
}

function togli(query, q, staff, ids, chiusura) {
  const elenco = ids.map(q).join(',');
  query(`delete from private.coda_notifiche where appuntamento_id in (${elenco});
delete from public.appuntamenti where id in (${elenco});
${chiusura ? `delete from public.chiusure where id = ${q(chiusura)};` : ''}
delete from auth.users where id = ${q(staff)};
delete from private.account_eliminati where id = ${q(staff)};`);
}

async function staffEliminatoInCorsa({ dati, psql, query, come, q, verifica }) {
  const [a, b, c] = dati.barbieri;
  const [s15] = dati.servizi;

  // 1. Incrocio forzato con l'update diretto del proprietario.
  const giri = [];
  for (let giro = 0; giro < 4; giro += 1) {
    const staff = nuovoStaff(query, q, `staff-incrocio-${giro}`);
    const ids = [randomUUID(), randomUUID(), randomUUID()].sort();
    query(`insert into public.appuntamenti (id, barbiere_id, servizio_id, periodo)
select x.id, x.bb, ${q(s15)}, tstzrange(current_date + 150 + make_interval(hours => 8 + 4 * x.k::int, mins => ${giro} * 15), null, '[)')
from unnest(array[${ids.map(q).join(',')}]::uuid[], array[${q(a)}, ${q(b)}, ${q(c)}]::uuid[]) with ordinality x (id, bb, k);
update public.appuntamenti set creato_da = ${q(staff)} where id in (${ids.map(q).join(',')});`);
    const via = tra(800);
    const esiti = await Promise.all([
      psql(
        alVia(q, via) +
          come(
            dati.proprietario,
            `update public.appuntamenti set stato = 'annullato' where id = ${q(ids[2])} and stato = 'prenotato';
select pg_sleep(0.6) \\g /dev/null
update public.appuntamenti set stato = 'annullato' where id = ${q(ids[0])} and stato = 'prenotato';`,
          ),
      ),
      psql(
        alVia(q, via) +
          come(
            staff,
            `select pg_sleep(0.2) \\g /dev/null\nselect public.elimina_account() \\g /dev/null`,
          ),
      ),
    ]);
    const errori = esiti.flatMap((e) => righeErrore(e.err));
    const stati =
      query(`select stato::text || ':' || coalesce(creato_da::text, '-') from public.appuntamenti
where id in (${ids.map(q).join(',')}) order by id`).join(',');
    const rimasto = Number(query(`select count(*) from auth.users where id = ${q(staff)}`)[0]);
    giri.push({ errori, stati, rimasto });
    togli(query, q, staff, ids);
  }
  const storti = giri.filter(
    (g) =>
      g.errori.length > 0 || g.rimasto !== 0 || g.stati !== 'annullato:-,prenotato:-,annullato:-',
  );
  for (const e of storti.flatMap((g) => g.errori).slice(0, 3)) console.log(`       ${e}`);
  verifica(
    storti.length === 0,
    'account dello staff eliminato mentre il proprietario annulla in un altro ordine ciò che aveva scritto: nessuno stallo (0050)',
    `giri storti ${storti.length} su ${giri.length}${storti.length ? `: ${storti.map((g) => `${g.stati} (rimasto ${g.rimasto})`).join('; ')}` : ''}`,
  );

  // 1b. La stessa persona annulla dal gestionale un appuntamento che ha scritto ed elimina
  //     l'account da un altro dispositivo. L'annullamento prende il suo account e poi aspetta il
  //     lock del barbiere, tenuto da una terza sessione; intanto l'eliminazione parte. Se
  //     l'eliminazione prende gli appuntamenti prima dell'account, si aspettano a vicenda.
  const doppi = [];
  for (let giro = 0; giro < 3; giro += 1) {
    const staff = nuovoStaff(query, q, `staff-doppio-${giro}`);
    // Basta il ruolo di proprietario: il gestionale lo accetta senza un barbiere collegato.
    query(`update public.ruoli_utente set ruolo = 'proprietario' where utente_id = ${q(staff)};`);
    const [app, versione] =
      query(`insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(b)}, ${q(s15)}, tstzrange(current_date + 151 + make_interval(hours => 8 + ${giro}), null, '[)'))
returning id as app \\gset
update public.appuntamenti set creato_da = ${q(staff)} where id = :'app';
select id || '|' || aggiornato_il from public.appuntamenti where id = :'app';`)[0].split('|');
    const via = tra(800);
    const esiti = await Promise.all([
      psql(
        alVia(q, via) +
          `begin;
select pg_advisory_xact_lock(hashtextextended('barbiere:' || ${q(b)}, 0)) \\g /dev/null
select pg_sleep(1) \\g /dev/null
commit;`,
      ),
      psql(
        alVia(q, via) +
          come(
            staff,
            `select pg_sleep(0.2) \\g /dev/null\nselect public.salone_annulla_appuntamento(${q(app)}, ${q(versione)}) \\g /dev/null`,
          ),
      ),
      psql(
        alVia(q, via) +
          come(
            staff,
            `select pg_sleep(0.5) \\g /dev/null\nselect public.elimina_account() \\g /dev/null`,
          ),
      ),
    ]);
    const errori = esiti.flatMap((e) => righeErrore(e.err));
    const [stato] = query(`select stato from public.appuntamenti where id = ${q(app)}`);
    const rimasto = Number(query(`select count(*) from auth.users where id = ${q(staff)}`)[0]);
    doppi.push({ errori, stato, rimasto });
    togli(query, q, staff, [app]);
  }
  const doppiStorti = doppi.filter(
    (g) => g.errori.length > 0 || g.rimasto !== 0 || g.stato !== 'annullato',
  );
  for (const e of doppiStorti.flatMap((g) => g.errori).slice(0, 3)) console.log(`       ${e}`);
  verifica(
    doppiStorti.length === 0,
    "lo staff annulla un suo appuntamento mentre elimina l'account da un altro dispositivo: nessuno stallo (0050)",
    `giri storti ${doppiStorti.length} su ${doppi.length}`,
  );

  // 2. Corsa vera con chiudi_e_annulla: 40 appuntamenti in un giorno, tutti scritti dallo staff
  //    che elimina l'account nello stesso istante.
  const corse = [];
  for (let giro = 0; giro < 3; giro += 1) {
    const staff = nuovoStaff(query, q, `staff-chiusura-${giro}`);
    const giorno = 152 + giro;
    const ids = query(`insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
select ${q(a)}, ${q(s15)}, tstzrange((current_date + ${giorno}) + time '08:00' + make_interval(mins => 15 * g), null, '[)')
from generate_series(0, 39) g returning id;`);
    query(
      `update public.appuntamenti set creato_da = ${q(staff)} where id in (${ids.map(q).join(',')});`,
    );
    const via = tra(700);
    const [chiusura, eliminazione] = await Promise.all([
      psql(
        alVia(q, via) +
          come(
            dati.proprietario,
            `select public.chiudi_e_annulla(${q(a)},
  ((current_date + ${giorno})::timestamp at time zone 'Europe/Rome'),
  ((current_date + ${giorno} + 1)::timestamp at time zone 'Europe/Rome'), 'stress 0050');`,
          ),
      ),
      psql(alVia(q, via) + come(staff, 'select public.elimina_account() \\g /dev/null')),
    ]);
    const errori = [...righeErrore(chiusura.err), ...righeErrore(eliminazione.err)];
    const idChiusura = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
      chiusura.out,
    )?.[0];
    const annullati = Number(
      query(`select count(*) from public.appuntamenti where id in (${ids.map(q).join(',')})
and stato = 'annullato' and chiusura_id is not null and creato_da is null`)[0],
    );
    const rimasto = Number(query(`select count(*) from auth.users where id = ${q(staff)}`)[0]);
    corse.push({ errori, annullati, rimasto, chiusa: Boolean(idChiusura) });
    togli(query, q, staff, ids, idChiusura);
  }
  const corseStorte = corse.filter(
    (g) => g.errori.length > 0 || g.rimasto !== 0 || !g.chiusa || g.annullati !== 40,
  );
  for (const e of corseStorte.flatMap((g) => g.errori).slice(0, 3)) console.log(`       ${e}`);
  verifica(
    corseStorte.length === 0,
    "chiusura di un giorno mentre lo staff che ne ha scritto gli appuntamenti elimina l'account: nessuno stallo, tutti annullati con la chiusura (0050)",
    `giri storti ${corseStorte.length} su ${corse.length}${corseStorte.length ? `: ${corseStorte.map((g) => `annullati ${g.annullati}/40, chiusa ${g.chiusa}, rimasto ${g.rimasto}`).join('; ')}` : ''}`,
  );
}

module.exports = { staffEliminatoInCorsa };
