// Prova di robustezza della carta fedeltà (tappa 4), chiamata da scripts/stress-db.js.
//
// - 20 sessioni sulla stessa carta: timbri a mano in più e in meno mentre altri appuntamenti
//   diventano svolti e tornano indietro.
// - Il numero di timbri cambia (serratura esclusiva, come farà il gestionale) mentre si timbra.
// - Account dello staff eliminato mentre un altro muove le carte che aveva toccato, con l'incrocio
//   forzato a ogni giro; cliente che elimina l'account mentre riceve timbri.
// Le invarianti (invariantiFedelta) valgono dopo ogni scenario, anche per le PR successive.
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia } = require('./stress-tempi');

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
const tra = (ms) => new Date(Date.now() + ms).toISOString();
const righeErrore = (esiti) =>
  esiti.flatMap((e) => e.err.split('\n').filter((r) => /ERROR/.test(r)));

function nuovoAccount(query, q, nome, ruolo) {
  const id = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${nome}-${id.slice(0, 8)}@stress.test', '{}', '{"nome":"Stress"}', now(), now());
${ruolo ? `insert into public.ruoli_utente (utente_id, ruolo) values (${q(id)}, ${q(ruolo)});` : ''}`);
  return id;
}

/**
 * Appuntamenti passati (uno al giorno) di un cliente, da prenotati. Con un barbiere tutto loro: le
 * altre prove riempiono lo storico dei barbieri comuni a partire dall'ora in cui girano, e verso le
 * tre di notte UTC si scontravano con questi.
 */
function passati(query, q, dati, cliente, quanti, giorni = 800) {
  const [barbiere] = query(
    `insert into public.barbieri (nome, attivo) values ('Stress Fedeltà', true) returning id;`,
  );
  return query(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select ${q(cliente)}, ${q(barbiere)}, ${q(dati.servizi[0])},
  tstzrange(t, t + interval '15 minutes', '[)')
from (select date_trunc('day', now()) - make_interval(days => ${giorni} + g) + interval '3 hours' as t
      from generate_series(1, ${quanti}) g) x returning id;`);
}

const carta = (q, cliente) => `(select id from public.carte where cliente_id = ${q(cliente)})`;

/** Le regole della carta che devono valere sempre, qualunque cosa sia successa prima. */
function invariantiFedelta({ query, verifica }, quando) {
  const controlli = {
    'il totale è la somma dei movimenti': `
select count(*) from public.carte c
left join (select carta_id, sum(quantita) as somma from private.movimenti_carta group by carta_id) m on m.carta_id = c.id
where c.timbri <> coalesce(m.somma, 0)`,
    'mai sotto zero né una carta piena senza premio': `
select count(*) from public.carte c, public.impostazioni_salone i where c.timbri < 0 or c.timbri >= i.carta_timbri`,
    'con un premio pronto la carta è a zero': `
select count(*) from public.carte c
where c.timbri > 0 and exists (select 1 from public.premi r where r.carta_id = c.id and r.stato = 'pronto')`,
    'di timbri persi non se ne riprendono più di quanti erano': `
select count(*) from (select premio_id from private.movimenti_carta where tipo = 'persi'
                      group by premio_id having sum(quantita) > 0) x`,
    'timbri più quelli spesi nei premi pronti e usati = timbri ricevuti meno i persi': `
select count(*) from public.carte c
left join (select carta_id, sum(timbri_spesi) as spesi from public.premi where stato <> 'tolto' group by carta_id) p on p.carta_id = c.id
left join (select carta_id, sum(quantita) as ricevuti from private.movimenti_carta
           where tipo in ('taglio', 'taglio_tolto', 'a_mano', 'persi') group by carta_id) m on m.carta_id = c.id
where c.timbri + coalesce(p.spesi, 0) <> coalesce(m.ricevuti, 0)`,
    'ogni premio rimesso lascia un uso e una rimessa': `
select count(*) from (select premio_id from private.movimenti_carta where tipo in ('premio_usato', 'premio_rimesso')
                      group by premio_id having count(*) filter (where tipo = 'premio_usato')
                                            <> count(*) filter (where tipo = 'premio_rimesso')) x`,
    'uno svolto con un cliente ha sempre il suo movimento, uno solo': `
select count(*) from public.appuntamenti a
where a.stato = 'svolto' and num_nonnulls(a.cliente_id, a.cliente_senza_app_id) = 1
  and (select count(*) from private.movimenti_carta m
       where m.appuntamento_id = a.id and m.tipo = 'taglio' and m.annullato_il is null) <> 1`,
    'ogni persona ha la sua carta': `
select (select count(*) from public.profili p where not exists (select 1 from public.carte c where c.cliente_id = p.id))
     + (select count(*) from public.clienti_senza_app k where not exists (select 1 from public.carte c where c.cliente_senza_app_id = k.id))`,
  };
  const violate = Object.entries(controlli)
    .map(([nome, sql]) => [nome, Number(query(sql)[0])])
    .filter(([, n]) => n > 0);
  verifica(
    violate.length === 0,
    `carta fedeltà, invarianti ${quando}`,
    violate.map(([nome, n]) => `${nome}: ${n}`).join('; '),
  );
}

async function unaCartaDaVentiSessioni(aiuti) {
  const { dati, psql, query, q, verifica } = aiuti;
  const cliente = nuovoAccount(query, q, 'fedelta-gara');
  const app = passati(query, q, dati, cliente, 20);
  const via = tra(1500);
  const esiti = await Promise.all(
    Array.from({ length: 20 }, (_, i) => {
      const passi = Array.from({ length: 12 }, (__, giro) =>
        i % 2 === 0
          ? `select private.muovi_carta(${carta(q, cliente)}, 'a_mano', ${[5, -3, 12, -12, 1, -7][(i / 2 + giro) % 6]}) \\g /dev/null`
          : `update public.appuntamenti set stato = '${giro % 3 === 1 ? 'mancato' : 'svolto'}' where id = ${q(app[i])};`,
      );
      return psql(alVia(q, via) + passi.join('\n'));
    }),
  );
  // "La carta è già piena": a mano non si aggiunge finché c'è un premio pronto. Risposta giusta.
  const errori = righeErrore(esiti).filter((e) => !/già piena/.test(e));
  verifica(
    errori.length === 0,
    '20 sessioni sulla stessa carta (timbri a mano, svolti e corretti): nessun errore né stallo',
    errori.slice(0, 3).join(' | '),
  );
  invariantiFedelta(aiuti, 'dopo 20 sessioni sulla stessa carta');
}

async function numeroCheCambia(aiuti) {
  const { dati, psql, query, q, verifica } = aiuti;
  const clienti = Array.from({ length: 6 }, (_, i) =>
    nuovoAccount(query, q, `fedelta-numero-${i}`),
  );
  const via = tra(1500);
  const timbra = clienti.map((cliente, i) => {
    const app = passati(query, q, dati, cliente, 25, 830 + 30 * i);
    return psql(
      alVia(q, via) +
        app
          .map((id) => `update public.appuntamenti set stato = 'svolto' where id = ${q(id)};`)
          .join('\n'),
    );
  });
  // Come farà salva_carta_fedelta: serratura esclusiva, numero nuovo, premi di chi ci arriva.
  const cambia = psql(
    alVia(q, via) +
      Array.from(
        { length: 12 },
        (_, i) => `begin;
select private.blocca_numero_timbri(true) \\g /dev/null
update public.impostazioni_salone set carta_timbri = ${[4, 12, 5, 10][i % 4]};
select private.regola_premi(id) from public.carte order by id \\g /dev/null
commit;`,
      ).join('\n'),
  );
  const errori = righeErrore(await Promise.all([...timbra, cambia]));
  verifica(
    errori.length === 0,
    'il numero di timbri cambia 12 volte mentre sei clienti ne ricevono 25: nessun errore né stallo',
    errori.slice(0, 3).join(' | '),
  );
  invariantiFedelta(aiuti, 'dopo i cambi del numero di timbri');
}

async function accountEliminati(aiuti) {
  const { dati, psql, query, come, q, verifica } = aiuti;
  const giri = [];
  for (let giro = 0; giro < 3; giro += 1) {
    // Chi è dello staff ha una carta sua e ha toccato quelle di due clienti: movimenti e un premio.
    const staff = nuovoAccount(query, q, 'fedelta-staff', 'proprietario');
    const clienti = [0, 1].map((i) => nuovoAccount(query, q, `fedelta-incrocio-${i}`));
    query(
      come(
        staff,
        clienti
          .map(
            (c, i) => `set local role postgres;
select private.muovi_carta(${carta(q, c)}, 'a_mano', 12) \\g /dev/null
${i === 0 ? `update public.premi set stato = 'usato', usato_il = now(), modo = 'a_mano', usato_da = ${q(staff)} where carta_id = ${carta(q, c)} and stato = 'pronto';` : ''}`,
          )
          .join('\n'),
      ),
    );
    const via = tra(700);
    // L'altra sessione tiene la prima carta e i suoi movimenti, poi vuole quelli della seconda e la
    // carta di chi si elimina; l'eliminazione parte nel mezzo.
    const esiti = await Promise.all([
      psql(
        alVia(q, via) +
          `begin;
select private.muovi_carta(${carta(q, clienti[1])}, 'a_mano', -1) \\g /dev/null
select id from private.movimenti_carta where fatto_da = ${q(staff)} order by id desc limit 1 for update \\g /dev/null
select pg_sleep(0.5) \\g /dev/null
select id from private.movimenti_carta where fatto_da = ${q(staff)} order by id limit 1 for update \\g /dev/null
update public.carte set aggiornata_il = now() where cliente_id = ${q(staff)};
commit;`,
      ),
      psql(
        alVia(q, via) +
          come(
            staff,
            'select pg_sleep(0.2) \\g /dev/null\nselect public.elimina_account() \\g /dev/null',
          ),
      ),
    ]);
    // Un cliente si elimina mentre i suoi appuntamenti diventano svolti.
    const app = passati(query, q, dati, clienti[0], 15, 1100 + 20 * giro);
    const via2 = tra(500);
    const altri = await Promise.all([
      ...app.map((id) =>
        psql(
          alVia(q, via2) +
            `update public.appuntamenti set stato = 'svolto' where id = ${q(id)};
select private.muovi_carta(c.id, 'a_mano', 1) from public.carte c where c.cliente_id = ${q(clienti[0])} \\g /dev/null`,
        ),
      ),
      psql(alVia(q, via2) + come(clienti[0], 'select public.elimina_account() \\g /dev/null')),
    ]);
    // "Carta non trovata": la carta è sparita tra la lettura e il lock. "Già piena": un premio
    // pronto. Sono le risposte giuste.
    const errori = righeErrore([...esiti, ...altri]).filter(
      (e) => !/Carta non trovata|già piena/.test(e),
    );
    const [rimasti] = query(
      `select count(*) from auth.users where id in (${q(staff)}, ${q(clienti[0])})`,
    );
    giri.push({ errori, rimasti: Number(rimasti) });
    query(
      `delete from private.account_eliminati where id in (${q(staff)}, ${clienti.map(q).join(',')});`,
    );
  }
  const errori = giri.flatMap((g) => g.errori);
  verifica(
    errori.length === 0 && giri.every((g) => g.rimasti === 0),
    'account dello staff e del cliente eliminati mentre le loro carte si muovono: nessuno stallo',
    errori.slice(0, 3).join(' | ') || `account rimasti ${giri.map((g) => g.rimasti).join(', ')}`,
  );
  invariantiFedelta(aiuti, 'dopo le eliminazioni');
}

async function fedeltaSottoCarico(aiuti) {
  const { query } = aiuti;
  const [numero] = query('select carta_timbri from public.impostazioni_salone');
  try {
    await unaCartaDaVentiSessioni(aiuti);
    await numeroCheCambia(aiuti);
    await accountEliminati(aiuti);
  } finally {
    // Il numero torna quello di prima, con i premi di chi intanto ci arriva.
    query(`update public.impostazioni_salone set carta_timbri = ${Number(numero)};
select private.regola_premi(id) from public.carte where timbri >= ${Number(numero)} order by id;`);
  }
}

/** I tempi della specifica, con lo storico che le altre prove hanno già riempito. */
function prestazioniFedelta(aiuti) {
  const { dati, query, come, verifica, q } = aiuti;
  invariantiFedelta(aiuti, 'alla fine di tutte le prove');
  const cliente = dati.clienti[1];
  const [movimenti] = query(
    `select count(*) from private.movimenti_carta where carta_id = ${carta(q, cliente)}`,
  );
  const ms = mediana(
    tempiDa(query(come(cliente, copioneTempi('select public.mia_carta() as carta')))),
  );
  verifica(
    ms < soglia(10),
    `mia_carta sotto i ${soglia(10)} ms`,
    `${ms} ms, ${movimenti} movimenti`,
  );
}

module.exports = {
  alVia,
  tra,
  righeErrore,
  fedeltaSottoCarico,
  prestazioniFedelta,
  invariantiFedelta,
  nuovoAccount,
  passati,
};
