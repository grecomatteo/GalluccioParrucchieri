// Scenario della prova di robustezza per gli avvisi su Telegram del proprietario (migrazione
// 0049), chiamato da scripts/stress-db.js. Usa account suoi (avvisi…@stress.test) e chat con numeri
// alti, che nessun altro scenario tocca.
//
// - Lo stesso codice mandato da otto sessioni insieme (doppio tocco su "Avvia", aggiornamenti di
//   Telegram ripetuti): collega una sola volta, le altre rispondono codice_non_valido.
// - Venti proprietari collegano ognuno la sua chat mentre altre sessioni tolgono e ridanno loro il
//   ruolo e chiedono codici nuovi: nessun errore, nessuno stallo, e alla fine nessuna chat collegata
//   a chi non è proprietario.
'use strict';

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

async function avvisiSottoCarico({ psql, query, q, verifica }) {
  const utenti =
    query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'avvisi' || g || '@stress.test', '{"nome":"Stress"}', '{}', now(), now()
from generate_series(1, 20) g
returning id;`);
  const lista = utenti.map(q).join(', ');
  query(
    `insert into public.ruoli_utente (utente_id, ruolo) select unnest(array[${lista}]::uuid[]), 'proprietario';`,
  );
  // Un codice per account, come lo darebbe collega_avvisi_telegram.
  const codici = () =>
    query(`insert into private.codici_avvisi (utente_id, codice, scade_il)
select u, replace(gen_random_uuid()::text, '-', ''), now() + interval '15 minutes'
from unnest(array[${lista}]::uuid[]) u
on conflict (utente_id) do update set codice = excluded.codice, scade_il = excluded.scade_il
returning codice;`);

  try {
    // 1. Lo stesso codice da otto sessioni insieme.
    const [codice] = codici();
    const via = new Date(Date.now() + 1200).toISOString();
    const gare = await Promise.all(
      Array.from({ length: 8 }, (_, s) =>
        psql(
          alVia(q, via) + `select private.collega_chat_avvisi(${q(codice)}, ${9000000001 + s});\n`,
          ['-tA'],
        ),
      ),
    );
    const esiti = gare.map((g) => g.out.trim());
    verifica(
      esiti.filter((e) => e === 'collegato').length === 1 &&
        esiti.filter((e) => e === 'codice_non_valido').length === 7 &&
        gare.every((g) => !/ERROR/.test(g.err)),
      'lo stesso codice da otto sessioni insieme: collega una volta sola',
      esiti.join(', '),
    );

    // 2. Collegamenti, ruoli tolti e ridati, codici nuovi: tutto insieme.
    const tutti = codici();
    const via2 = new Date(Date.now() + 1500).toISOString();
    const corse = await Promise.all([
      ...[0, 1, 2, 3].map((s) =>
        psql(
          alVia(q, via2) +
            tutti
              .filter((_, i) => i % 4 === s)
              .map(
                (c, i) =>
                  `select private.collega_chat_avvisi(${q(c)}, ${9100000000 + s * 100 + i}) \\g /dev/null\n`,
              )
              .join(''),
          ['-tA'],
        ),
      ),
      ...[0, 1].map((s) =>
        psql(
          alVia(q, via2) +
            utenti
              .filter((_, i) => i % 2 === s)
              .map(
                (u) => `delete from public.ruoli_utente where utente_id = ${q(u)};
insert into public.ruoli_utente (utente_id, ruolo) values (${q(u)}, 'proprietario');
`,
              )
              .join(''),
          ['-tA'],
        ),
      ),
      psql(
        alVia(q, via2) +
          utenti
            .map(
              (u) => `insert into private.codici_avvisi (utente_id, codice, scade_il)
values (${q(u)}, replace(gen_random_uuid()::text, '-', ''), now() + interval '15 minutes')
on conflict (utente_id) do update set codice = excluded.codice, scade_il = excluded.scade_il;
`,
            )
            .join(''),
        ['-tA'],
      ),
    ]);
    const errori = corse.flatMap((c) => c.err.split('\n').filter((r) => /ERROR/.test(r)));
    // Tolgo il ruolo a metà: le loro chat devono sparire.
    query(
      `delete from public.ruoli_utente where utente_id in (${utenti.slice(0, 10).map(q).join(', ')});`,
    );
    const orfane = Number(
      query(`select count(*) from private.destinatari_avvisi d
where d.utente_id in (${lista})
  and not exists (select 1 from public.ruoli_utente r where r.utente_id = d.utente_id and r.ruolo = 'proprietario')`)[0],
    );
    const doppie = Number(
      query(`select count(*) - count(distinct chat_id) from private.destinatari_avvisi`)[0],
    );
    verifica(
      errori.length === 0 && orfane === 0 && doppie === 0,
      'collegamenti mentre i ruoli cambiano: niente errori, nessuna chat a chi non è proprietario',
      `errori ${errori.length}${errori[0] ? `: ${errori[0]}` : ''}, chat senza ruolo ${orfane}, doppie ${doppie}`,
    );
  } finally {
    query(`delete from auth.users where email like 'avvisi%@stress.test';`);
  }
}

module.exports = { avvisiSottoCarico };
