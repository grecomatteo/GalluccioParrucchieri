// Prova di robustezza dell'elenco degli account eliminati (migrazione 0016, VPS-05): eliminazioni
// in parallelo dall'app, anche due volte dallo stesso cliente (due dispositivi), insieme a
// eliminazioni dal pannello. Ogni account eliminato deve finire nell'elenco una volta sola, e
// nessun account dell'elenco deve esistere ancora. La lancia scripts/stress-db.js.
'use strict';

async function eliminazioniInParallelo({ dati, psql, query, come, q, verifica }) {
  const clienti = dati.clienti.slice(64, 70);
  const dalPannello = clienti.slice(0, 2);
  const dallApp = clienti.slice(2);
  const via = new Date(Date.now() + 2000).toISOString();
  const alVia = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  const sessioni = [
    // Ogni cliente preme "Elimina account" da due dispositivi insieme.
    ...dallApp.flatMap((c) => [
      psql(alVia + come(c, 'select public.elimina_account() \\g /dev/null')),
      psql(alVia + come(c, 'select public.elimina_account() \\g /dev/null')),
    ]),
    // Il salone elimina dal pannello mentre il cliente elimina dall'app.
    ...dalPannello.flatMap((c) => [
      psql(`${alVia}delete from auth.users where id = ${q(c)};`),
      psql(alVia + come(c, 'select public.elimina_account() \\g /dev/null')),
    ]),
  ];
  const esiti = await Promise.all(sessioni);
  const errori = esiti
    .map((e) => e.err)
    .filter((e) => /ERROR/.test(e) && !/Accesso richiesto|could not serialize/.test(e));
  const lista = clienti.map(q).join(',');
  const [rimasti, annotati, doppi] = query(`
select (select count(*) from auth.users where id in (${lista})),
       (select count(*) from private.account_eliminati where id in (${lista})),
       (select count(*) - count(distinct id) from private.account_eliminati);`)[0]
    .split('|')
    .map(Number);
  verifica(
    rimasti === 0 && annotati === clienti.length && doppi === 0 && errori.length === 0,
    "eliminazioni in parallelo (app due volte, app e pannello insieme): ogni account eliminato è nell'elenco una volta sola",
    `rimasti ${rimasti}, annotati ${annotati}/${clienti.length}, doppi ${doppi}, errori ${errori.join(' / ')}`,
  );
}

module.exports = { eliminazioniInParallelo };
