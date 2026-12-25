// Prova di robustezza del collegamento di una scheda a un account (tappa 4, migrazione 0057),
// chiamata da scripts/stress-db.js. Ogni collegamento parte nello stesso istante di:
//
// - appuntamenti nuovi e appuntamenti fissi sulla stessa scheda;
// - un secondo collegamento, verso un altro account;
// - la conferma della giornata, i timbri a mano e gli spostamenti sulla scheda;
// - l'eliminazione dell'account che riceve, della scheda, e la pulizia notturna.
// Alla fine la storia è tutta da una parte sola: niente perso, niente doppio, nessuno stallo.
'use strict';

const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');
const { alVia, tra, righeErrore, nuovoAccount, invariantiFedelta } = require('./stress-fedelta');

const GIRI = 4;
const UUID = /^[0-9a-f-]{36}$/;
const OGGI = `(now() at time zone (select fuso_orario from public.impostazioni_salone))::date`;

/** Una scheda con `svolti` appuntamenti passati (e il loro timbro), ieri uno da confermare. */
function schedaPiena({ query, q }, barbieri, servizio, nome, svolti) {
  const [scheda] = query(
    `insert into public.clienti_senza_app (nome) values ('Stress ${nome}') returning id;`,
  );
  query(`insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo, stato)
select ${q(scheda)}, (array[${barbieri.map(q).join(',')}]::uuid[])[1 + g % ${barbieri.length}], ${q(servizio)}, tstzrange(t, t + interval '15 minutes', '[)'), 'svolto'
from generate_series(1, ${svolti}) g, lateral (select date_trunc('hour', now()) - make_interval(days => 20 + g) as t) x;`);
  const [ieri] =
    query(`insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select ${q(scheda)}, ${q(barbieri[0])}, ${q(servizio)}, tstzrange(t, t + interval '15 minutes', '[)')
from (select (${OGGI} - 1 + time '10:00') at time zone (select fuso_orario from public.impostazioni_salone) as t) x returning id;`);
  return { scheda, ieri };
}

function preparaBarbieri({ query, q }, nome, servizio) {
  return query(`begin;
insert into public.barbieri (nome, attivo) select 'Stress ${nome} ' || i, true from generate_series(1, 3) i returning id;
insert into public.barbieri_servizi (barbiere_id, servizio_id) select id, ${q(servizio)} from public.barbieri where nome like 'Stress ${nome} %';
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select id, g, '08:00', '20:00' from public.barbieri, generate_series(1, 7) g where nome like 'Stress ${nome} %';
commit;`).filter((r) => UUID.test(r));
}

// Rifiuti giusti: la scheda o l'account sono appena spariti, o sono cambiati sotto le mani.
const AMMESSI =
  /non trovat|appena cambiat|Solo il salone|Solo il proprietario|non ci sono abbastanza timbri|già piena|Hai già|exclusion constraint/i;

async function collegamentoInCorsa(aiuti) {
  const { dati, psql, query, come, q, verifica } = aiuti;
  const proprietario = dati.proprietario;
  const servizio = dati.servizi[0];
  const inattesi = [];
  const persi = [];
  let collegati = 0;
  for (let giro = 0; giro < GIRI; giro += 1) {
    const barbieri = preparaBarbieri(aiuti, `Collega ${giro}`, servizio);
    // Due casi per giro: con l'account che riceve che resta, e con quello che si elimina.
    const casi = [0, 1].map((i) => ({
      ...schedaPiena(aiuti, [barbieri[i]], servizio, `collega ${giro}-${i}`, 12),
      account: nuovoAccount(query, q, `collega-${giro}-${i}`),
      altro: nuovoAccount(query, q, `collega-altro-${giro}-${i}`),
      siElimina: i === 1,
    }));
    const via = tra(1300);
    const insieme = (sql) => psql(alVia(q, via) + sql);
    const risposte = await Promise.all(
      casi.flatMap(({ scheda, ieri, account, altro, siElimina }, i) => [
        ...[account, altro].map((c) =>
          insieme(
            come(
              proprietario,
              `select 'fatto:' || (public.salone_collega_cliente(${q(scheda)}, ${q(c)}))::text;`,
            ),
          ),
        ),
        ...[0, 1, 2].map((n) =>
          insieme(
            Array.from({ length: 4 }, (_, k) =>
              come(
                proprietario,
                `select public.salone_nuovo_appuntamento(null, ${q(scheda)}, null, ${q(servizio)}, ${q(barbieri[n])},
  (${OGGI} + ${3 + k + 5 * i} + time '09:00' + ${n} * interval '1 hour') at time zone (select fuso_orario from public.impostazioni_salone), true) \\g /dev/null`,
              ),
            ).join(''),
          ),
        ),
        insieme(
          come(
            proprietario,
            `select public.crea_serie(null, ${q(scheda)}, ${q(servizio)}, ${q(barbieri[2])},
  (${OGGI} + ${20 + i} + time '15:00') at time zone (select fuso_orario from public.impostazioni_salone), 1, ${OGGI} + 60) \\g /dev/null`,
          ),
        ),
        insieme(
          come(
            proprietario,
            `select public.conferma_giornata(${OGGI} - 1, array[${q(ieri)}]::uuid[], '{}') \\g /dev/null`,
          ),
        ),
        insieme(
          [3, -2, 5]
            .map((n) =>
              come(
                proprietario,
                `select public.salone_muovi_timbri(${q(scheda)}, ${n}, gen_random_uuid()) \\g /dev/null`,
              ),
            )
            .join(''),
        ),
        insieme(
          'select private.pulisci_clienti_senza_app() \\g /dev/null\nselect private.pulisci_fedelta() \\g /dev/null',
        ),
        ...(siElimina
          ? [insieme(come(account, 'select public.elimina_account() \\g /dev/null'))]
          : []),
      ]),
    );
    collegati += risposte.filter(({ out }) => out.includes('fatto:')).length;
    inattesi.push(
      ...righeErrore(risposte).filter(
        (e) => !AMMESSI.test(e) && !/current transaction is aborted/.test(e),
      ),
    );
    for (const { scheda, account, altro, siElimina } of casi) {
      // "La scheda è appena cambiata: riprova": un appuntamento con un barbiere nuovo è entrato tra
      // la lettura e i lock. Il proprietario riprova, e adesso deve riuscire.
      const [rimasta] = query(`select id from public.clienti_senza_app where id = ${q(scheda)}`);
      if (rimasta) {
        query(
          come(
            proprietario,
            `select public.salone_collega_cliente(${q(scheda)}, ${q(altro)}) \\g /dev/null`,
          ),
        );
        collegati += 1;
      }
      const persone = [scheda, account, altro].map(q).join(',');
      const [svolti, carte, schede] = query(`
select count(*) from public.appuntamenti where stato = 'svolto' and (cliente_id in (${persone}) or cliente_senza_app_id in (${persone}))
union all select count(distinct coalesce(cliente_id, cliente_senza_app_id)) from public.appuntamenti
  where cliente_id in (${persone}) or cliente_senza_app_id in (${persone})
union all select count(*) from public.clienti_senza_app where id = ${q(scheda)}`).map(Number);
      // Collegata all'account che poi si elimina, la storia se ne va con lui: è il suo diritto.
      const andata = siElimina && svolti === 0;
      if (schede !== 0 || (!andata && (svolti < 12 || carte !== 1)))
        persi.push(`giro ${giro}: svolti ${svolti}, persone ${carte}, schede rimaste ${schede}`);
    }
    query(
      `delete from private.account_eliminati where id in (${casi.map((c) => q(c.account)).join(',')});`,
    );
  }
  query(
    `delete from public.serie_appuntamenti where barbiere_id in (select id from public.barbieri where nome like 'Stress Collega %');`,
  );
  verifica(
    inattesi.length === 0,
    'collegamento contro appuntamenti nuovi, fissi, conferme, timbri, un altro collegamento ed eliminazioni: solo rifiuti previsti',
    inattesi.slice(0, 3).join(' | '),
  );
  verifica(
    persi.length === 0 && collegati === GIRI * 2,
    'di due collegamenti insieme ne riesce uno, e la storia resta tutta da una parte',
    persi.slice(0, 3).join(' | ') || `collegati ${collegati} su ${GIRI * 2}`,
  );
  invariantiFedelta(aiuti, 'dopo i collegamenti');

  // Chi viene collegato i suoi appuntamenti li conosce già: nessun messaggio di conferma. Poi quelli
  // futuri si tolgono: le invarianti finali parlano di chi prenota da solo, che ne ha uno per
  // servizio e riceve la conferma.
  const barbieriProva = `(select id from public.barbieri where nome like 'Stress Collega %')`;
  const futuri = `from public.appuntamenti a where a.barbiere_id in ${barbieriProva}
  and a.stato = 'prenotato' and lower(a.periodo) > now()`;
  const [arrivati, falsi] = query(`select count(*) ${futuri} and a.cliente_id is not null
union all select count(*) ${futuri} and exists (
  select 1 from private.coda_notifiche c where c.appuntamento_id = a.id and c.tipo = 'confermata')`).map(
    Number,
  );
  verifica(
    arrivati > 0 && falsi === 0,
    'gli appuntamenti futuri passano al cliente collegato senza messaggi di conferma falsi',
    `passati ${arrivati}, conferme false ${falsi}`,
  );
  query(`delete ${futuri};`);
}

function prestazioniCollegamento(aiuti) {
  const { dati, query, come, q, verifica } = aiuti;
  const barbieri = preparaBarbieri(aiuti, 'Collega tempi', dati.servizi[0]);
  const { scheda } = schedaPiena(aiuti, barbieri, dati.servizi[0], 'collega tempi', 200);
  const account = nuovoAccount(query, q, 'collega-tempi');
  const tempo = misuraEntro(soglia(300), () =>
    mediana(
      tempiDa(
        query(
          Array.from({ length: 3 }, () =>
            come(
              dati.proprietario,
              copioneTempi(`select public.salone_collega_cliente(${q(scheda)}, ${q(account)})`, {
                volte: 1,
                riscaldamento: 0,
              }),
            ).replace(/commit;\s*$/, 'rollback;\n'),
          ).join(''),
        ),
      ),
    ),
  );
  verifica(
    tempo.ok,
    `salone_collega_cliente con 200 appuntamenti sotto i ${soglia(300)} ms`,
    tempo.dettaglio,
  );
}

module.exports = { collegamentoInCorsa, prestazioniCollegamento };
