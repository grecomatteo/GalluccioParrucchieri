// Prova di robustezza dello scarico dei dati personali (migrazione 0014): tempi con tanto
// storico, scarichi di molti clienti insieme e scarico mentre l'account si sta eliminando.
// La lancia scripts/stress-db.js.
'use strict';

/** Email di prova trovate in un file scaricato. */
const emailIn = (testo) => new Set(testo.match(/[\w.]+@stress\.test/g) ?? []);

async function scaricoDeiDati({ dati, psql, query, come, q, verifica, conta }) {
  // 1. Un cliente con 1.000 appuntamenti e 500 voci nel registro degli accessi, in un registro di
  //    200.000 voci (circa un anno di rinnovi del token di qualche centinaio di clienti): il
  //    registro di Auth non ha un indice sull'utente, quindi è la parte che pesa di più.
  //    Lo scarico resta sotto i 200 ms.
  const fedele = dati.clienti[2];
  query(`
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato, nome_cliente)
select ${q(fedele)}, (array[${dati.barbieri.slice(0, 4).map(q).join(',')}]::uuid[])[1 + (i % 4)],
       ${q(dati.servizi[1])}, tstzrange(t, t + interval '30 minutes'), 'svolto', 'Cliente ' || i
from (select i, date_trunc('hour', now()) - interval '3000 days' + i * interval '61 minutes' as t
      from generate_series(1, 1000) i) x;`);
  query(`
insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
       jsonb_build_object('actor_id', case when i <= 500 then ${q(fedele)}::text else gen_random_uuid()::text end,
                          'action', 'token_refreshed', 'stress', true),
       now() - i * interval '2 minutes', '203.0.113.' || (i % 250)
from generate_series(1, 200000) i;`);
  const righe = query(
    come(
      fedele,
      `select clock_timestamp() as t0 \\gset
${Array.from({ length: 10 }, () => 'select public.esporta_miei_dati() \\g /dev/null').join('\n')}
select round(extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000 / 10, 2);
select jsonb_array_length(public.esporta_miei_dati() -> 'appuntamenti');`,
    ),
  );
  query(`delete from auth.audit_log_entries where payload ->> 'stress' = 'true'`);
  const [ms, quanti] = righe.slice(-2).map(Number);
  verifica(
    ms < 200 && quanti >= 1000,
    'scarico dei dati con 1.000 appuntamenti e 200.000 voci nel registro degli accessi sotto i 200 ms',
    `${ms} ms, ${quanti} appuntamenti`,
  );

  // 2. 30 clienti scaricano nello stesso istante: ognuno riceve solo la propria email.
  const via = new Date(Date.now() + 2000).toISOString();
  const alVia = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  const clienti = dati.clienti.slice(0, 30);
  const email = new Map(
    query(`select id, email from auth.users where email like 'cliente%@stress.test'`).map((r) =>
      r.split('|'),
    ),
  );
  const esiti = await Promise.all(
    clienti.map((c) =>
      psql(alVia + come(c, 'select public.esporta_miei_dati();'), ['-tA', '-v', 'ON_ERROR_STOP=1']),
    ),
  );
  const sbagliati = esiti.filter((e, i) => {
    const trovate = emailIn(e.out);
    return e.err.includes('ERROR') || trovate.size !== 1 || !trovate.has(email.get(clienti[i]));
  }).length;
  verifica(
    sbagliati === 0,
    '30 scarichi simultanei: ognuno riceve solo i propri dati',
    `sbagliati ${sbagliati}`,
  );

  // 3. Scarico da 5 dispositivi mentre il cliente elimina l'account: o il file completo e solo
  //    suo, o l'errore "Account non trovato". Mai dati di altri, mai errori inattesi.
  let misti = 0;
  let completi = 0;
  const errori = [];
  // Clienti 63–69: quelli che nessun altro scenario elimina o usa.
  for (let giro = 0; giro < 7; giro += 1) {
    const cliente = dati.clienti[63 + giro];
    const suaEmail = email.get(cliente);
    // Alle 20 (ora UTC): fuori dalla griglia delle 9–13 dello storico di prestazioni(), che
    // altrimenti, con la prova lanciata in quelle ore, si scontrava con questo appuntamento.
    query(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
values (${q(cliente)}, ${q(dati.barbieri[giro % 4])}, ${q(dati.servizi[0])},
  tstzrange(date_trunc('day', now()) - interval '${400 + giro} days' + interval '20 hours',
            date_trunc('day', now()) - interval '${400 + giro} days' + interval '20 hours 15 minutes'), 'svolto')`);
    const via2 = new Date(Date.now() + 1500).toISOString();
    const alVia2 = `select pg_sleep(greatest(0, extract(epoch from (${q(via2)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
    const corsa = await Promise.all([
      ...Array.from({ length: 5 }, () =>
        psql(alVia2 + come(cliente, 'select public.esporta_miei_dati();'), ['-tA']),
      ),
      psql(
        alVia2 +
          come(
            cliente,
            `select pg_sleep(random() * 0.01) \\g /dev/null\nselect public.elimina_account() \\g /dev/null`,
          ),
      ),
    ]);
    for (const e of corsa.slice(0, 5)) {
      if (e.err.includes('ERROR')) errori.push(e.err);
      else if (e.out.trim()) {
        const trovate = emailIn(e.out);
        if (trovate.size !== 1 || !trovate.has(suaEmail)) misti += 1;
        else completi += 1;
      }
    }
  }
  const inattesi = Object.keys(conta(errori.join('\n'))).filter(
    (m) => !/Account non trovato/.test(m),
  );
  verifica(
    misti === 0 && inattesi.length === 0 && completi > 0,
    'scarico durante l\'eliminazione dell\'account: file solo suo o "Account non trovato"',
    `file completi ${completi}, con dati di altri ${misti}, errori inattesi ${inattesi.join(' | ') || 'nessuno'}`,
  );
}

module.exports = { scaricoDeiDati };
