// Scenari della prova di robustezza per le correzioni della revisione del database della tappa 2
// (migrazione 0025), chiamati da scripts/stress-db.js. Usano i clienti 118–123, che nessun altro
// scenario tocca, e giorni lontani (93 in poi).
//
// Ordine dei lock dei telefoni: le due corse che andavano in stallo (40P01), ricreate ogni volta
// nell'ordine peggiore. Una terza sessione tiene un lock per qualche istante e mette in fila le
// altre due proprio nel punto in cui, con l'ordine sbagliato, si aspettano a vicenda:
// - D-01: il postino chiude un promemoria in invio (segna_inviata blocca il telefono e poi la riga
//   della coda) mentre il cliente elimina l'account (annullando gli appuntamenti blocca la riga
//   della coda, poi cancellando l'account vuole il telefono);
// - D-02: il postino chiude una ricevuta togliendo il telefono (DeviceNotRegistered) mentre il
//   cliente toglie lo stesso telefono dall'app (che cancella a cascata le sue ricevute).
// Con le funzioni della 0023 entrambe finiscono in stallo; con la 0025 nessuna.
'use strict';

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
const tra = (ms) => new Date(Date.now() + ms).toISOString();

async function ordineLockTelefoni({ dati, psql, query, come, q, verifica }) {
  const clienti = dati.clienti.slice(118, 124);
  const [a] = dati.barbieri;
  const [s15] = dati.servizi;
  const errori = [];
  const erroriD02 = [];
  let eliminati = 0;
  let telefoniRimasti = 0;
  let ricevuteRimaste = 0;

  // D-01, tre volte: eliminazione dell'account contro segna_inviata di un promemoria in invio.
  for (const [i, cliente] of clienti.slice(0, 3).entries()) {
    const [telefono, notifica, presa] = query(`
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (${q(cliente)}, 'ExponentPushToken[revisione-d01-${i}-abcdef]', 'ios') returning id;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (${q(cliente)}, ${q(a)}, ${q(s15)},
        tstzrange(current_date + 93 + ${i} + time '10:00', null, '[)'))
returning id as app \\gset
update private.coda_notifiche
set stato = 'in_invio', preso_il = now(), presa = gen_random_uuid()
where appuntamento_id = :'app' and tipo = 'promemoria_ora_prima'
returning id, presa;
insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(),
        jsonb_build_object('actor_id', ${q(cliente)}, 'action', 'login'), now(), '');`)
      .join('|')
      .split('|');
    const ricevute = JSON.stringify([{ dispositivo_id: telefono, ticket: `revisione-d01-${i}` }]);
    const [v0, v1, v2] = [tra(800), tra(1100), tra(1700)];
    const esiti = await Promise.all([
      // Tiene la riga del registro degli accessi: l'eliminazione si ferma dopo aver bloccato i
      // promemoria e prima di cancellare l'account, cioè prima di volere il telefono.
      psql(
        alVia(q, v0) +
          `begin;
select 1 from auth.audit_log_entries where payload ->> 'actor_id' = ${q(cliente)} for update \\g /dev/null
select pg_sleep(1.5) \\g /dev/null
commit;`,
      ),
      psql(alVia(q, v1) + come(cliente, 'select public.elimina_account() \\g /dev/null')),
      psql(
        alVia(q, v2) +
          `select private.segna_inviata(${notifica}, ${q(presa)}, ${q(ricevute)}::jsonb) \\g /dev/null`,
      ),
    ]);
    errori.push(...esiti.flatMap((e) => e.err.split('\n').filter((r) => /ERROR/.test(r))));
    eliminati += Number(
      query(`select count(*) = 0 from auth.users where id = ${q(cliente)}`)[0] === 't',
    );
  }

  // D-02, tre volte: il cliente toglie il telefono mentre il postino chiude la sua ricevuta
  // togliendolo.
  for (const [i, cliente] of clienti.slice(3, 6).entries()) {
    const [telefono] = query(`
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (${q(cliente)}, 'ExponentPushToken[revisione-d02-${i}-abcdef]', 'android') returning id;`);
    query(`
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (${q(cliente)}, ${q(a)}, ${q(s15)},
        tstzrange(current_date + 97 + ${i} + time '10:00', null, '[)'))
returning id as app \\gset
insert into private.ricevute_push (ticket, notifica_id, dispositivo_id)
select 'revisione-d02-${i}', min(id), ${q(telefono)}
from private.coda_notifiche where appuntamento_id = :'app';`);
    const [v0, v1, v2] = [tra(800), tra(1100), tra(1400)];
    const esiti = await Promise.all([
      // Un lock for key share sul telefono, come quello di segna_inviata: il cliente si mette
      // in fila per primo, il postino dopo.
      psql(
        alVia(q, v0) +
          `begin;
select 1 from public.dispositivi_notifiche where id = ${q(telefono)} for key share \\g /dev/null
select pg_sleep(1) \\g /dev/null
commit;`,
      ),
      psql(
        alVia(q, v1) +
          come(cliente, `delete from public.dispositivi_notifiche where id = ${q(telefono)};`),
      ),
      psql(
        alVia(q, v2) + `select private.chiudi_ricevuta('revisione-d02-${i}', true) \\g /dev/null`,
      ),
    ]);
    erroriD02.push(...esiti.flatMap((e) => e.err.split('\n').filter((r) => /ERROR/.test(r))));
    telefoniRimasti += Number(
      query(`select count(*) from public.dispositivi_notifiche where id = ${q(telefono)}`)[0],
    );
    ricevuteRimaste += Number(
      query(`select count(*) from private.ricevute_push where ticket = 'revisione-d02-${i}'`)[0],
    );
  }

  const stalli = errori.filter((e) => /deadlock|40P01/.test(e));
  const stalliD02 = erroriD02.filter((e) => /deadlock|40P01/.test(e));
  for (const e of [...new Set([...errori, ...erroriD02].map((r) => r.trim()))].slice(0, 5))
    console.log(`       ${e}`);
  verifica(
    stalli.length === 0 && errori.length === 0 && eliminati === 3,
    'postino che chiude un promemoria mentre il cliente elimina l’account: nessuno stallo (D-01)',
    `stalli ${stalli.length}, altri errori ${errori.length - stalli.length}, account eliminati ${eliminati} su 3`,
  );
  verifica(
    erroriD02.length === 0 && telefoniRimasti === 0 && ricevuteRimaste === 0,
    'ricevuta chiusa togliendo il telefono mentre il cliente lo toglie: telefono e ricevuta via, nessuno stallo (D-02)',
    `stalli ${stalliD02.length}, altri errori ${erroriD02.length - stalliD02.length}, telefoni rimasti ${telefoniRimasti}, ricevute rimaste ${ricevuteRimaste}`,
  );
}

module.exports = { ordineLockTelefoni };
