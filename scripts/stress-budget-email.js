// Scenario della prova di robustezza per il tetto giornaliero delle email (migrazione 0042),
// chiamato da scripts/stress-db.js. Usa un cliente suo (tetto@stress.test) e un giorno lontano
// (120), che nessun altro scenario tocca.
//
// - Sei postini prenotano insieme 300 email con 40 posti liberi nel tetto: ne partono esattamente
//   40, il conteggio del giorno è giusto, nessun errore e nessuno stallo.
// - Lo stesso messaggio prenotato da due sessioni insieme (nuovo tentativo): conta una volta sola.
// - Le prenotazioni mentre il postino chiude le righe con segna_inviata e rimanda: niente stalli
//   (ordine dei lock: telefoni → coda, il lock del tetto solo in prenota_email).
// - Avvisi di inattività (0044) presi da tre postini mentre altri tre prenotano email: il totale
//   del giorno è esattamente il tetto e gli avvisi non passano la metà.
// Tempo: una prenotazione sotto 5 ms con il tetto pieno e 10.000 email nel giorno.
'use strict';

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

async function budgetEmailSottoCarico({ dati, psql, query, q, verifica }) {
  const cliente =
    query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tetto@stress.test', '{"nome":"Stress"}', '{}', now(), now())
returning id;`)[0];
  const [a] = dati.barbieri;
  const [, s30] = dati.servizi;
  const tetto = query('select email_al_giorno from public.impostazioni_salone')[0];
  const app = query(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (${q(cliente)}, ${q(a)}, ${q(s30)}, tstzrange(current_date + 120 + time '09:00', current_date + 120 + time '09:30'))
returning id;`)[0];
  // Righe già prese da un postino, ognuna con la sua presa, come dopo prendi_lotto.
  const righe = (quante) =>
    query(`insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, stato, preso_il, presa)
select ${q(cliente)}, 'annullata_per_chiusura', 'push_e_email', ${q(app)},
       (select periodo from public.appuntamenti where id = ${q(app)}), 'in_invio', now(), gen_random_uuid()
from generate_series(1, ${quante})
returning id || '|' || presa;`).map((r) => r.split('|'));

  try {
    // 1. Sei postini, 300 email, 40 posti.
    const prima = Number(
      query(
        'select private.email_inviate_il((now() at time zone fuso_orario)::date) from public.impostazioni_salone',
      )[0],
    );
    query(`update public.impostazioni_salone set email_al_giorno = ${prima + 40};`);
    const prese = righe(300);
    const via = new Date(Date.now() + 1500).toISOString();
    const esiti = await Promise.all(
      Array.from({ length: 6 }, (_, s) =>
        psql(
          alVia(q, via) +
            prese
              .filter((_, i) => i % 6 === s)
              .map(
                ([id, presa]) => `select esito from private.prenota_email(${id}, ${q(presa)});\n`,
              )
              .join(''),
          ['-tA'],
        ),
      ),
    );
    const risposte = esiti.flatMap((e) => e.out.split('\n').filter((r) => r !== ''));
    const errori = esiti.flatMap((e) => e.err.split('\n').filter((r) => /ERROR/.test(r)));
    const partite = risposte.filter((r) => r === 'invia').length;
    const dopo = Number(
      query(
        'select private.email_inviate_il((now() at time zone fuso_orario)::date) from public.impostazioni_salone',
      )[0],
    );
    verifica(
      partite === 40 && dopo === prima + 40 && errori.length === 0 && risposte.length === 300,
      'sei postini sul tetto: partono esattamente i posti liberi, senza errori',
      `partite ${partite}, contate ${dopo - prima}, risposte ${risposte.length}, errori ${errori.length}`,
    );

    // 2. Lo stesso messaggio da due sessioni insieme (con un posto libero in più): conta una volta.
    query(`update public.impostazioni_salone set email_al_giorno = email_al_giorno + 20;`);
    const doppie = righe(20);
    const via2 = new Date(Date.now() + 1200).toISOString();
    const gare = await Promise.all(
      [0, 1].map(() =>
        psql(
          alVia(q, via2) +
            doppie
              .map(
                ([id, presa]) => `select esito from private.prenota_email(${id}, ${q(presa)});\n`,
              )
              .join(''),
          ['-tA'],
        ),
      ),
    );
    const contate = Number(
      query(
        'select private.email_inviate_il((now() at time zone fuso_orario)::date) from public.impostazioni_salone',
      )[0],
    );
    const tutteInvia = gare.every(
      (g) => g.out.split('\n').filter((r) => r === 'invia').length === 20,
    );
    verifica(
      contate === prima + 60 && tutteInvia && gare.every((g) => !/ERROR/.test(g.err)),
      'stesso messaggio prenotato due volte insieme: parte per tutte e due, contato una volta',
      `contate ${contate - prima} su 60`,
    );

    // 3. Prenotazioni mentre altri postini chiudono righe (segna_inviata con telefoni, rimanda a
    //    domani): mai 40P01.
    query(`update public.impostazioni_salone set email_al_giorno = 1000;`);
    query(`insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (${q(cliente)}, 'ExponentPushToken[stress-tetto-a1b2c3]', 'ios') on conflict do nothing;`);
    const telefono = query(
      `select id from public.dispositivi_notifiche where utente_id = ${q(cliente)} limit 1`,
    )[0];
    const miste = righe(240);
    const via3 = new Date(Date.now() + 1500).toISOString();
    const corse = await Promise.all(
      Array.from({ length: 6 }, (_, s) =>
        psql(
          alVia(q, via3) +
            miste
              .filter((_, i) => i % 6 === s)
              .map(([id, presa], i) => {
                const ricevute = q(
                  JSON.stringify([{ dispositivo_id: telefono, ticket: `t-${id}` }]),
                );
                return `select private.prenota_email(${id}, ${q(presa)}) \\g /dev/null
${i % 2 === 0 ? `select private.segna_inviata(${id}, ${q(presa)}, ${ricevute}::jsonb);` : `select private.rimanda(${id}, ${q(presa)}, ${ricevute}::jsonb, true, now() + interval '1 day');`}
`;
              })
              .join(''),
          ['-tA'],
        ),
      ),
    );
    const erroriCorse = corse.flatMap((e) => e.err.split('\n').filter((r) => /ERROR/.test(r)));
    const aperte = Number(
      query(
        `select count(*) from private.coda_notifiche where appuntamento_id = ${q(app)} and id >= ${miste[0][0]} and stato = 'in_invio'`,
      )[0],
    );
    verifica(
      erroriCorse.length === 0 && aperte === 0,
      'prenotazioni mentre si chiudono le righe: nessuno stallo, ogni riga chiusa',
      `errori ${erroriCorse.length}${erroriCorse[0] ? `: ${erroriCorse[0]}` : ''}, ancora in invio ${aperte}`,
    );

    // 5. Avvisi di inattività (0044) e notifiche insieme: tre postini prendono avvisi mentre tre
    //    prenotano email. Il totale del giorno arriva esattamente al tetto, gli avvisi mai oltre la
    //    metà. Le email di questo scenario si spostano a ieri, così il conto parte da quasi zero.
    query(
      `update private.coda_notifiche set email_inviata_il = email_inviata_il - interval '2 days' where appuntamento_id = ${q(app)};`,
    );
    const base = Number(
      query(
        'select private.email_inviate_il((now() at time zone fuso_orario)::date) from public.impostazioni_salone',
      )[0],
    );
    query(`update public.impostazioni_salone set email_al_giorno = ${2 * base + 40};
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'avviso' || g || '@stress.test', now(), '{"nome":"Stress"}', '{}', now(), now()
from generate_series(1, 40) g;
-- Attività "nel futuro": il postino non li considera tornati (prova di carico, non di regole).
insert into private.avvisi_inattivita (utente_id, attivita_il, cancellazione_dal, invia_dopo)
select id, now() + interval '1 year', now() + interval '2 years', now() - interval '1 minute'
from auth.users where email like 'avviso%@stress.test';`);
    const notifiche = righe(60);
    const via5 = new Date(Date.now() + 1500).toISOString();
    const misti = await Promise.all([
      ...[0, 1, 2].map(() =>
        psql(
          alVia(q, via5) + 'select count(*) from private.prendi_avvisi_inattivita(10);\n'.repeat(5),
          ['-tA'],
        ),
      ),
      ...[0, 1, 2].map((s) =>
        psql(
          alVia(q, via5) +
            notifiche
              .filter((_, i) => i % 3 === s)
              .map(
                ([id, presa]) => `select esito from private.prenota_email(${id}, ${q(presa)});\n`,
              )
              .join(''),
          ['-tA'],
        ),
      ),
    ]);
    const avvisiPresi = misti
      .slice(0, 3)
      .flatMap((m) => m.out.split('\n').filter((r) => r !== ''))
      .reduce((a, r) => a + Number(r), 0);
    const notificheInviate = misti
      .slice(3)
      .flatMap((m) => m.out.split('\n'))
      .filter((r) => r === 'invia').length;
    const totale =
      Number(
        query(
          'select private.email_inviate_il((now() at time zone fuso_orario)::date) from public.impostazioni_salone',
        )[0],
      ) - base;
    verifica(
      totale === 40 &&
        avvisiPresi + notificheInviate === 40 &&
        avvisiPresi <= 20 &&
        misti.every((m) => !/ERROR/.test(m.err)),
      'avvisi di inattività e notifiche insieme: il tetto esatto, gli avvisi entro metà',
      `avvisi ${avvisiPresi}, notifiche ${notificheInviate}, contate ${totale}`,
    );
    query(`create temp table via_avvisi as select id from auth.users where email like 'avviso%@stress.test';
delete from auth.users where id in (select id from via_avvisi);
delete from private.account_eliminati where id in (select id from via_avvisi);`);

    // 4. Tempo di una prenotazione con il tetto pieno e 10.000 email nel giorno.
    query(`insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, stato, chiuso_il, email_inviata_il)
select ${q(cliente)}, 'confermata', 'push_o_email', ${q(app)}, (select periodo from public.appuntamenti where id = ${q(app)}), 'inviata', now(), now()
from generate_series(1, 10000);
update public.impostazioni_salone set email_al_giorno = 60;
analyze private.coda_notifiche;`);
    const [[id, presa]] = righe(1);
    const tempi = query(`\\timing on
${`select esito from private.prenota_email(${id}, ${q(presa)});\n`.repeat(20)}`)
      .map((r) => /^Time: ([\d.]+) ms/.exec(r)?.[1])
      .filter(Boolean)
      .map(Number)
      .sort((x, y) => x - y);
    const mediana = tempi[Math.floor(tempi.length / 2)] ?? Infinity;
    verifica(
      mediana < 5,
      'prenota_email con il tetto pieno e 10.000 email nel giorno: sotto 5 ms',
      `mediana ${mediana} ms`,
    );
  } finally {
    query(`delete from private.ricevute_push where notifica_id in (select id from private.coda_notifiche where appuntamento_id = ${q(app)});
delete from private.coda_notifiche where appuntamento_id = ${q(app)};
delete from public.appuntamenti where id = ${q(app)};
delete from public.dispositivi_notifiche where utente_id = ${q(cliente)};
delete from auth.users where id = ${q(cliente)};
delete from private.account_eliminati where id = ${q(cliente)};
update public.impostazioni_salone set email_al_giorno = ${Number(tetto)};`);
  }
}

module.exports = { budgetEmailSottoCarico };
