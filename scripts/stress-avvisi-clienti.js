// Prova di robustezza degli avvisi ai clienti (migrazioni 0083 e 0084, T5-03): due motori insieme, il
// motore contro account che si eliminano, consensi che cambiano e un proprietario che ferma l'avviso,
// salvataggi ripetuti; poi i tempi con 8.000 clienti, 30.000 appuntamenti e 50.000 avvisi ricevuti. Il
// motore gira a un'ora scelta (accoda_avvisi_alle), così la prova vale a qualunque ora. La lancia
// scripts/stress-db.js.
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const NOSTRI = `(select id from auth.users where email like '%@avvisi.stress.test')`;

/** Toglie tutto ciò che è di questa prova, anche dall'elenco degli account eliminati. */
function pulisci(query, q, eliminati = []) {
  const ids = [
    ...eliminati,
    ...query("select id from auth.users where email like '%@avvisi.stress.test'"),
  ];
  query(`
delete from public.avvisi where titolo like 'Stress %';
delete from public.appuntamenti where cliente_id in ${NOSTRI};
delete from auth.users where email like '%@avvisi.stress.test';
delete from public.barbieri where nome = 'Stress avvisi';
update public.avvisi_automatici set attivo = false, attivo_da = null;
delete from private.onomastici where nome = 'stressfesta';
${ids.length ? `delete from private.account_eliminati where id in (${ids.map(q).join(',')});` : ''}`);
}

// I clienti di questa prova: consenso acceso (dalla registrazione) e indirizzo confermato.
const crea = (quanti) => `
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', i || '@avvisi.stress.test', now(),
       '{"nome": "Stress", "consenso_promozioni": true}', '{}', now(), now()
from generate_series(1, ${quanti}) i;`;

// Mezzogiorno di oggi, ora del salone: dentro gli orari di partenza a qualunque ora giri la prova.
const MEZZOGIORNO = `((current_date + time '12:00') at time zone 'Europe/Rome')`;
const motore = (quanti = 50) =>
  `select private.accoda_avvisi_alle(${quanti}, ${MEZZOGIORNO}) \\g /dev/null\n`;
const scritto = (titolo) =>
  `insert into public.avvisi (titolo, testo, a_chi, invia_il, richiesta) values ('Stress ${titolo}', 'Ciao [nome], ti aspettiamo.', 'tutti', ${MEZZOGIORNO}, gen_random_uuid()) returning id;`;

async function avvisiClientiSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const via = () => {
    const istante = new Date(Date.now() + 1500).toISOString();
    return `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  };
  const insieme = async (copioni) => {
    const alVia = via();
    const esiti = await Promise.all(copioni.map((c) => psql(alVia + c, ['-tA'])));
    return {
      righe: esiti.flatMap((e) => e.out.split('\n').filter(Boolean)),
      errori: conta(esiti.map((e) => e.err).join('\n')),
    };
  };
  const soli = (errori, previsti) => Object.keys(errori).every((m) => previsti.includes(m));
  // Mai più di due avvisi in 30 giorni, e i totali dell'avviso uguali alle righe scritte.
  const invarianti = () =>
    query(`select
      (select count(*) from (select 1 from public.avvisi_ricevuti where cliente_id in ${NOSTRI} group by cliente_id having count(*) > 2) x)
      || ' ' || (select count(*) from public.avvisi a where a.titolo like 'Stress %' and a.stato <> 'annullato'
                 and a.inviati <> (select count(*) from public.avvisi_ricevuti r where r.avviso_id = a.id))`)[0];

  pulisci(query, q);
  let clienti = [];
  try {
    query(crea(400));
    clienti = query(`select id from ${NOSTRI} x order by id`);

    // 1. Tre avvisi, otto motori insieme a lotti piccoli: due a testa, il terzo salta tutti.
    for (const n of ['uno', 'due', 'tre']) query(scritto(n));
    const motori = await insieme(Array.from({ length: 8 }, () => motore(37).repeat(60)));
    // Chi non prende la serratura risponde zero: finisce uno solo, che trova il lavoro a metà.
    query(motore(37).repeat(40));
    const [completi] = query(
      `select count(*) from (select 1 from public.avvisi_ricevuti where cliente_id in ${NOSTRI} group by cliente_id having count(*) = 2) x`,
    );
    verifica(
      soli(motori.errori, []) && completi === '400' && invarianti() === '0 0',
      'avvisi: otto motori insieme, ognuno riceve due avvisi e il terzo salta tutti',
      `con due avvisi ${completi}/400; ${JSON.stringify(motori.errori)}`,
    );
    const [contati] = query(
      `select string_agg(concat_ws('+', inviati >= 400, saltati >= 400, stato), ' ' order by invia_il, id) from public.avvisi where titolo like 'Stress %'`,
    );
    verifica(
      (contati.match(/t\+f\+inviato/g) ?? []).length === 2 && contati.includes('f+t+inviato'),
      'avvisi: ogni cliente è contato una volta sola, tra gli inviati o tra i saltati',
      contati,
    );

    // 2. Il motore mentre metà dei clienti elimina l'account e l'altra cambia idea.
    query(`delete from public.avvisi where titolo like 'Stress %'`);
    query(scritto('quattro'));
    const gruppi = Array.from({ length: 4 }, (_, i) => clienti.filter((_c, j) => j % 8 === i));
    const cambiano = clienti.filter((_c, j) => j % 8 === 7);
    const corsa = await insieme([
      ...Array.from({ length: 3 }, () => motore(20).repeat(80)),
      ...gruppi.map((g) =>
        g.map((c) => come(c, 'select public.elimina_account() \\g /dev/null')).join(''),
      ),
      cambiano
        .map((c) =>
          come(c, "select public.cambia_consenso('promozioni', false, 1::smallint) \\g /dev/null"),
        )
        .join(''),
    ]);
    query(motore(1000).repeat(3));
    const [orfani] = query(
      `select count(*) from public.avvisi_ricevuti r where not exists (select 1 from public.profili p where p.id = r.cliente_id)`,
    );
    verifica(
      soli(corsa.errori, []) &&
        orfani === '0' &&
        query(`select stato from public.avvisi where titolo = 'Stress quattro'`)[0] === 'inviato',
      'avvisi: il motore mentre 200 account si eliminano e altri spengono il consenso: nessuno stallo, l’invio finisce',
      JSON.stringify(corsa.errori),
    );
    // Il quattro ha contato anche chi poi ha eliminato l'account: i suoi totali non tornano per forza.
    query(`delete from public.avvisi where titolo = 'Stress quattro'`);
    query(scritto('quinto') + motore(1000).repeat(3));
    const [senza, con] =
      query(`select count(*) filter (where not p.consenso_promozioni) || ' ' || count(*) filter (where p.consenso_promozioni)
      from public.avvisi_ricevuti r join public.avvisi a on a.id = r.avviso_id join public.profili p on p.id = r.cliente_id where a.titolo = 'Stress quinto'`)[0].split(
        ' ',
      );
    verifica(
      senza === '0' && Number(con) > 0 && invarianti() === '0 0',
      'avvisi: chi ha spento il consenso durante un invio non riceve più niente, gli altri sì',
      `senza consenso ${senza}, con ${con}`,
    );

    // 3. Il proprietario ferma l'avviso mentre il motore spedisce e i clienti leggono.
    query(`delete from public.avvisi where titolo like 'Stress %'`);
    let storti = 0;
    let fermati = 0;
    const visti = {};
    const restano = query(
      `select id from public.profili where id in ${NOSTRI} and consenso_promozioni order by id limit 40`,
    );
    for (let giro = 0; giro < 4; giro += 1) {
      const [avviso] = query(scritto(`giro ${giro}`));
      const [versione] = query(`select aggiornato_il from public.avvisi where id = ${q(avviso)}`);
      const ferma = await insieme([
        motore(15).repeat(40),
        motore(15).repeat(40),
        `select pg_sleep(0.0${giro + 1}) \\g /dev/null\n${come(dati.proprietario, `select public.annulla_avviso(${q(avviso)}, ${q(versione)}) \\g /dev/null`)}`,
        restano
          .map((c) =>
            come(
              c,
              "select public.segna_avvisi_letti(array(select (a ->> 'id')::uuid from jsonb_array_elements(public.miei_avvisi() -> 'avvisi') a)) \\g /dev/null",
            ),
          )
          .join(''),
      ]);
      for (const [m, n] of Object.entries(ferma.errori)) visti[m] = (visti[m] ?? 0) + n;
      // Il motore ripassa: un avviso fermato non deve aggiungere nessuno.
      query(motore(1000).repeat(2));
      const [stato, torna] =
        query(`select a.stato || ' ' || (a.inviati = (select count(*) from public.avvisi_ricevuti r where r.avviso_id = a.id))
        from public.avvisi a where a.id = ${q(avviso)}`)[0].split(' ');
      if (stato === 'annullato') fermati += 1;
      if (torna !== 'true' || !soli(ferma.errori, ["L'avviso è già concluso"])) storti += 1;
      query(`delete from public.avvisi where id = ${q(avviso)}`);
    }
    verifica(
      storti === 0 && fermati > 0,
      'avvisi: fermato mentre parte e mentre i clienti leggono: nessuno stallo, dopo non parte più, il conto torna',
      `fermati ${fermati} su 4; ${JSON.stringify(visti)}`,
    );

    // 4. Lo stesso avviso salvato dieci volte insieme, e venti nuovi con 15 posti liberi su 20.
    const richiesta = randomUUID();
    const salva = (r) =>
      come(
        dati.proprietario,
        `select public.salva_avviso(null, 'Stress salvato', 'Un testo qualunque.', null, false, 'tutti', null, null, ((current_date + 5) + time '12:00') at time zone 'Europe/Rome', ${q(r)}) ->> 'id';`,
      );
    const doppi = await insieme(Array.from({ length: 10 }, () => salva(richiesta)));
    const molti = await insieme(Array.from({ length: 25 }, () => salva(randomUUID())));
    const [inAttesa] = query(`select count(*) from public.avvisi where stato = 'programmato'`);
    verifica(
      new Set(doppi.righe).size === 1 &&
        soli(doppi.errori, []) &&
        soli(molti.errori, ['Al massimo 20 avvisi in attesa']) &&
        inAttesa === '20',
      'avvisi: lo stesso salvataggio 10 volte dà un avviso solo; insieme non si supera mai 20 in attesa',
      `in attesa ${inAttesa}; ${JSON.stringify(molti.errori)}`,
    );
  } finally {
    pulisci(query, q, clienti);
  }
}

/** Le soglie della specifica, con i numeri della specifica. */
async function prestazioniAvvisiClienti({ dati, query, come, q, verifica }) {
  pulisci(query, q);
  try {
    query(`begin;
${crea(8000)}
-- Il secondo consenso lo dà solo il cliente: qui si scrive senza trigger, sono dati di prova.
set local session_replication_role = replica;
update public.profili set consenso_abitudini = true, data_nascita = date '1990-01-01' + (random() * 5000)::int where id in ${NOSTRI};
-- Un barbiere solo per questi dati, uno ogni quarto d'ora all'indietro: niente sovrapposizioni.
insert into public.barbieri (nome, attivo) values ('Stress avvisi', false);
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
select c.id, (select id from public.barbieri where nome = 'Stress avvisi'), ${q(dati.servizi[1])}, tstzrange(t, t + interval '15 minutes'), 1800, 'svolto'
from (select id, row_number() over () as n from public.profili where id in ${NOSTRI}) c, generate_series(0, 3) g,
     lateral (select now() - interval '20 days' - (g * 8000 + c.n) * interval '15 minutes') x (t)
where g * 8000 + c.n <= 30000;
insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il, creato_il)
select c.id, 'pasqua', date '2020-01-01' + g, 'Stress', 'Un testo qualunque.', now(), now() - (g * 14 + 1) * interval '1 day'
from public.profili c, generate_series(0, 7) g where c.id in ${NOSTRI} and (g > 1 or c.id::text < '4');
commit;
analyze public.profili; analyze public.appuntamenti; analyze auth.users;`);
    // Mesi di storia, come in produzione: autovacuum li ha già visti. Gli avvisi di oggi invece no.
    query('vacuum (analyze) public.avvisi_ricevuti');
    const [quanti] = query(
      `select (select count(*) from public.profili) || ' clienti, ' || (select count(*) from public.appuntamenti) || ' appuntamenti, ' || (select count(*) from public.avvisi_ricevuti) || ' avvisi ricevuti'`,
    );
    console.log(`     avvisi: ${quanti}`);
    const prova = (nome, limite, sql, chi, opzioni) => {
      const esito = misuraEntro(soglia(limite), () =>
        mediana(
          tempiDa(
            query(chi ? come(chi, copioneTempi(sql, opzioni)) : copioneTempi(sql, opzioni), [
              '-tA',
            ]),
          ),
        ),
      );
      verifica(esito.ok, `avvisi: ${nome} sotto ${soglia(limite)} ms`, esito.dettaglio);
    };
    const natale = `timestamptz '2027-12-25 12:00 Europe/Rome'`;
    const [barbiere] = query(`select id from public.barbieri where nome = 'Stress avvisi'`);
    const [cliente] = query(
      `select cliente_id from public.avvisi_ricevuti where titolo = 'Stress' group by 1 order by count(*) desc limit 1`,
    );
    prova('miei_avvisi', 10, 'select public.miei_avvisi()', cliente);
    for (const [nome, sql] of [
      ['tutti', `select public.anteprima_avviso('tutti', null, null, true)`],
      ['chi manca', `select public.anteprima_avviso('assenti', 5, null, true)`],
      [
        'clienti di un barbiere',
        `select public.anteprima_avviso('barbiere', null, ${q(barbiere)}, true)`,
      ],
    ])
      prova(`anteprima, ${nome},`, 100, sql, dati.proprietario);
    prova('il motore senza niente da fare', 5, `select private.accoda_avvisi_alle(500, ${natale})`);
    query(
      `update public.avvisi_automatici set attivo = true, attivo_da = '2020-01-01' where tipo = 'natale'`,
    );
    // Qualcuno col consenso che oggi non può riceverlo c'è sempre (al limite, indirizzo da confermare):
    // finché resta, ogni passaggio del motore rilegge chi è ammesso. Senza, si misurava il caso facile.
    query(
      `update auth.users set email_confirmed_at = null where id in (select id from ${NOSTRI} x order by id limit 100)`,
    );
    // Dodici lotti sulla stessa connessione, come il postino: dal sesto Postgres può cambiare piano.
    prova('un lotto da 500', 400, `select private.accoda_avvisi_alle(500, ${natale})`, null, {
      volte: 11,
    });
    query(`select private.accoda_avvisi_alle(20000, ${natale})`);
    query('analyze public.avvisi_ricevuti;');
    prova(
      'il motore il giorno di Natale, dopo l’invio,',
      50,
      `select private.accoda_avvisi_alle(500, ${natale})`,
    );
    // Oggi: gli appuntamenti di prova sono degli ultimi mesi, quindi "non ti vediamo" lavora davvero.
    // E oggi è sempre l'onomastico di qualcuno: senza, il tempo dipendeva dal giorno del lancio (105 ms
    // a Natale, 165 a Santo Stefano). La soglia vale per il giorno peggiore, tre tipi di avviso insieme;
    // è un lavoro del postino, nessuna schermata lo aspetta.
    query(`insert into private.onomastici (nome, mese, giorno)
select 'stressfesta', extract(month from g), extract(day from g)
from (select (${MEZZOGIORNO} at time zone 'Europe/Rome')::date as g) x
where to_char(g, 'MM-DD') <> '02-29';
-- Uno su otto festeggia, metà con un secondo nome: anche la ricerca del nome intero si misura.
update public.profili set nome = case when id::text < '1' then 'Stressfesta' else 'Stressfesta Due' end
where id in ${NOSTRI} and id::text < '2';`);
    query(`update public.avvisi_automatici set attivo = true, attivo_da = '2020-01-01'`);
    query(`select private.accoda_avvisi_alle(20000, ${MEZZOGIORNO})`);
    prova(
      'il motore con tutti i pronti accesi, dopo l’invio,',
      250,
      `select private.accoda_avvisi_alle(500, ${MEZZOGIORNO})`,
    );
    query(`update public.avvisi_automatici set attivo = false, attivo_da = null`);
    query(scritto('a mano'));
    prova(
      'un lotto da 500 di un avviso a mano',
      400,
      `select private.accoda_avvisi_alle(500, ${MEZZOGIORNO})`,
    );
  } finally {
    pulisci(query, q);
    query(
      'analyze public.profili; analyze public.appuntamenti; analyze public.avvisi_ricevuti; analyze auth.users;',
    );
  }
}

module.exports = { avvisiClientiSottoCarico, prestazioniAvvisiClienti };
