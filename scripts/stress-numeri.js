// Prova di robustezza dei numeri del salone (migrazione 0087, T5-10), chiamata da scripts/stress-db.js:
// il proprietario li rilegge di continuo mentre si confermano le giornate, poi i tempi con 30.000
// appuntamenti in due anni. I casi rari (cambio dell'ora, 31 marzo, periodi vuoti) sono in pgTAP.
'use strict';

const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const NOSTRI = `(select id from auth.users where email like '%@numeri.stress.test')`;
const BARBIERI = `(select id from public.barbieri where nome like 'Stress numeri %')`;
// Quanti giorni indietro si può ancora confermare.
const GIORNI = 7;

/** Toglie tutto ciò che è di questa prova, anche dall'elenco degli account eliminati. */
const PULIZIA = `
create temp table nostri as select id from auth.users where email like '%@numeri.stress.test';
delete from public.appuntamenti where barbiere_id in ${BARBIERI};
delete from auth.users where id in (select id from nostri);
delete from public.barbieri where nome like 'Stress numeri %';
delete from private.account_eliminati where id in (select id from nostri);`;

/** Due anni di storia; gli ultimi giorni interi sono ancora da confermare. */
const storia = (servizi) => `begin;
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', i || '@numeri.stress.test', now(),
       '{"nome": "Stress"}', '{}', now(), now()
from generate_series(1, 3000) i;
insert into public.barbieri (nome, attivo) select 'Stress numeri ' || i, false from generate_series(1, 6) i;
-- Senza trigger: è storia già passata, non prenotazioni di adesso.
set local session_replication_role = replica;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
select c.id, b.id, (array[${servizi}]::uuid[])[1 + g % 2], tstzrange(t, t + interval '15 minutes'), 1800,
       (case when t >= ((now() at time zone s.fuso_orario)::date - ${GIORNI})::timestamp at time zone s.fuso_orario then 'prenotato'
             when g % 12 = 0 then 'mancato' else 'svolto' end)::public.stato_appuntamento
from generate_series(1, 30000) g
join (select id, row_number() over (order by id) as n from ${NOSTRI} x) c on c.n = 1 + (g * 7) % 3000
join (select id, row_number() over (order by id) as n from ${BARBIERI} x) b on b.n = 1 + g % 6
cross join public.impostazioni_salone s
cross join lateral (select now() - interval '1 hour' - (g / 6) * interval '3 hours 30 minutes') x (t);
commit;
analyze public.appuntamenti; analyze public.profili;`;

const somma = (righe) => righe.reduce((tot, r) => tot + r.appuntamenti, 0);

/** Ogni lettura è una fotografia sola: i quattro modi di contare danno lo stesso totale. */
function torna(n) {
  const t = n.totali;
  return (
    [n.per_giorno ?? n.per_mese, n.per_barbiere, n.per_servizio].every(
      (gruppo) => somma(gruppo) === t.appuntamenti,
    ) && t.svolti + t.mancati + t.da_confermare <= t.appuntamenti
  );
}

async function numeriSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  query(PULIZIA);
  try {
    query(storia(dati.servizi.slice(0, 2).map(q).join(',')));
    const leggi = (periodo, giorno = 'null') =>
      `select 'numeri:' || public.numeri_salone('${periodo}', ${giorno})::text;`;
    const numeriDi = (righe) =>
      righe.filter((r) => r.startsWith('numeri:')).map((r) => JSON.parse(r.slice(7)));
    const annoPrima = `(select ((now() at time zone s.fuso_orario) - interval '1 year')::date from public.impostazioni_salone s)`;
    // A gennaio i giorni da confermare stanno in due anni diversi: si sommano.
    const aperti = () =>
      numeriDi(
        query(come(dati.proprietario, `${leggi('anno')}\n${leggi('anno', annoPrima)}`), ['-tA']),
      ).reduce((tot, n) => tot + n.totali.da_confermare, 0);
    const prima = aperti();
    const giornate = query(`
select g.giorno || ' ' || string_agg(a.id::text, ',')
from public.appuntamenti a cross join public.impostazioni_salone s
cross join lateral (select (lower(a.periodo) at time zone s.fuso_orario)::date) g (giorno)
where a.barbiere_id in ${BARBIERI} and a.stato = 'prenotato'
  and g.giorno < (now() at time zone s.fuso_orario)::date
group by g.giorno order by g.giorno`).map((riga) => riga.split(' '));
    const confermati = giornate.reduce((tot, [, ids]) => tot + ids.split(',').length, 0);
    const conferma = ([giorno, ids]) =>
      come(
        dati.proprietario,
        `select public.conferma_giornata('${giorno}', array[${ids.split(',').map(q).join(',')}]::uuid[], '{}') \\g /dev/null`,
      );
    const letture = Array.from({ length: 8 }, () =>
      come(dati.proprietario, `${leggi('anno')}\n${leggi('settimana')}\n${leggi('mese')}`),
    ).join('\n');
    const esiti = await Promise.all([
      ...[0, 1, 2].map((s) =>
        psql(
          giornate
            .filter((_, i) => i % 3 === s)
            .map(conferma)
            .join('\n'),
          ['-tA'],
        ),
      ),
      ...[0, 1, 2, 3].map(() => psql(letture, ['-tA'])),
    ]);
    const errori = conta(esiti.map((e) => e.err).join('\n'));
    const lette = numeriDi(esiti.flatMap((e) => e.out.split('\n')));
    const storte = lette.filter((n) => !torna(n)).length;
    const dopo = aperti();
    verifica(
      Object.keys(errori).length === 0 && lette.length === 4 * 8 * 3 && storte === 0,
      'numeri: riletti mentre si confermano le giornate, i conti tornano sempre',
      `${lette.length} letture, ${storte} storte ${JSON.stringify(errori)}`,
    );
    verifica(
      confermati > 0 && prima - dopo === confermati,
      'numeri: i "da confermare" calano esattamente di quelli confermati',
      `${prima} - ${dopo}, confermati ${confermati}`,
    );

    for (const [periodo, limite] of [
      ['settimana', 40],
      ['mese', 60],
      ['anno', 150],
    ]) {
      const esito = misuraEntro(soglia(limite), () =>
        mediana(
          tempiDa(
            query(
              come(
                dati.proprietario,
                copioneTempi(`select public.numeri_salone('${periodo}', null)`),
              ),
              ['-tA'],
            ),
          ),
        ),
      );
      verifica(esito.ok, `numeri: ${periodo} sotto ${soglia(limite)} ms`, esito.dettaglio);
    }
  } finally {
    query(PULIZIA);
  }
}

module.exports = { numeriSottoCarico };
