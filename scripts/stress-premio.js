// Prova di robustezza del premio e dei suoi codici (tappa 4, migrazione 0055), chiamata da
// scripts/stress-db.js.
//
// - Lo stesso codice da 20 sessioni: un uso solo, anche mentre qualcuno usa il premio dalla scheda.
// - Il cliente che apre codici nuovi mentre in salone si applica, si corregge, si rimette e si
//   pulisce; clienti e staff che eliminano l'account nel mezzo.
// - La stessa richiesta di timbri a mano da 10 sessioni: conta una volta.
// Dopo ogni scenario valgono le invarianti della carta (scripts/stress-fedelta.js).
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');
const { alVia, tra, righeErrore, nuovoAccount, invariantiFedelta } = require('./stress-fedelta');

const conPremi = (query, q, nome, timbri) => {
  const id = nuovoAccount(query, q, nome);
  query(
    `select private.muovi_carta(id, 'a_mano', ${timbri}) from public.carte where cliente_id = ${q(id)};`,
  );
  return id;
};
const codiceDi = ({ query, come }, cliente) =>
  query(come(cliente, `select public.mio_codice_premio() ->> 'codice';`)).find((r) =>
    /^[2-9A-HJ-NP-Z]{8}$/.test(r),
  );

async function unUsoSolo(aiuti) {
  const { dati, psql, query, come, q, verifica } = aiuti;
  const staff = [
    dati.proprietario,
    ...[0, 1, 2].map((i) => nuovoAccount(query, q, `premio-staff-${i}`, 'proprietario')),
  ];
  const problemi = [];
  for (let giro = 0; giro < 4; giro += 1) {
    const cliente = conPremi(query, q, `premio-${giro}`, 12);
    const codice = codiceDi(aiuti, cliente);
    const [premio] = query(
      `select premio_id from private.codici_premio where codice = ${q(codice)}`,
    );
    const via = tra(1200);
    const risposte = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        psql(
          alVia(q, via) +
            come(
              staff[i % 4],
              i % 5 === 4
                ? `select 'esito:' || (public.salone_usa_premio(${q(premio)}) ->> 'ripetuta');`
                : `select 'esito:' || (public.salone_usa_codice(${q(codice)}) ->> 'ripetuta');`,
            ),
        ),
      ),
    );
    const usi = risposte.filter(({ out }) => out.includes('esito:false')).length;
    const altri = righeErrore(risposte).filter((e) => !/già stato usato/.test(e));
    const [usati] = query(
      `select count(*) from public.premi r join public.carte c on c.id = r.carta_id where c.cliente_id = ${q(cliente)} and r.stato = 'usato'`,
    );
    if (usi !== 1 || Number(usati) !== 1 || altri.length > 0)
      problemi.push(`usi ${usi}, premi usati ${usati}, errori ${altri.slice(0, 2).join(' / ')}`);
  }
  verifica(
    problemi.length === 0,
    'lo stesso codice da 20 sessioni: un uso solo, gli altri sanno che è già usato',
    problemi.join(' | '),
  );
  invariantiFedelta(aiuti, 'dopo i codici usati insieme');
}

// Rifiuti giusti in queste corse. "Accesso richiesto" non c'è: chi elimina l'account ha finito.
const AMMESSI =
  /già stato usato|Questo codice non vale|codice è scaduto|non è ancora piena|già piena|ha tolto questo premio|non ci sono abbastanza timbri|Solo il salone|Cliente non trovato|Premio non trovato/;

async function controTutto(aiuti) {
  const { dati, psql, query, come, q, verifica } = aiuti;
  const inattesi = [];
  let doppi = 0;
  let conIlQr = 0;
  for (let giro = 0; giro < 3; giro += 1) {
    const clienti = [0, 1, 2, 3].map((i) => conPremi(query, q, `premio-corsa-${giro}-${i}`, 12));
    const staff = [0, 1].map((i) =>
      nuovoAccount(query, q, `premio-corsa-staff-${giro}-${i}`, 'proprietario'),
    );
    const premi = query(
      `select r.id from public.premi r join public.carte c on c.id = r.carta_id where c.cliente_id in (${clienti.map(q).join(',')})`,
    );
    const richiesta = randomUUID();
    // La sua carta non si riempie: la richiesta ripetuta deve contare una volta, non zero.
    const vuota = nuovoAccount(query, q, `premio-corsa-vuota-${giro}`);
    const via = tra(1200);
    const ripeti = (n, sql) => Array.from({ length: n }, (_, i) => sql(i)).join('');
    // Il codice di adesso, letto da amministratore: lo staff lo riceve dalla fotocamera.
    const codice = (c) =>
      `reset role; select coalesce((select x.codice from private.codici_premio x join public.premi r on r.id = x.premio_id join public.carte k on k.id = r.carta_id where k.cliente_id = ${q(c)} order by x.creato_il desc limit 1), 'ABCDEFGH') as k \\gset\n`;
    const risposte = await Promise.all([
      ...clienti.map((c) =>
        psql(
          alVia(q, via) +
            ripeti(15, () =>
              come(
                c,
                'select public.mio_codice_premio() \\g /dev/null\nselect pg_sleep(0.05) \\g /dev/null',
              ),
            ),
        ),
      ),
      ...[...staff, dati.proprietario].map((s) =>
        psql(
          alVia(q, via) +
            ripeti(
              12,
              (i) =>
                'select pg_sleep(0.05) \\g /dev/null\n' +
                codice(clienti[i % 4]) +
                come(s, `select public.salone_leggi_codice(:'k') \\g /dev/null`) +
                come(s, `select public.salone_usa_codice(:'k') \\g /dev/null`),
            ),
        ),
      ),
      psql(
        alVia(q, via) +
          premi
            .map((p) =>
              come(
                staff[0],
                `select public.salone_usa_premio(${q(p)}) \\g /dev/null
select public.salone_rimetti_premio(${q(p)}) \\g /dev/null`,
              ),
            )
            .join(''),
      ),
      // Li usa un barbiere e li rimette il proprietario, mentre l'account del barbiere si elimina
      // dal pannello o dall'app: la riga del registro porta il suo nome solo se c'è ancora, senza stalli.
      psql(
        alVia(q, via) +
          premi
            .map((p) =>
              come(staff[1], `select public.salone_usa_premio(${q(p)}) \\g /dev/null`).concat(
                'select pg_sleep(0.02) \\g /dev/null\n',
              ),
            )
            .join(''),
      ),
      psql(
        alVia(q, via) +
          ripeti(
            3,
            () =>
              'select pg_sleep(0.08) \\g /dev/null\n' +
              premi
                .map((p) =>
                  come(
                    dati.proprietario,
                    `select public.salone_rimetti_premio(${q(p)}) \\g /dev/null`,
                  ),
                )
                .join(''),
          ),
      ),
      psql(
        alVia(q, via) +
          ripeti(16, (i) =>
            come(
              dati.proprietario,
              `select public.salone_muovi_timbri(${q(clienti[i % 4])}, ${i % 2 ? 7 : -5}, gen_random_uuid()) \\g /dev/null`,
            ),
          ),
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        psql(
          alVia(q, via) +
            come(
              [...staff, dati.proprietario][i % 3],
              `select public.salone_muovi_timbri(${q(vuota)}, 2, ${q(richiesta)}) \\g /dev/null`,
            ),
        ),
      ),
      psql(alVia(q, via) + ripeti(10, () => 'select private.pulisci_fedelta() \\g /dev/null\n')),
      psql(
        alVia(q, via) +
          'select pg_sleep(0.3) \\g /dev/null\n' +
          come(clienti[0], 'select public.elimina_account() \\g /dev/null'),
      ),
      psql(
        alVia(q, via) +
          'select pg_sleep(0.3) \\g /dev/null\n' +
          (giro % 2 === 0
            ? `delete from auth.users where id = ${q(staff[1])};`
            : come(staff[1], 'select public.elimina_account() \\g /dev/null')),
      ),
    ]);
    inattesi.push(
      ...righeErrore(risposte).filter(
        (e) => !AMMESSI.test(e) && !/current transaction is aborted/.test(e),
      ),
    );
    doppi += Number(
      query(
        `select abs(count(*) - 1) from private.movimenti_carta where richiesta = ${q(richiesta)}`,
      )[0],
    );
    conIlQr += Number(
      query(
        `select count(*) from public.premi r join public.carte c on c.id = r.carta_id where r.modo = 'qr' and c.cliente_id in (${clienti.map(q).join(',')})`,
      )[0],
    );
    query(
      `delete from private.account_eliminati where id in (${[...clienti, ...staff].map(q).join(',')});`,
    );
  }
  verifica(
    inattesi.length === 0,
    'codici nuovi mentre in salone si applica, si rimette e si corregge, con account eliminati: solo rifiuti previsti',
    `usati con il QR ${conIlQr}; ${inattesi.slice(0, 3).join(' | ')}`,
  );
  verifica(
    doppi === 0,
    'la stessa richiesta di timbri da 10 sessioni conta una volta',
    String(doppi),
  );
  invariantiFedelta(aiuti, 'dopo i codici in corsa');
}

async function premioSottoCarico(aiuti) {
  await unUsoSolo(aiuti);
  await controTutto(aiuti);
}

function prestazioniPremio(aiuti) {
  const { dati, query, come, q, verifica } = aiuti;
  // Tra 5.000 codici vivi, il caso di un salone molto più grande.
  query(`insert into private.codici_premio (premio_id, codice, scade_il)
select r.id, private.codice_casuale(), now() + interval '2 minutes' from public.premi r where r.stato = 'pronto' limit 5000 on conflict do nothing;`);
  const cliente = conPremi(query, q, 'premio-tempi', 12);
  const misura = (limite, chi, sql) =>
    misuraEntro(soglia(limite), () => mediana(tempiDa(query(come(chi, copioneTempi(sql))))));
  const mio = misura(10, cliente, 'select public.mio_codice_premio()');
  const codice = codiceDi(aiuti, cliente);
  for (const [nome, limite, tempo] of [
    ['mio_codice_premio', 10, mio],
    [
      'salone_leggi_codice',
      15,
      misura(15, dati.proprietario, `select public.salone_leggi_codice(${q(codice)})`),
    ],
    [
      'salone_usa_codice',
      15,
      misura(15, dati.proprietario, `select public.salone_usa_codice(${q(codice)})`),
    ],
  ]) {
    verifica(tempo.ok, `${nome} sotto i ${soglia(limite)} ms`, tempo.dettaglio);
  }
}

module.exports = { premioSottoCarico, prestazioniPremio };
