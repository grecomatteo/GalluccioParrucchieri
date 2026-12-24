// Prova di robustezza della conferma di fine giornata (tappa 4, migrazione 0054), chiamata da
// scripts/stress-db.js.
//
// - Proprietario e quattro barbieri confermano insieme lo stesso giorno, con gli stessi clienti in
//   ordine diverso per ogni barbiere: ogni appuntamento si conferma una volta sola.
// - La conferma contro annullamento, spostamento, correzione, "non venuto", timbri sulle stesse
//   carte ed eliminazione dell'account di un cliente e di un barbiere: solo rifiuti previsti.
// - I tempi con 60 e 200 appuntamenti, dopo che le altre prove hanno riempito lo storico.
// Dopo ogni scenario valgono le invarianti della carta (scripts/stress-fedelta.js).
'use strict';

const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');
const { alVia, tra, righeErrore, nuovoAccount, invariantiFedelta } = require('./stress-fedelta');

const GIRI = 3;
const OGGI = `(now() at time zone (select fuso_orario from public.impostazioni_salone))::date`;
const elenco = (q, ids) => `array[${ids.map(q).join(',')}]::uuid[]`;
const conferma = (q, giorno, venuti, non = []) =>
  `select 'esito:' || public.conferma_giornata(${OGGI} - ${giorno}, ${elenco(q, venuti)}, ${elenco(q, non)})::text;`;
const esitiDi = (risposte) =>
  risposte.flatMap(({ out }) =>
    out
      .split('\n')
      .filter((r) => r.trim().startsWith('esito:'))
      .map((r) => JSON.parse(r.trim().slice(6))),
  );

function preparaStaff({ dati, query, q }, giro) {
  const barbieri = query(`
insert into public.barbieri (nome, attivo)
select 'Stress Conferma ${giro}-' || i, true from generate_series(1, 4) i returning id;`);
  const staff = barbieri.map((b, i) => {
    const utente = nuovoAccount(query, q, `conferma-staff-${giro}-${i}`, 'barbiere');
    query(
      `insert into private.account_barbieri (barbiere_id, utente_id) values (${q(b)}, ${q(utente)});`,
    );
    return utente;
  });
  return { barbieri, staff, proprietario: dati.proprietario };
}

/** Otto clienti: i primi con l'app, gli altri solo con la scheda. */
function ottoClienti({ query, q }, nome, conApp) {
  return [
    ...Array.from({ length: conApp }, (_, i) => nuovoAccount(query, q, `${nome}-${i}`)),
    ...query(
      `insert into public.clienti_senza_app (nome) select 'Stress ${nome} ' || i from generate_series(1, ${8 - conApp}) i returning id;`,
    ),
  ];
}

/** Un'agenda piena: otto clienti, ognuno da ogni barbiere, in un ordine diverso per barbiere. */
function giornata({ dati, query, q }, barbieri, clienti, giorno) {
  return barbieri.map((b, i) =>
    query(`insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select p.id, case when p.id is null then c end, ${q(b)}, ${q(dati.servizi[0])}, tstzrange(t, t + interval '15 minutes', '[)')
from unnest(${elenco(q, clienti)}) with ordinality x (c, n) left join public.profili p on p.id = c,
  lateral (select ((${OGGI} - ${giorno})::timestamp + interval '8 hours'
             + ((n * ${2 * i + 1} + ${i}) % ${clienti.length}) * interval '1 hour' + ${i} * interval '15 minutes')
           at time zone (select fuso_orario from public.impostazioni_salone) as t) y
order by n ${i % 2 === 0 ? 'asc' : 'desc'}
returning id;`),
  );
}

async function tuttiInsieme(aiuti) {
  const { psql, query, come, q, verifica } = aiuti;
  const problemi = [];
  for (let giro = 0; giro < GIRI; giro += 1) {
    const { barbieri, staff, proprietario } = preparaStaff(aiuti, `a${giro}`);
    // Nell'ultimo giro nessuno ha l'app: chi ce l'ha è già in fila sul lock del cliente, le schede
    // no, e lì lo stallo si evita solo prendendo tutte le carte in ordine prima dell'update.
    const soloSchede = giro === GIRI - 1;
    const clienti = ottoClienti(aiuti, `conferma-${giro}`, soloSchede ? 0 : 4);
    const perBarbiere = giornata(aiuti, barbieri, clienti, 1);
    const tutti = perBarbiere.flat();
    const via = tra(1200);
    const risposte = await Promise.all([
      // Una carta a metà dell'elenco è occupata mentre partono: chi le prendesse riga per riga si
      // fermerebbe lì con metà delle carte in mano, dalle due parti, e alla riapertura sarebbe stallo.
      psql(
        `begin;
select id from public.carte where cliente_senza_app_id = ${q(clienti[5])} for update \\g /dev/null
${alVia(q, via)}select pg_sleep(0.6) \\g /dev/null
commit;`,
      ),
      // Ognuno due volte: la seconda è la risposta persa.
      // Il proprietario prende il lock di tutti i barbieri: in quel giro arriva dopo, o li metterebbe
      // in fila lui.
      ...[0, 1].map(() =>
        psql(
          alVia(q, via) +
            (soloSchede ? 'select pg_sleep(0.3) \\g /dev/null\n' : '') +
            come(proprietario, conferma(q, 1, tutti)),
        ),
      ),
      ...staff.flatMap((s, i) =>
        [0, 1].map(() => psql(alVia(q, via) + come(s, conferma(q, 1, perBarbiere[i])))),
      ),
    ]);
    const esiti = esitiDi(risposte);
    const somma = (chiave) => esiti.reduce((tot, e) => tot + e[chiave], 0);
    // A carta piena il taglio vale 0: si conta a parte, ma il suo movimento c'è sempre.
    const [svolti, movimenti] = query(`
select count(*) from public.appuntamenti where id = any (${elenco(q, tutti)}) and stato = 'svolto' and confermato_il is not null
union all
select count(*) from private.movimenti_carta m join public.carte c on c.id = m.carta_id
where m.tipo = 'taglio' and coalesce(c.cliente_id, c.cliente_senza_app_id) = any (${elenco(q, clienti)})`).map(
      Number,
    );
    problemi.push(...righeErrore(risposte));
    if (
      esiti.length !== 10 ||
      [somma('venuti'), somma('timbri') + somma('carta_piena'), svolti, movimenti].some(
        (n) => n !== tutti.length,
      )
    ) {
      problemi.push(
        `giro ${giro}: esiti ${esiti.length}, venuti ${somma('venuti')}, timbri ${somma('timbri')}, svolti ${svolti}, movimenti ${movimenti}`,
      );
    }
  }
  verifica(
    problemi.length === 0,
    'cinque persone confermano insieme lo stesso giorno, due volte: ogni appuntamento una volta, un movimento ciascuno',
    problemi.slice(0, 3).join(' | '),
  );
  invariantiFedelta(aiuti, 'dopo le conferme insieme');
}

// Rifiuti giusti in queste corse: la riga è cambiata o già confermata, l'account non c'è più.
const AMMESSI =
  /appena cambiato|già piena|già confermata|Appuntamento non trovato|Solo il salone|Carta non trovata|è annullato|non è più da fare|non venuto solo un appuntamento da fare/;

async function controTutti(aiuti) {
  const { psql, query, come, q, verifica } = aiuti;
  const inattesi = [];
  const visti = [];
  for (let giro = 0; giro < GIRI; giro += 1) {
    const { barbieri, staff, proprietario } = preparaStaff(aiuti, `b${giro}`);
    const clienti = ottoClienti(aiuti, `conferma-corsa-${giro}`, 4);
    const perBarbiere = giornata(aiuti, barbieri, clienti, 2);
    const tutti = perBarbiere.flat();
    const versione = (id) => `(select v.v from pg_temp.versioni v where v.id = ${q(id)})`;
    // Le versioni si leggono da amministratore, prima: l'app le riceve da fine_giornata.
    const conVersioni = (ids) =>
      `create temp table versioni as select id, aggiornato_il as v from public.appuntamenti where id = any (${elenco(q, ids)});
grant select on versioni to authenticated;\n`;
    const via = tra(1200);
    const gruppo = (inizio) => tutti.filter((_, i) => i % 4 === inizio);
    const operazioni = (ids, sql) =>
      conVersioni(ids) + alVia(q, via) + ids.map((id) => come(proprietario, sql(id))).join('');
    const risposte = await Promise.all([
      psql(alVia(q, via) + come(proprietario, conferma(q, 2, tutti.slice(0, 20), tutti.slice(20)))),
      ...staff.map((s, i) =>
        psql(alVia(q, via) + come(s, conferma(q, 2, [...perBarbiere[i]].reverse()))),
      ),
      // Il salone non annulla dall'app un appuntamento già iniziato: qui si annulla da SQL, la
      // strada delle chiusure e delle correzioni a mano.
      psql(
        alVia(q, via) +
          gruppo(0)
            .map((id) => `update public.appuntamenti set stato = 'annullato' where id = ${q(id)};`)
            .join('\n'),
      ),
      psql(
        operazioni(
          gruppo(1),
          (id) =>
            `select public.salone_correggi_presenza(${q(id)}, false, ${versione(id)}) \\g /dev/null`,
        ),
      ),
      psql(
        operazioni(
          gruppo(2),
          (id) => `select public.salone_segna_mancato(${q(id)}, true) \\g /dev/null`,
        ),
      ),
      // Spostati a mano (da amministratore): giorno e cliente cambiano sotto la conferma.
      psql(
        alVia(q, via) +
          gruppo(3)
            .map(
              (id) =>
                `update public.appuntamenti set periodo = tstzrange(lower(periodo) - interval '30 days', upper(periodo) - interval '30 days', '[)') where id = ${q(id)};`,
            )
            .join('\n'),
      ),
      psql(
        alVia(q, via) +
          clienti
            .map(
              (c) =>
                `select private.muovi_carta(id, 'a_mano', 3) from public.carte where coalesce(cliente_id, cliente_senza_app_id) = ${q(c)} \\g /dev/null`,
            )
            .join('\n'),
      ),
      psql(alVia(q, via) + come(clienti[0], 'select public.elimina_account() \\g /dev/null')),
      psql(alVia(q, via) + come(clienti[1], 'select public.elimina_account() \\g /dev/null')),
      psql(alVia(q, via) + come(staff[3], 'select public.elimina_account() \\g /dev/null')),
    ]);
    const errori = righeErrore(risposte);
    visti.push(...errori);
    inattesi.push(
      ...errori.filter((e) => !AMMESSI.test(e) && !/current transaction is aborted/.test(e)),
    );
    query(
      `delete from private.account_eliminati where id in (${[...clienti, ...staff].map(q).join(',')});`,
    );
  }
  verifica(
    inattesi.length === 0,
    `conferma contro annullamenti, spostamenti, correzioni, timbri a mano ed eliminazioni: solo rifiuti previsti (${visti.length})`,
    JSON.stringify(inattesi.slice(0, 3)),
  );
  invariantiFedelta(aiuti, 'dopo la conferma contro tutto');
}

async function confermaSottoCarico(aiuti) {
  await tuttiInsieme(aiuti);
  await controTutti(aiuti);
}

/**
 * fine_giornata con le statistiche di una tabella vuota, come dopo un grosso inserimento o il
 * ripristino di un backup: prima della 0062 Postgres rileggeva tutti i movimenti per ogni
 * appuntamento (400-600 ms). Le statistiche finte valgono solo in questa transazione, annullata.
 */
function fineGiornataSenzaStatistiche({ dati, query, come, verifica }) {
  const finte = `update pg_class set reltuples = -1, relpages = 0
where oid in ('private.movimenti_carta'::regclass, 'public.appuntamenti'::regclass, 'public.premi'::regclass, 'public.carte'::regclass);
delete from pg_statistic
where starelid in ('private.movimenti_carta'::regclass, 'public.appuntamenti'::regclass, 'public.premi'::regclass, 'public.carte'::regclass);`;
  const copione = come(
    dati.proprietario,
    copioneTempi(`select public.fine_giornata(${OGGI} - 3)`),
  ).replace(/^begin;/, `begin;\n${finte}`);
  // Solo l'amministratore del server può toccare le statistiche.
  const annullato = copione.replace(/commit;\s*$/, 'rollback;\n');
  const tempo = misuraEntro(soglia(40), () =>
    mediana(tempiDa(query(annullato, ['-U', 'supabase_admin', '-d', 'postgres']))),
  );
  verifica(
    tempo.ok,
    `fine_giornata appena riempite le tabelle, senza statistiche, sotto i ${soglia(40)} ms`,
    tempo.dettaglio,
  );
}

function prestazioniConferma(aiuti) {
  const { dati, query, come, q, verifica } = aiuti;
  const [barbiere] = query(
    `insert into public.barbieri (nome, attivo) values ('Stress Conferma tempi', true) returning id;`,
  );
  // 200 clienti diversi tre giorni fa: il caso peggiore, una carta e un account per riga. Lanciata da
  // sola (STRESS_SOLO) la prova trova meno account liberi: se li crea.
  const liberi = `select id from public.profili
      where id not in (select cliente_id from public.appuntamenti where cliente_id is not null
                       and periodo && tstzrange(now() - interval '5 days', now() - interval '2 days'))`;
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'conferma-tempi-' || g || '@stress.test', '{"nome":"Stress"}', '{}', now(), now()
from generate_series(1, 200 - (select count(*)::int from (${liberi}) l)) g;`);
  const ids = query(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select p.id, ${q(barbiere)}, ${q(dati.servizi[0])}, tstzrange(t, t + interval '5 minutes', '[)')
from (select l.id, row_number() over (order by l.id) as n from (${liberi}) l order by l.id limit 200) p,
  lateral (select ((${OGGI} - 3)::timestamp + interval '5 hours' + p.n * interval '5 minutes')
           at time zone (select fuso_orario from public.impostazioni_salone) as t) x
returning id;`);
  const leggi = (limite, sql) =>
    misuraEntro(soglia(limite), () =>
      mediana(tempiDa(query(come(dati.proprietario, copioneTempi(sql))))),
    );
  const giornate = leggi(15, 'select public.giornate_da_confermare()');
  // Ogni misura conferma davvero e poi torna indietro.
  const tempoConferma = (limite, quanti) =>
    misuraEntro(soglia(limite), () =>
      mediana(
        tempiDa(
          query(
            Array.from({ length: 5 }, () =>
              come(
                dati.proprietario,
                copioneTempi(conferma(q, 3, ids.slice(0, quanti)).replace(/;$/, ''), {
                  volte: 1,
                  riscaldamento: 0,
                }),
              ).replace(/commit;\s*$/, 'rollback;\n'),
            ).join(''),
          ),
        ),
      ),
    );
  const sessanta = tempoConferma(150, 60);
  const duecento = tempoConferma(500, 200);
  query(`delete from public.appuntamenti where id = any (${elenco(q, ids.slice(60))});`);
  const giorno = leggi(25, `select public.fine_giornata(${OGGI} - 3)`);
  fineGiornataSenzaStatistiche(aiuti);
  for (const [nome, limite, tempo] of [
    ['giornate_da_confermare', 15, giornate],
    ['fine_giornata con 60 appuntamenti', 25, giorno],
    ['conferma_giornata con 60 appuntamenti', 150, sessanta],
    ['conferma_giornata con 200 appuntamenti', 500, duecento],
  ]) {
    verifica(
      ids.length === 200 && tempo.ok,
      `${nome} sotto i ${soglia(limite)} ms`,
      `${tempo.dettaglio}, ${ids.length} appuntamenti${ids.length === 200 ? '' : ' invece di 200: mancano clienti liberi'}`,
    );
  }
}

module.exports = { confermaSottoCarico, prestazioniConferma };
