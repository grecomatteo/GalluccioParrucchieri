// Prova di robustezza della revoca dell'accesso Apple (migrazione 0102), chiamata da
// scripts/stress-db.js: clienti che consegnano, si eliminano ed eliminano dal pannello mentre tre
// postini scambiano e revocano. Alla fine ogni chiave ottenuta da un account eliminato è stata
// revocata una volta sola, e nessuna di chi è rimasto. I casi rari sono in pgTAP.
'use strict';

const { randomUUID } = require('node:crypto');
const { alVia, tra, righeErrore } = require('./stress-fedelta');

const CLIENTI = 90;
const NOSTRI = `(select id from auth.users where email like '%@apple.stress.test')`;
const PULIZIA = `create temp table nostri as select id from auth.users where email like '%@apple.stress.test';
delete from auth.users where id in (select id from nostri);
delete from private.account_eliminati where id in (select id from nostri);
delete from private.revoche_apple where chiave_cifrata like 'v1.stress.%';
drop table if exists private.stress_apple;`;

/**
 * Un postino: prende una consegna, "la scambia" (la chiave porta l'id del cliente, così alla fine si
 * controlla di chi era), la chiude; poi prende una revoca e la segna. Ogni passo è una transazione.
 */
const postino = `do $$
declare
  c record;
  r record;
  fine constant timestamptz := clock_timestamp() + interval '6 seconds';
begin
  while clock_timestamp() < fine loop
    select * into c from private.prendi_consegne_apple(1);
    commit;
    if c.presa is not null then
      perform pg_sleep(random() * 0.01);
      perform private.chiudi_consegna_apple(c.utente_id, c.origine, c.presa,
        'v1.stress.' || c.utente_id || '.' || c.origine);
      commit;
    end if;
    select * into r from private.prendi_revoche_apple(1);
    commit;
    if r.presa is not null then
      insert into private.stress_apple values (r.chiave_cifrata);
      perform private.segna_revoca_apple(r.id, r.presa, true);
      commit;
    end if;
    if c.presa is null and r.presa is null then perform pg_sleep(0.01); end if;
  end loop;
end;
$$;`;

async function revocheAppleInCorsa({ psql, query, come, q, verifica }) {
  query(PULIZIA);
  try {
    const clienti = Array.from({ length: CLIENTI }, () => randomUUID());
    query(`create table private.stress_apple (chiave text);
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ${clienti.map((c) => `(${q(c)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${c}@apple.stress.test', '{}', '{}', now(), now())`).join(',')};
insert into auth.identities (user_id, provider, provider_id, identity_data, created_at, updated_at)
select id, 'apple', 'stress-' || id, '{}', now(), now() from ${NOSTRI} x;`);

    const via = alVia(q, tra(1500));
    const sessioni = [psql(via + postino), psql(via + postino), psql(via + postino)];
    // Nove sessioni, dieci clienti ciascuna: consegna da due strade, poi un terzo si elimina
    // dall'app (anche due volte insieme), un terzo sparisce dal pannello, un terzo resta.
    for (let s = 0; s < 9; s += 1) {
      const miei = clienti.filter((_, i) => i % 9 === s);
      const passi = miei.map((c) => {
        const consegna = ['iphone', 'browser'].map((o) =>
          come(
            c,
            `select public.consegna_accesso_apple('${o}', 'c.${randomUUID()}') \\g /dev/null`,
          ),
        );
        const n = clienti.indexOf(c) % 3;
        const pausa = `select pg_sleep(${(Math.random() * 0.12).toFixed(3)}) \\g /dev/null`;
        const elimina = [
          come(c, 'select public.elimina_account() \\g /dev/null'),
          `delete from auth.users where id = ${q(c)};`,
          '',
        ][n];
        return [...consegna, pausa, elimina].join('\n');
      });
      sessioni.push(psql(via + passi.join('\n')));
    }
    const esiti = await Promise.all(sessioni);
    const errori = righeErrore(esiti);

    const [riga] = query(`
with attese as (
  -- Una chiave per ogni consegna chiusa: tra quelle dei clienti, in coda o già revocata.
  select chiave_cifrata as chiave, 'cliente' as dove from private.chiavi_apple where chiave_cifrata like 'v1.stress.%'
  union all select chiave_cifrata, 'coda' from private.revoche_apple where chiave_cifrata like 'v1.stress.%'
  union all select chiave, 'revocata' from private.stress_apple
), per_chiave as (
  select chiave, array_agg(dove) as dove,
    exists (select 1 from auth.users u where u.id = split_part(chiave, '.', 3)::uuid) as vivo
  from attese group by chiave
)
select count(*) filter (where vivo and dove <> array['cliente'])
  || ' ' || count(*) filter (where not vivo and dove <> array['revocata'])
  || ' ' || count(*) filter (where vivo) || ' ' || count(*) filter (where not vivo) from per_chiave`);
    const [sbagliateVivi, sbagliateEliminati, vivi, eliminati] = riga.split(' ').map(Number);
    verifica(
      errori.length === 0,
      'apple: consegne, scambi, eliminazioni e revoche insieme, nessuno stallo e nessun errore',
      errori.slice(0, 3).join(' | '),
    );
    verifica(
      sbagliateVivi === 0 && sbagliateEliminati === 0 && vivi === 60 && eliminati > 20,
      'apple: ogni chiave di un account eliminato si revoca una volta sola, le altre mai',
      `${vivi} di chi resta, ${eliminati} revocate, sbagliate ${sbagliateVivi} e ${sbagliateEliminati}`,
    );
  } finally {
    query(PULIZIA);
  }
}

module.exports = { revocheAppleInCorsa };
