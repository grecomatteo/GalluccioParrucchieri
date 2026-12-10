// Scenari della prova di robustezza per la coda delle notifiche (migrazione 0023), chiamati da
// scripts/stress-db.js. Usano i clienti 104–105, che nessun altro scenario tocca, e un giorno
// lontano (90) per non incrociare gli altri.
//
// - Quattro postini prendono lotti in parallelo da migliaia di messaggi: ognuno preso una volta
//   sola, nessuno dimenticato.
// - Segna inviata e segna fallita in parallelo sullo stesso messaggio: vince uno solo.
// - Prestazioni: presa di un lotto di 100 con 100.000 righe in coda (< 50 ms), miei_appuntamenti
//   con 1.000 appuntamenti (< 50 ms).
// Le invarianti della coda dopo il carico casuale degli altri scenari sono in invarianti().
'use strict';

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

async function codaInParallelo({ dati, psql, query, q, verifica }) {
  const [primo, secondo] = dati.clienti.slice(104, 106);
  const [a, , , , spento] = dati.barbieri;
  const [, s30] = dati.servizi;
  // Un appuntamento del salone per il primo cliente, a cui appendere i messaggi finti.
  const app = query(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (${q(primo)}, ${q(a)}, ${q(s30)}, tstzrange(current_date + 90 + time '09:00', current_date + 90 + time '09:30'))
returning id;`)[0];

  // 1. Quattro postini, 3.000 messaggi da mandare subito.
  query(`insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo)
select ${q(primo)}, 'confermata', 'push_o_email', ${q(app)},
       (select periodo from public.appuntamenti where id = ${q(app)}), now() - make_interval(secs => g)
from generate_series(1, 3000) g;`);
  const daMandare = Number(
    query(
      `select count(*) from private.coda_notifiche where stato = 'in_attesa' and invia_dopo <= now()`,
    )[0],
  );
  const postino = `select id from private.prendi_lotto(37);
select id from private.prendi_lotto(37);
`.repeat(60);
  const via = new Date(Date.now() + 1500).toISOString();
  const esiti = await Promise.all(
    Array.from({ length: 4 }, () => psql(alVia(q, via) + postino, ['-tA'])),
  );
  const presi = esiti.flatMap((e) => e.out.split('\n').filter((r) => /^\d+$/.test(r)));
  const errori = esiti.flatMap((e) => e.err.split('\n').filter((r) => /ERROR/.test(r)));
  const doppi = presi.length - new Set(presi).size;
  const rimasti = Number(
    query(
      `select count(*) from private.coda_notifiche where stato = 'in_attesa' and invia_dopo <= now() - interval '1 second'`,
    )[0],
  );
  verifica(
    doppi === 0 && errori.length === 0,
    'quattro postini in parallelo: ogni messaggio preso una volta sola, senza errori',
    `presi ${presi.length} su ${daMandare}, doppi ${doppi}, errori ${errori.length}`,
  );
  verifica(
    rimasti === 0 && presi.length >= 3000,
    'tutti i messaggi da mandare sono stati presi',
    `rimasti ${rimasti}`,
  );

  // 2. Lo stesso messaggio segnato inviato e fallito insieme, 20 volte: vince uno solo, e una
  //    riga chiusa resta chiusa.
  const ids = query(
    `select id from private.coda_notifiche where appuntamento_id = ${q(app)} and stato = 'in_invio' order by id limit 20`,
  );
  const via2 = new Date(Date.now() + 1200).toISOString();
  const gare = await Promise.all(
    ids.flatMap((id) => [
      psql(alVia(q, via2) + `select private.segna_inviata(${id});`, ['-tA']),
      psql(alVia(q, via2) + `select private.segna_fallita(${id}, 'gara', true);`, ['-tA']),
    ]),
  );
  const erroriGara = gare.flatMap((e) => e.err.split('\n').filter((r) => /ERROR/.test(r)));
  let vincitoriSbagliati = 0;
  for (let i = 0; i < ids.length; i += 1) {
    const inviata = gare[2 * i].out.trim() === 't';
    const fallita = gare[2 * i + 1].out.trim() !== '';
    if (inviata === fallita) vincitoriSbagliati += 1;
  }
  verifica(
    vincitoriSbagliati === 0 && erroriGara.length === 0,
    'inviata e fallita insieme sullo stesso messaggio: vince uno solo',
    `gare sbagliate ${vincitoriSbagliati}, errori ${erroriGara.length}`,
  );

  // 3. Prestazioni con 100.000 righe in coda: quasi tutte chiuse, molte in attesa nel futuro,
  //    100 da mandare. Ogni misura in una transazione annullata, così le righe restano.
  query(`delete from private.coda_notifiche where appuntamento_id = ${q(app)};
insert into private.coda_notifiche (destinatario_id, tipo, canale, appuntamento_id, periodo_previsto, invia_dopo, stato, chiuso_il)
select ${q(secondo)}, 'confermata', 'push_o_email', ${q(app)}, (select periodo from public.appuntamenti where id = ${q(app)}),
       case when g <= 100 then now() - interval '1 minute'
            when g <= 20000 then now() + make_interval(mins => g)
            else now() - make_interval(mins => g) end,
       case when g <= 20000 then 'in_attesa'::private.stato_notifica else 'inviata' end,
       case when g <= 20000 then null else now() - make_interval(mins => g) end
from generate_series(1, 100000) g;
analyze private.coda_notifiche;`);
  const tempi = [];
  for (let i = 0; i < 7; i += 1) {
    const r = query(`begin;
select clock_timestamp() as t0 \\gset
select count(*) from private.prendi_lotto(100) \\g /dev/null
select round(extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000, 2);
rollback;`);
    tempi.push(Number(r.at(-1)));
  }
  tempi.sort((x, y) => x - y);
  const mediana = tempi[3];
  console.log(
    `     presa di un lotto di 100 con 100.000 righe in coda: ${mediana} ms (mediana di 7)`,
  );
  verifica(mediana < 50, 'presa di un lotto di 100 sotto i 50 ms con 100.000 righe in coda');
  query(`delete from private.coda_notifiche where appuntamento_id = ${q(app)};
delete from public.appuntamenti where id = ${q(app)};`);

  // 4. miei_appuntamenti con 1.000 appuntamenti del cliente (storico di anni), sul barbiere
  //    disattivato e di notte per non incrociare lo storico degli altri scenari.
  query(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
select ${q(secondo)}, ${q(spento)}, ${q(s30)},
       tstzrange(date_trunc('day', now()) - make_interval(days => 3 * g) + interval '3 hours',
                 date_trunc('day', now()) - make_interval(days => 3 * g) + interval '3 hours 30 minutes'),
       'svolto'
from generate_series(1, 1000) g;`);
  const claims = JSON.stringify({ sub: secondo, role: 'authenticated' });
  const r = query(`begin;
select set_config('request.jwt.claims', ${q(claims)}, true), set_config('role', 'authenticated', true) \\g /dev/null
select count(*) from public.miei_appuntamenti() \\g /dev/null
select clock_timestamp() as t0 \\gset
${'select count(*) from public.miei_appuntamenti() \\g /dev/null\n'.repeat(20)}
select round(extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000 / 20, 2);
select count(*) from public.miei_appuntamenti();
rollback;`);
  const ms = Number(r.at(-2));
  const quanti = Number(r.at(-1));
  console.log(`     miei_appuntamenti con ${quanti} appuntamenti: ${ms} ms`);
  verifica(quanti === 1000 && ms < 50, 'miei_appuntamenti con 1.000 appuntamenti sotto i 50 ms');
  query(`delete from public.appuntamenti where cliente_id = ${q(secondo)};`);
}

module.exports = { codaInParallelo };
