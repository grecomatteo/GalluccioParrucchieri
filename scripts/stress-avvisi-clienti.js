// Prova di robustezza degli avvisi ai clienti (migrazioni 0083 e 0084, T5-03): due motori insieme, il
// motore contro account che si eliminano, consensi che cambiano e un proprietario che ferma l'avviso,
// salvataggi ripetuti; la spedizione (0086) contro chi ferma l'avviso, elimina l'account, legge o cambia
// idea; poi i tempi con 8.000 clienti, 30.000 appuntamenti e 50.000 avvisi ricevuti. Il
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
update public.avvisi_automatici set attivo = false, attivo_da = null, email = false;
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
    // 2b. Compleanni in tanti lotti, mentre elimina l'account chi gli auguri li ha già avuti (0092): il
    // motore tocca solo i clienti del suo lotto, e un account che sparisce non ne fa fallire nessuno.
    query(`delete from public.avvisi where titolo like 'Stress %'`);
    query(`${crea(1000).replace("i || '@", "'festa' || i || '@")}
update public.profili set data_nascita = (${MEZZOGIORNO})::date - interval '30 years'
where id in (select id from auth.users where email like 'festa%@avvisi.stress.test');
update public.avvisi_automatici set attivo = true, attivo_da = '2020-01-01', ora = '09:00' where tipo = 'compleanno';`);
    // Ognuno elimina uno che gli auguri li ha già, dai lotti di prima, e resta un attimo a metà: è lì
    // che il motore incontrava la sua riga.
    const vattene = `begin;
delete from auth.users where id = (
      select r.cliente_id from public.avvisi_ricevuti r where r.automatico = 'compleanno' and r.cliente_id in ${NOSTRI}
      order by random() limit 1);
select pg_sleep(0.01) \\g /dev/null
commit;
`;
    const auguri = await insieme([
      motore(10).repeat(120),
      ...Array.from({ length: 4 }, () => vattene.repeat(60)),
    ]);
    query(motore(2000));
    const [ricevuti, segnati, rimasti] = query(`select
      (select count(*) from public.avvisi_ricevuti where automatico = 'compleanno' and cliente_id in ${NOSTRI}) || ' ' ||
      (select count(*) from private.auguri_compleanno where cliente_id in ${NOSTRI}) || ' ' ||
      (select count(*) from auth.users where email like 'festa%@avvisi.stress.test')`)[0]
      .split(' ')
      .map(Number);
    verifica(
      soli(auguri.errori, []) && ricevuti === rimasti && segnati === rimasti && rimasti < 1000,
      'avvisi: auguri in tanti lotti mentre si eliminano account che li hanno già: nessun errore, li ricevono tutti gli altri',
      `rimasti ${rimasti}, auguri ${ricevuti}, segnati ${segnati}; ${JSON.stringify(auguri.errori)}`,
    );
    query(`delete from auth.users where email like 'festa%@avvisi.stress.test';
update public.avvisi_automatici set attivo = false, attivo_da = null where tipo = 'compleanno';`);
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

// Un fuso in cui adesso è mezzogiorno: la presa del postino usa l'orologio vero, e di notte gli avvisi
// aspettano le 9.
const FUSO_MEZZOGIORNO = `(select 'Etc/GMT' || case when x.s > 0 then '-' else '+' end || abs(x.s)
  from (select 12 - extract(hour from now() at time zone 'UTC')::integer as s) x)`;

/** La spedizione (0086): motore, postini, proprietario che ferma, clienti che leggono o se ne vanno. */
async function avvisiInCodaSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  pulisci(query, q);
  const [prima] = query(
    `select fuso_orario || ' ' || email_promozionali_al_giorno || ' ' || email_al_giorno from public.impostazioni_salone`,
  );
  const [fuso, promozionali, tetto] = prima.split(' ');
  let clienti = [];
  try {
    query(`${crea(400)}
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
select id, 'ExponentPushToken[' || left(md5(id::text), 22) || ']', 'ios' from ${NOSTRI} x where id::text < 'c';
update public.impostazioni_salone set fuso_orario = ${FUSO_MEZZOGIORNO}, email_promozionali_al_giorno = 10, email_al_giorno = 1000;`);
    clienti = query(`select id from ${NOSTRI} x order by id`);
    const [emailPrima] = query(
      `select private.email_inviate_il((now() at time zone fuso_orario)::date) - private.email_di_servizio_il((now() at time zone fuso_orario)::date) from public.impostazioni_salone`,
    );
    const accoda = 'select private.accoda_avvisi_alle(20, now()) \\g /dev/null\n';
    // Un giro del postino, ogni passo nella sua transazione. Gli id spediti escono, per i doppioni.
    const giro = `create temp table if not exists lotto (id bigint, presa uuid, email text);
truncate lotto;
insert into lotto select l.id, l.presa, l.email from private.prendi_lotto(13) l;
select l.id from lotto l where l.email is null and private.segna_inviata(l.id, l.presa);
select l.id from lotto l, lateral private.prenota_email(l.id, l.presa) e where l.email is not null
  and case e.esito when 'invia' then private.segna_inviata(l.id, l.presa)
                   when 'domani' then private.rimanda(l.id, l.presa, '[]', false, e.riprova_il) is null
                   else private.segna_fallita(l.id, l.presa, 'tetto', false) is null end;
`;
    const righeDi = (esiti) =>
      esiti.flatMap((e) => e.out.split('\n').filter((x) => /^\d+$/.test(x)));
    const errori = {};
    const spediti = [];
    let fermati = 0;
    let storti = '';
    for (let volta = 0; volta < 4; volta += 1) {
      const [avviso, versione] = query(
        `insert into public.avvisi (titolo, testo, a_chi, email, invia_il, richiesta) values ('Stress coda ${volta}', 'Ciao [nome], ti aspettiamo.', 'tutti', true, now(), gen_random_uuid()) returning id || '|' || aggiornato_il;`,
      )[0].split('|');
      const quota = clienti.filter((_c, i) => i % 4 === volta);
      const alVia = `select pg_sleep(greatest(0, extract(epoch from (${q(new Date(Date.now() + 1500).toISOString())}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
      const persone = (elenco, sql) => elenco.map((c) => come(c, `${sql} \\g /dev/null`)).join('');
      const esiti = await Promise.all(
        [
          accoda.repeat(40),
          giro.repeat(25),
          giro.repeat(25),
          giro.repeat(25),
          `select pg_sleep(0.${1 + volta}) \\g /dev/null\n${come(dati.proprietario, `select public.annulla_avviso(${q(avviso)}, ${q(versione)}) \\g /dev/null`)}`,
          persone(quota.slice(0, 20), 'select public.elimina_account()'),
          persone(
            quota.slice(20, 40),
            "select public.cambia_consenso('promozioni', false, 1::smallint)",
          ),
          persone(
            quota.slice(40, 70),
            "select public.segna_avvisi_letti(array(select (a ->> 'id')::uuid from jsonb_array_elements(public.miei_avvisi() -> 'avvisi') a))",
          ),
        ].map((c) => psql(alVia + c, ['-tA', '-q'])),
      );
      for (const [m, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n'))))
        errori[m] = (errori[m] ?? 0) + n;
      spediti.push(...righeDi(esiti));
      // Si svuota quello che resta: niente deve poter partire di un avviso fermato.
      query(accoda.repeat(3));
      const stato = query(`select stato from public.avvisi where id = ${q(avviso)}`)[0];
      const dopo = await psql(giro.repeat(12), ['-tA', '-q']);
      spediti.push(...righeDi([dopo]));
      if (stato === 'annullato') {
        fermati += 1;
        if (righeDi([dopo]).length > 0) storti += ` ${volta}: partiti dopo lo stop`;
      }
      const [aperte] =
        query(`select count(*) from private.coda_notifiche c join public.avvisi_ricevuti r on r.id = c.avviso_ricevuto_id
        where r.avviso_id = ${q(avviso)} and (c.stato = 'in_invio' or (c.stato = 'in_attesa' and c.invia_dopo <= now()))`);
      if (aperte !== '0') storti += ` ${volta}: ${aperte} righe ferme`;
      query(
        `delete from public.avvisi_ricevuti where avviso_id = ${q(avviso)} and not exists (select 1 from private.coda_notifiche c where c.avviso_ricevuto_id = avvisi_ricevuti.id and c.email_inviata_il is not null);`,
      );
    }
    verifica(
      Object.keys(errori).every((m) => m === "L'avviso è già concluso") &&
        storti === '' &&
        fermati > 0,
      'avvisi in coda: tre postini, il motore, chi ferma, chi legge, chi elimina l’account: nessuno stallo, dopo lo stop non parte niente',
      `fermati ${fermati} su 4;${storti} ${JSON.stringify(errori)}`,
    );
    verifica(
      new Set(spediti).size === spediti.length && spediti.length > 0,
      'avvisi in coda: nessuno spedito due volte',
      `${spediti.length} spediti, ${new Set(spediti).size} diversi`,
    );
    const [emailDopo] = query(
      `select private.email_inviate_il((now() at time zone fuso_orario)::date) - private.email_di_servizio_il((now() at time zone fuso_orario)::date) from public.impostazioni_salone`,
    );
    verifica(
      Number(emailDopo) - Number(emailPrima) <= 10,
      'avvisi in coda: mai più email del loro tetto, con tre postini',
      `${emailDopo - emailPrima} su 10`,
    );
  } finally {
    query(
      `update public.impostazioni_salone set fuso_orario = ${q(fuso)}, email_promozionali_al_giorno = ${promozionali}, email_al_giorno = ${tetto};`,
    );
    pulisci(query, q, clienti);
  }
}

/** Le soglie della specifica, con i numeri della specifica. */
async function prestazioniAvvisiClienti({ dati, query, come, q, verifica }) {
  pulisci(query, q);
  const [prima] = query(
    `select fuso_orario || ' ' || email_promozionali_al_giorno from public.impostazioni_salone`,
  );
  const [fuso, promozionali] = prima.split(' ');
  try {
    query(`begin;
${crea(8000)}
-- Il secondo consenso lo dà solo il cliente: qui si scrive senza trigger, sono dati di prova.
set local session_replication_role = replica;
-- Metà con la data di nascita, metà con la sola dichiarazione dei 18 anni (0104).
update public.profili set consenso_abitudini = true, data_nascita = case when id::text < '8' then date '1990-01-01' + (random() * 5000)::int end where id in ${NOSTRI};
insert into private.registro_consensi (profilo_id, consenso, valore, quando, origine, testo)
select id, 'abitudini', true, now(), 'app', 3 from ${NOSTRI} x where id::text >= '8';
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
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
select id, 'ExponentPushToken[' || left(md5(id::text), 22) || ']', 'ios' from ${NOSTRI} x where id::text < 'c';
update public.impostazioni_salone set email_promozionali_al_giorno = 10;
commit;
analyze public.profili; analyze public.appuntamenti; analyze auth.users; analyze public.dispositivi_notifiche;`);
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
      `update public.avvisi_automatici set attivo = true, email = true, attivo_da = '2020-01-01' where tipo = 'natale'`,
    );
    // Qualcuno col consenso che oggi non può riceverlo c'è sempre, qui cento clienti già al limite:
    // finché restano, ogni passaggio del motore rilegge chi è ammesso. Senza, si misurava il caso facile.
    query(`insert into public.avvisi_ricevuti (cliente_id, automatico, occorrenza, titolo, testo, scade_il, creato_il)
select c.id, 'pasqua', date '2019-01-01' + g, 'Stress al limite', 'Un testo qualunque.', ${natale}, ${natale} - interval '1 day'
from (select id from ${NOSTRI} x order by id limit 100) c, generate_series(1, 2) g`);
    // Dodici lotti sulla stessa connessione, come il postino: dal sesto Postgres può cambiare piano.
    prova('un lotto da 500', 400, `select private.accoda_avvisi_alle(500, ${natale})`, null, {
      volte: 11,
    });
    query(`select private.accoda_avvisi_alle(20000, ${natale})`);
    query('analyze public.avvisi_ricevuti;');
    prova(
      'il motore il giorno di Natale, dopo l’invio,',
      100,
      `select private.accoda_avvisi_alle(500, ${natale})`,
    );
    query(`delete from public.avvisi_ricevuti where titolo = 'Stress al limite'`);
    query(`select private.accoda_avvisi_alle(20000, ${natale})`);
    // La presa del postino con gli 8.000 avvisi tutti pronti (0086): prima e con le conferme in mezzo.
    // Ogni misura in una transazione annullata, così le righe restano; senza riscaldamento, come il
    // postino appena partito.
    query(`update public.impostazioni_salone set fuso_orario = ${FUSO_MEZZOGIORNO};
update private.coda_notifiche set invia_dopo = now(), previsto_il = now() where avviso_ricevuto_id is not null;`);
    // Prima dell'analisi, come subito dopo l'invio: le statistiche dicono ancora che la coda è vuota.
    prova(
      'il conto delle email del giorno',
      5,
      'select private.email_inviate_il(current_date), private.email_di_servizio_il(current_date)',
    );
    query('analyze private.coda_notifiche;');
    const [pronti] = query(
      `select count(*) from private.coda_notifiche where avviso_ricevuto_id is not null and stato = 'in_attesa'`,
    );
    const presa = (nome, limite, prepara = '') => {
      const esito = misuraEntro(soglia(limite), () =>
        mediana(
          Array.from(
            { length: 7 },
            () =>
              tempiDa(
                query(
                  `begin;\n${prepara}${copioneTempi('select count(*) from private.prendi_lotto(100)', { volte: 1, riscaldamento: 0 })}\nrollback;`,
                ),
              )[0],
          ),
        ),
      );
      verifica(
        esito.ok && Number(pronti) >= 8000,
        `avvisi: ${nome} con 8.000 avvisi pronti sotto ${soglia(limite)} ms`,
        `${esito.dettaglio}; pronti ${pronti}`,
      );
    };
    presa('un lotto di 100', 50);
    // Cento messaggi di servizio arrivati dopo: il lotto è tutto loro.
    presa(
      'un lotto di 100 di servizio',
      50,
      `insert into private.coda_notifiche (destinatario_id, tipo, canale, giornata, invia_dopo) select id, 'fine_giornata', 'push_e_email', current_date, now() from public.profili where id in ${NOSTRI} limit 100;\n`,
    );
    // Le statistiche raccolte quando la coda era appena stata svuotata (0092): Postgres la crede vuota,
    // e un join di troppo in prendi_lotto portava la presa a dieci secondi. Soglia più larga: qui la
    // tabella porta ancora le 8.000 righe appena cancellate, e conta l'ordine di grandezza.
    presa(
      'un lotto di 100, con la coda creduta vuota,',
      250,
      `create temp table messi_via on commit drop as table private.coda_notifiche;
delete from private.coda_notifiche;
analyze private.coda_notifiche;
insert into private.coda_notifiche overriding system value select * from messi_via;\n`,
    );
    query('analyze private.coda_notifiche;');
    query(
      `update public.impostazioni_salone set fuso_orario = ${q(fuso)}; delete from private.coda_notifiche where avviso_ricevuto_id is not null;`,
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
    query(
      `update public.impostazioni_salone set fuso_orario = ${q(fuso)}, email_promozionali_al_giorno = ${promozionali};`,
    );
    pulisci(query, q);
    query(
      'analyze public.profili; analyze public.appuntamenti; analyze public.avvisi_ricevuti; analyze auth.users;',
    );
  }
}

module.exports = { avvisiClientiSottoCarico, avvisiInCodaSottoCarico, prestazioniAvvisiClienti };
