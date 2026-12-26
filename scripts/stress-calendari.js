// Prova di robustezza dei calendari collegati (migrazione 0088, T5-11), chiamata da
// scripts/stress-db.js: la stessa persona che collega dieci calendari insieme, chi perde il ruolo o
// elimina l'account mentre collega, 50 letture insieme mentre si prenota, il tempo del file più grande.
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const BARBIERI = `(select id from public.barbieri where nome like 'Stress calendari %')`;
const CLIENTI = `(select id from public.clienti_senza_app where nome like 'Stress calendari %')`;
const PULIZIA = `
create temp table nostri as select id from auth.users where email like '%@calendari.stress.test';
delete from public.appuntamenti where barbiere_id in ${BARBIERI};
delete from public.clienti_senza_app where nome like 'Stress calendari %';
delete from auth.users where id in (select id from nostri);
delete from public.barbieri where nome like 'Stress calendari %';
delete from private.account_eliminati where id in (select id from nostri);`;

const collega = (nome, tutto) =>
  `select 'esito:' || public.collega_calendario('${nome}', ${tutto}, true)::text;`;
const esitiDi = (risposte) =>
  risposte.flatMap(({ out }) =>
    out
      .split('\n')
      .filter((r) => r.startsWith('esito:'))
      .map((r) => JSON.parse(r.slice(6))),
  );

async function calendariSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const persona = (nome, ruolo) => {
    const id = randomUUID();
    query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${nome}@calendari.stress.test', '{"nome": "Stress"}', '{}', now(), now());
insert into public.ruoli_utente (utente_id, ruolo) values (${q(id)}, '${ruolo}');`);
    return id;
  };
  const via = () => {
    const istante = new Date(Date.now() + 1200).toISOString();
    return `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  };
  const leggi = (gettone) =>
    `begin; set local role anon; select convert_from(public.calendario('${gettone}'), 'UTF8'); commit;\n`;
  query(PULIZIA);
  try {
    // Dieci richieste insieme, anche con il doppio tocco: mai più di cinque.
    const luigi = persona('luigi', 'proprietario');
    let alVia = via();
    const dieci = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        psql(alVia + come(luigi, collega(`Numero ${i}`, true)), ['-tA']),
      ),
    );
    const nati = esitiDi(dieci);
    const errori = conta(dieci.map((r) => r.err).join('\n'));
    verifica(
      nati.length === 5 &&
        new Set(nati.map((n) => n.gettone)).size === 5 &&
        Object.keys(errori).length === 1 &&
        errori['Hai già cinque calendari: scollegane uno'] === 5,
      'calendari: dieci collegati insieme dalla stessa persona, ne nascono cinque',
      `${nati.length} ${JSON.stringify(errori)}`,
    );

    // Il ruolo tolto, l'account eliminato o l'accesso riscritto come fa public.aggiungi_staff (da
    // proprietario a barbiere) nello stesso istante in cui collega.
    const storti = [];
    for (let giro = 0; giro < 9; giro += 1) {
      const chi = persona(`giro-${giro}`, 'proprietario');
      alVia = via();
      const togli = [
        `delete from public.ruoli_utente where utente_id = ${q(chi)};`,
        `delete from auth.users where id = ${q(chi)};`,
        `begin; delete from public.ruoli_utente where utente_id = ${q(chi)}; insert into public.ruoli_utente (utente_id, ruolo) values (${q(chi)}, 'barbiere'); commit;`,
      ][giro % 3];
      const risposte = await Promise.all([
        ...[0, 1, 2].map((i) => psql(alVia + come(chi, collega(`Giro ${i}`, true)), ['-tA'])),
        psql(alVia + togli),
      ]);
      const visti = Object.keys(conta(risposte.map((r) => r.err).join('\n')));
      const [rimasti] = query(
        `select count(*) from private.calendari_collegati where persona_id = ${q(chi)}`,
      );
      const attesi = ['Solo il salone', 'Tutto il salone lo vede solo il proprietario'];
      if (rimasti !== '0' || visti.some((e) => !attesi.includes(e)))
        storti.push(`${giro}: ${rimasti} rimasti, ${visti.join(' / ')}`);
    }
    verifica(
      storti.length === 0,
      'calendari: ruolo tolto o cambiato, o account eliminato, mentre collega: non resta niente e nessuno stallo',
      storti.join('; '),
    );

    // Tutto il salone, tredici mesi: sei barbieri, circa 12.000 appuntamenti di 480 clienti.
    query(`begin;
insert into public.barbieri (nome, attivo) select 'Stress calendari ' || i, false from generate_series(1, 6) i;
insert into public.clienti_senza_app (nome, cognome) select 'Stress calendari ' || i, 'Rossi' from generate_series(1, 480) i;
set local session_replication_role = replica;
with barbieri as (select id, row_number() over (order by id) - 1 as posto from ${BARBIERI} b),
  clienti as (select id, row_number() over (order by id) - 1 as posto from ${CLIENTI} c)
insert into public.appuntamenti (barbiere_id, servizio_id, periodo, prezzo_centesimi, stato, cliente_senza_app_id)
select b.id, ${q(dati.servizi[1])}, tstzrange(t, t + interval '15 minutes'), 1800, 'prenotato', c.id
from barbieri b, generate_series(0, 1999) g, clienti c, lateral (select now() - interval '29 days' + g * interval '4 hours 40 minutes') x (t)
where c.posto = b.posto * 80 + g % 80;
commit;
analyze public.appuntamenti;`);
    const gettone = nati[0].gettone;
    const [barbiere] = query(`select min(id::text) from ${BARBIERI} x`);
    const intero = (file) =>
      file.startsWith('BEGIN:VCALENDAR') &&
      file.trimEnd().endsWith('END:VCALENDAR') &&
      file.split('BEGIN:VEVENT').length === file.split('END:VEVENT').length;
    alVia = via();
    // Le scritture entrano ed escono tra un appuntamento e l'altro mentre si legge.
    const [scritture, ...letture] = await Promise.all([
      psql(
        `${alVia}set session_replication_role = replica;\n${Array.from(
          { length: 40 },
          (_, i) =>
            `insert into public.appuntamenti (barbiere_id, servizio_id, periodo, prezzo_centesimi) select ${q(barbiere)}, ${q(dati.servizi[1])}, tstzrange(t, t + interval '15 minutes'), 1800 from (select now() - interval '29 days' + ${i} * interval '4 hours 40 minutes' + interval '1 hour') x (t);`,
        ).join('\n')}`,
      ),
      ...Array.from({ length: 50 }, () => psql(alVia + leggi(gettone), ['-tA'])),
    ]);
    const erroriLettura = conta(letture.map((r) => r.err).join('\n') + scritture.err);
    const rotti = letture.filter((r) => !intero(r.out.replace(/\r/g, '').trim())).length;
    verifica(
      rotti === 0 && Object.keys(erroriLettura).length === 0,
      'calendari: 50 letture insieme di tutto il salone mentre si prenota, file sempre interi',
      `${rotti} rotti ${JSON.stringify(erroriLettura)}`,
    );

    // Con i nomi dei clienti è il caso più lento.
    for (const [mostra, quale] of [
      [false, 'senza nomi'],
      [true, 'con i nomi'],
    ]) {
      query(
        `update private.calendari_collegati set mostra_nome = ${mostra} where persona_id = ${q(luigi)};`,
      );
      const esito = misuraEntro(soglia(200), () =>
        mediana(
          tempiDa(
            query(
              `begin;\nset local role anon;\n${copioneTempi(`select public.calendario('${gettone}')`)}\ncommit;`,
              ['-tA'],
            ),
          ),
        ),
      );
      verifica(
        esito.ok,
        `calendari: tutto il salone per 13 mesi, ${quale}, sotto ${soglia(200)} ms`,
        esito.dettaglio,
      );
    }

    query(`delete from public.ruoli_utente where utente_id = ${q(luigi)};`);
    const dopo = await Promise.all(nati.map((n) => psql(leggi(n.gettone), ['-tA'])));
    const rifiutati = conta(dopo.map((r) => r.err).join('\n'))['Non trovato'];
    verifica(
      rifiutati === 5,
      'calendari: tolto il ruolo, nessun indirizzo risponde più',
      `${rifiutati} su 5`,
    );
  } finally {
    query(PULIZIA);
  }
}

module.exports = { calendariSottoCarico };
