// Prova di robustezza della carta fedeltà (tappa 4), chiamata da scripts/stress-db.js.
//
// - 20 sessioni sulla stessa carta: timbri a mano in più e in meno mentre altri appuntamenti
//   diventano svolti e tornano indietro.
// - Il numero di timbri cambia (serratura esclusiva, come farà il gestionale) mentre si timbra.
// - Pulizia notturna delle schede vecchie durante un cambio del numero di timbri.
// - Account dello staff eliminato mentre un altro muove le carte che aveva toccato, con l'incrocio
//   forzato a ogni giro; cliente che elimina l'account mentre riceve timbri.
// - Carta tolta e ridata a chi non ha l'app mentre si timbra o la scheda si collega (0106).
// Le invarianti (invariantiFedelta) valgono dopo ogni scenario, anche per le PR successive.
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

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
    'uno svolto con un cliente che ha la carta ha sempre il suo movimento, uno solo': `
select count(*) from public.appuntamenti a
where a.stato = 'svolto' and num_nonnulls(a.cliente_id, a.cliente_senza_app_id) = 1
  and not exists (select 1 from public.clienti_senza_app k
                  where k.id = a.cliente_senza_app_id and k.senza_carta_dal is not null)
  and (select count(*) from private.movimenti_carta m
       where m.appuntamento_id = a.id and m.tipo = 'taglio' and m.annullato_il is null) <> 1`,
    'ogni persona ha la sua carta, tranne chi non la vuole': `
select (select count(*) from public.profili p where not exists (select 1 from public.carte c where c.cliente_id = p.id))
     + (select count(*) from public.clienti_senza_app k where (k.senza_carta_dal is null) <> exists (select 1 from public.carte c where c.cliente_senza_app_id = k.id))`,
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
  const { dati, psql, query, come, q, verifica } = aiuti;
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
  // Due proprietari (0066) che salvano insieme: chi arriva con la versione vecchia è rifiutato.
  const cambia = [0, 1].map((chi) =>
    psql(
      alVia(q, via) +
        Array.from({ length: 12 }, (_, i) =>
          come(
            dati.proprietario,
            `select aggiornato_il as versione from public.impostazioni_salone \\gset
select public.salva_carta_fedelta(${[4, 12, 5, 10][(i + chi) % 4]}, 20, 'prova', 7, '19:30', :'versione') \\g /dev/null`,
          ),
        ).join('\n'),
    ),
  );
  const errori = righeErrore(await Promise.all([...timbra, ...cambia])).filter(
    (e) => !/cambiate nel frattempo/.test(e),
  );
  verifica(
    errori.length === 0,
    'due proprietari cambiano il numero di timbri 24 volte mentre sei clienti ne ricevono 25: nessun errore né stallo',
    errori.slice(0, 3).join(' | '),
  );
  invariantiFedelta(aiuti, 'dopo i cambi del numero di timbri');
}

/** Il caso peggiore: 8.000 carte che si riempiono tutte insieme, mentre un cliente prende timbri. */
async function ottomilaCarte(aiuti) {
  const { dati, psql, query, come, q, verifica } = aiuti;
  const cliente = nuovoAccount(query, q, 'fedelta-ottomila');
  const app = passati(query, q, dati, cliente, 10, 1020);
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fedelta-mille-' || g || '@stress.test', '{"nome":"Stress"}', '{}', now(), now()
from generate_series(1, 8000) g;
update public.impostazioni_salone set carta_timbri = 10;
update public.carte set timbri = 9 where cliente_id in (select id from auth.users where email like 'fedelta-mille-%@stress.test');
insert into private.movimenti_carta (carta_id, tipo, quantita)
select id, 'a_mano', 9 from public.carte where cliente_id in (select id from auth.users where email like 'fedelta-mille-%@stress.test');`);
  const suoi = `(select id from auth.users where email like 'fedelta-mille-%@stress.test')`;
  try {
    const [email] = query(
      'select count(*) from private.coda_notifiche where email_inviata_il is not null',
    );
    const via = tra(1000);
    const [cambio, timbri] = await Promise.all([
      psql(
        alVia(q, via) +
          come(
            dati.proprietario,
            `select aggiornato_il as versione from public.impostazioni_salone \\gset
select clock_timestamp() as t0 \\gset
select public.salva_carta_fedelta(4, 20, 'prova', 7, '19:30', :'versione') \\g /dev/null
select 'ms ' || round(extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000);`,
          ),
        ['-tA'],
      ),
      psql(
        alVia(q, via) +
          app
            .map(
              (id) =>
                `update public.appuntamenti set stato = 'svolto' where id = ${q(id)};\nselect pg_sleep(0.05) \\g /dev/null`,
            )
            .join('\n'),
      ),
    ]);
    const ms = Number(/ms (\d+)/.exec(cambio.out)?.[1] ?? Infinity);
    const errori = righeErrore([cambio, timbri]);
    const [premi, messaggi, contate] = query(`select concat_ws('|',
  (select count(*) from public.premi p join public.carte c on c.id = p.carta_id where c.cliente_id in ${suoi} and p.stato = 'pronto'),
  (select count(*) from private.coda_notifiche where destinatario_id in ${suoi} and tipo::text = 'premio_pronto' and canale = 'push'),
  (select count(*) from private.coda_notifiche where email_inviata_il is not null))`)[0].split('|');
    verifica(
      errori.length === 0 && ms < soglia(2000),
      `8.000 carte che si riempiono insieme, mentre si danno timbri: sotto ${soglia(2000)} ms`,
      `${ms} ms ${errori.slice(0, 3).join(' | ')}`,
    );
    verifica(
      premi === '8000' && messaggi === '8000' && contate === email,
      'un premio e un annuncio per ciascuno, senza toccare il tetto delle email',
      `premi ${premi}, annunci ${messaggi}, email contate ${contate} (prima ${email})`,
    );
    invariantiFedelta(aiuti, 'dopo le 8.000 carte');
  } finally {
    // La coda per prima: la pulizia per profilo, riga per riga, la rileggerebbe ogni volta.
    query(`delete from private.coda_notifiche where destinatario_id in ${suoi};
delete from auth.users where id in ${suoi};`);
  }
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

/**
 * La pulizia notturna toglie due schede mentre un cambio del numero di timbri ha già in mano la carta
 * di una e poi vuole l'altra. Nei due ordini, perché quello della pulizia non è garantito: senza la
 * serratura presa dalla 0068 uno dei due è sempre uno stallo.
 */
async function puliziaDuranteIlCambio(aiuti) {
  const { psql, query, q, verifica } = aiuti;
  const giri = [];
  for (const verso of ['asc', 'desc']) {
    const schede = query(`insert into public.clienti_senza_app (nome, creato_il)
select 'Stress vecchia ' || g, now() - interval '30 months' from generate_series(1, 2) g returning id;`);
    const suaCarta = `cliente_senza_app_id in (${schede.map(q).join(',')})`;
    query(`update public.carte set creata_il = now() - interval '30 months' where ${suaCarta};`);
    const [prima, dopo] = query(
      `select id from public.carte where ${suaCarta} order by cliente_senza_app_id ${verso};`,
    );
    const via = tra(700);
    const errori = righeErrore(
      await Promise.all([
        psql(
          alVia(q, via) +
            `begin;
select private.blocca_numero_timbri(true) \\g /dev/null
select id from public.carte where id = ${q(prima)} for update \\g /dev/null
select pg_sleep(0.6) \\g /dev/null
select id from public.carte where id = ${q(dopo)} for update \\g /dev/null
commit;`,
        ),
        psql(
          alVia(q, via) +
            'select pg_sleep(0.2) \\g /dev/null\nselect private.pulisci_clienti_senza_app() \\g /dev/null',
        ),
      ]),
    );
    const [rimaste] = query(
      `select count(*) from public.clienti_senza_app where id in (${schede.map(q).join(',')})`,
    );
    giri.push({ errori, rimaste: Number(rimaste) });
  }
  const errori = giri.flatMap((g) => g.errori);
  verifica(
    errori.length === 0 && giri.every((g) => g.rimaste === 0),
    'pulizia delle schede vecchie durante un cambio del numero di timbri: nessuno stallo',
    errori.join(' | ') || `schede rimaste ${giri.map((g) => g.rimaste).join(', ')}`,
  );
}

/**
 * "Non vuole la carta" (0106) mentre altri timbrano la stessa carta: dodici sessioni la tolgono e la
 * ridanno, danno timbri a mano e segnano i tagli. Poi il collegamento a un account contro chi la
 * toglie: uno dei due arriva secondo e lo sa, mai uno stallo né una carta di troppo.
 */
async function senzaCartaInCorsa(aiuti) {
  const { dati, psql, query, come, q, verifica } = aiuti;
  const previsti =
    /già piena|abbastanza timbri|non vuole la carta|Carta non trovata|Cliente non trovato/;
  const nuovaScheda = (giorni) => {
    const [scheda] = query(
      `insert into public.clienti_senza_app (nome) values ('Stress senza carta') returning id;`,
    );
    const [barbiere] = query(
      `insert into public.barbieri (nome, attivo) values ('Stress Fedeltà', true) returning id;`,
    );
    const app =
      query(`insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select ${q(scheda)}, ${q(barbiere)}, ${q(dati.servizi[0])}, tstzrange(t, t + interval '15 minutes', '[)')
from (select date_trunc('day', now()) - make_interval(days => ${giorni} + g) + interval '3 hours' as t
      from generate_series(1, 4) g) x returning id;`);
    return { scheda, app };
  };
  const cambia = (scheda, conCarta) =>
    come(
      dati.proprietario,
      `select public.salone_carta_senza_app(${q(scheda)}, ${conCarta}) \\g /dev/null`,
    );

  const { scheda, app } = nuovaScheda(1300);
  const via = tra(1500);
  const esiti = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      psql(
        alVia(q, via) +
          Array.from({ length: 15 }, (__, giro) => {
            if (i % 3 === 0) return cambia(scheda, (giro + i) % 2 === 1);
            if (i % 3 === 1) {
              return come(
                dati.proprietario,
                `select public.salone_muovi_timbri(${q(scheda)}, ${giro % 3 === 2 ? -2 : 3}, gen_random_uuid()) \\g /dev/null`,
              );
            }
            return `update public.appuntamenti set stato = '${giro % 2 ? 'mancato' : 'svolto'}' where id = ${q(app[(i - 2) / 3])};`;
          }).join('\n'),
      ),
    ),
  );
  const errori = righeErrore(esiti).filter((e) => !previsti.test(e));
  query(cambia(scheda, false));
  const [resti] =
    query(`select (select count(*) from public.carte where cliente_senza_app_id = ${q(scheda)})
  + (select count(*) from private.movimenti_carta where appuntamento_id in (${app.map(q).join(',')}));`);
  verifica(
    errori.length === 0 && Number(resti) === 0,
    'carta tolta e ridata mentre si timbra (12 sessioni): solo rifiuti previsti, e alla fine non resta niente',
    errori.slice(0, 3).join(' | ') || `resti ${resti}`,
  );
  invariantiFedelta(aiuti, 'dopo la carta tolta e ridata');

  // Gli scenari prima lasciano 4 timbri per premio: quattro tagli darebbero un premio e zero timbri,
  // e i due ordini sembrerebbero uguali.
  query('update public.impostazioni_salone set carta_timbri = 10;');
  const attesa = (dopo) => (dopo ? 0.3 : 0);
  const giri = [];
  for (let giro = 0; giro < 6; giro += 1) {
    const altra = nuovaScheda(1310 + 10 * giro);
    const account = nuovoAccount(query, q, `senza-carta-${giro}`);
    query(
      `update public.appuntamenti set stato = 'svolto' where cliente_senza_app_id = ${q(altra.scheda)};`,
    );
    const via2 = tra(500);
    const corsa = await Promise.all([
      psql(
        alVia(q, via2) +
          `select pg_sleep(${attesa(giro % 3 === 1)}) \\g /dev/null\n` +
          come(
            dati.proprietario,
            `select public.salone_collega_cliente(${q(altra.scheda)}, ${q(account)}) \\g /dev/null`,
          ),
      ),
      // Un giro insieme, uno con la carta tolta per prima, uno con il collegamento per primo.
      psql(
        alVia(q, via2) +
          `select pg_sleep(${attesa(giro % 3 === 2)}) \\g /dev/null\n` +
          cambia(altra.scheda, false),
      ),
    ]);
    const [timbri] = query(
      `select timbri from public.carte where cliente_id = ${q(account)} and not exists (select 1 from public.clienti_senza_app where id = ${q(altra.scheda)});`,
    );
    giri.push({ errori: righeErrore(corsa).filter((e) => !previsti.test(e)), timbri });
    // I tagli di chi non voleva la carta restano senza movimento anche sull'account: giusto così, ma
    // l'invariante non può distinguerli.
    query(`delete from public.appuntamenti where cliente_id = ${q(account)};`);
  }
  const storti = giri.flatMap((g) => g.errori);
  verifica(
    // I quattro timbri passano se il collegamento arriva prima, si perdono se la carta era già tolta.
    storti.length === 0 &&
      giri.every((g) => ['0', '4'].includes(g.timbri)) &&
      ['0', '4'].every((t) => giri.some((g) => g.timbri === t)),
    'carta tolta mentre la scheda si collega a un account: nessuno stallo, visti i due ordini, i timbri passano tutti o nessuno',
    storti.slice(0, 3).join(' | ') || giri.map((g) => g.timbri).join(', '),
  );
  query(`delete from public.clienti_senza_app where id = ${q(scheda)};`);
  invariantiFedelta(aiuti, 'dopo i collegamenti senza carta');
}

async function fedeltaSottoCarico(aiuti) {
  const { query, q } = aiuti;
  const [numero] = query('select carta_timbri from public.impostazioni_salone');
  const [testo] = query('select carta_premio_testo from public.impostazioni_salone');
  try {
    await unaCartaDaVentiSessioni(aiuti);
    await numeroCheCambia(aiuti);
    await puliziaDuranteIlCambio(aiuti);
    await ottomilaCarte(aiuti);
    await accountEliminati(aiuti);
    await senzaCartaInCorsa(aiuti);
  } finally {
    // Il numero torna quello di prima, con i premi di chi intanto ci arriva.
    query(`update public.impostazioni_salone set carta_timbri = ${Number(numero)}, carta_premio_testo = ${q(testo)};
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
  const tempo = misuraEntro(soglia(10), () =>
    mediana(tempiDa(query(come(cliente, copioneTempi('select public.mia_carta() as carta'))))),
  );
  verifica(
    tempo.ok,
    `mia_carta sotto i ${soglia(10)} ms`,
    `${tempo.dettaglio}, ${movimenti} movimenti`,
  );
}

module.exports = {
  alVia,
  tra,
  righeErrore,
  fedeltaSottoCarico,
  senzaCartaInCorsa,
  prestazioniFedelta,
  invariantiFedelta,
  nuovoAccount,
  passati,
};
