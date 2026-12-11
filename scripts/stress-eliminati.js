// Prova di robustezza dell'elenco degli account eliminati (migrazione 0016, VPS-05): eliminazioni
// in parallelo dall'app, anche due volte dallo stesso cliente (due dispositivi), insieme a
// eliminazioni dal pannello. Ogni account eliminato deve finire nell'elenco una volta sola, e
// nessun account dell'elenco deve esistere ancora. La lancia scripts/stress-db.js.
'use strict';

async function eliminazioniInParallelo({ dati, psql, query, come, q, verifica }) {
  // Clienti 124–129: solo di questo scenario (63–69 li elimina già lo scarico dei dati,
  // 118–123 li usa la prova della revisione).
  const clienti = dati.clienti.slice(124, 130);
  const dalPannello = clienti.slice(0, 2);
  const dallApp = clienti.slice(2);
  const lista = clienti.map(q).join(',');
  const presenti = Number(query(`select count(*) from auth.users where id in (${lista})`)[0]);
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
  // Il salone che elimina dal pannello mentre il cliente elimina dall'app può andare in stallo:
  // il pannello blocca l'account e poi, a cascata, il profilo; l'app blocca prima il profilo e poi
  // l'account. Postgres interrompe una delle due e l'altra elimina l'account: il risultato è lo
  // stesso, e qui si controlla proprio quello. Ogni altro errore è un problema.
  // Lo stallo è ammesso solo nelle coppie pannello + app (le ultime sessioni dell'elenco).
  const primaDelPannello = dallApp.length * 2;
  const stallo = (e, i) => i >= primaDelPannello && /deadlock detected/.test(e.err);
  const stalli = esiti.filter(stallo).length;
  const errori = esiti.filter((e, i) => /ERROR/.test(e.err) && !stallo(e, i)).map((e) => e.err);
  const [rimasti, annotati, doppi] = query(`
select (select count(*) from auth.users where id in (${lista})),
       (select count(*) from private.account_eliminati where id in (${lista})),
       (select count(*) - count(distinct id) from private.account_eliminati);`)[0]
    .split('|')
    .map(Number);
  verifica(
    presenti === clienti.length &&
      rimasti === 0 &&
      annotati === clienti.length &&
      doppi === 0 &&
      errori.length === 0,
    "eliminazioni in parallelo (app due volte, app e pannello insieme): ogni account eliminato è nell'elenco una volta sola",
    `presenti prima ${presenti}/${clienti.length}, stalli risolti ${stalli}, rimasti ${rimasti}, annotati ${annotati}/${clienti.length}, doppi ${doppi}, errori ${errori.join(' / ')}`,
  );
}

module.exports = { eliminazioniInParallelo };
