// Prova di robustezza di servizi e prezzi dal gestionale (migrazione 0041), lanciata da
// scripts/stress-db.js.
//
// 1. Servizio spento contro prenotazioni: a ogni giro il proprietario spegne un servizio (senza
//    conferma) nello stesso istante in cui tre clienti lo prenotano. O lo spegnimento si ferma
//    chiedendo conferma (tocca_appuntamenti) o nessuna prenotazione entra: mai un servizio spento
//    senza che il proprietario abbia visto gli appuntamenti futuri. Nei giri pari parte prima il
//    proprietario, nei dispari i clienti, così si provano tutte e due le strade della corsa.
// 2. Barbiere tolto contro prenotazioni: lo stesso togliendo il servizio al barbiere.
// 3. Nome doppio in parallelo: dieci sessioni creano insieme lo stesso servizio con maiuscole e
//    spazi diversi: ne nasce uno solo, le altre ricevono nome_doppio.
// 4. Riordini in parallelo: otto sessioni riordinano tutti i servizi mentre un'altra ne aggiunge
//    uno. Nessuno stallo, solo elenco_cambiato come errore, nessun ordine ripetuto alla fine.
// Tutti: nessuno stallo (40P01) e solo errori previsti.
'use strict';

const { randomUUID } = require('node:crypto');

const GIRI = 10;
const fuso = '(select fuso_orario from public.impostazioni_salone)';

const alVia = (q, ms) => {
  const via = new Date(Date.now() + ms).toISOString();
  return `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
};

function creaAccount(query, q, email) {
  const id = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${q(email)}, now(), '{"nome":"Stress"}', '{}', now(), now());`);
  return id;
}

/** Un barbiere e un servizio solo suoi, aperto 9–19 tutti i giorni. */
function preparaGiro(query, q, nome) {
  const [servizio] = query(
    `insert into public.servizi (nome, durata_minuti, prezzo_centesimi) values (${q(nome)}, 30, 1500) returning id;`,
  );
  const [barbiere] = query(
    `insert into public.barbieri (nome, attivo) values (${q(nome)}, true) returning id;`,
  );
  query(`
insert into public.barbieri_servizi (barbiere_id, servizio_id) values (${q(barbiere)}, ${q(servizio)});
delete from public.orari_settimanali where barbiere_id = ${q(barbiere)};
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select ${q(barbiere)}, g, '09:00', '19:00' from generate_series(1, 7) g;`);
  return { servizio, barbiere };
}

function togliGiro(query, q, { servizio, barbiere }) {
  query(`
delete from public.appuntamenti where servizio_id = ${q(servizio)};
delete from public.barbieri where id = ${q(barbiere)};
delete from public.servizi where id = ${q(servizio)};`);
}

function registraInattesi(conta, esiti, previsti, inattesi) {
  for (const [errore, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n')))) {
    if (!previsti.test(errore)) inattesi[errore] = (inattesi[errore] ?? 0) + n;
  }
}

/** Scenari 1 e 2: `togli` vero toglie il barbiere, falso spegne il servizio. */
async function controPrenotazioni({ psql, query, come, q, verifica, conta, dati }, togli) {
  const cosa = togli ? 'barbiere tolto' : 'servizio spento';
  let riusciti = 0;
  let fermati = 0;
  let violazioni = 0;
  const inattesi = {};
  for (let giro = 0; giro < GIRI; giro += 1) {
    const g = preparaGiro(query, q, `Stress Servizi ${togli ? 'T' : 'S'}${giro}`);
    try {
      const clienti = [0, 1, 2].map((i) =>
        creaAccount(query, q, `servizi-${togli ? 't' : 's'}${giro}-${i}@stress.test`),
      );
      const attesa = alVia(q, 1200);
      const primoProprietario = giro % 2 === 0;
      const prima = 'select pg_sleep(0.03) \\g /dev/null\n';
      const tieni = 'select pg_sleep(0.15) \\g /dev/null\n';
      const barbieri = togli ? '[]' : JSON.stringify([{ id: g.barbiere }]);
      const esiti = await Promise.all([
        psql(
          attesa +
            (primoProprietario ? '' : prima) +
            come(
              dati.proprietario,
              `select public.salva_servizio(${q(g.servizio)}, ${q(`Stress Servizi ${togli ? 'T' : 'S'}${giro}`)}, '', 30, 1500, ${togli ? 'true' : 'false'}, ${q(barbieri)}::jsonb) \\g /dev/null
${primoProprietario ? tieni : ''}`,
            ),
        ),
        ...clienti.map((cliente, i) =>
          psql(
            attesa +
              (primoProprietario ? prima : '') +
              come(
                cliente,
                `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(g.barbiere)}, ${q(g.servizio)}, tstzrange((((current_date + ${3 + giro})::timestamp + make_time(${10 + i}, 0, 0)) at time zone ${fuso}), null, '[)'));
${primoProprietario ? '' : tieni}`,
              ),
          ),
        ),
      ]);
      registraInattesi(
        conta,
        esiti,
        /appuntament[io] futur[io]|non fa questo servizio|Servizio inesistente/,
        inattesi,
      );
      const fermato = /appuntament[io] futur[io]/.test(esiti[0].err);
      const [cambiato, futuri] = query(`
select (case when ${togli ? 'true' : 'false'}
             then not exists (select 1 from public.barbieri_servizi where servizio_id = s.id)
             else not s.attivo end)::text,
       (select count(*) from public.appuntamenti a
        where a.servizio_id = s.id and a.stato = 'prenotato' and lower(a.periodo) > now())::text
from public.servizi s where s.id = ${q(g.servizio)};`)[0].split('|');
      if (fermato) fermati += 1;
      if (cambiato === 'true') riusciti += 1;
      // Riuscito senza conferma = il proprietario non ha lasciato indietro nessun appuntamento.
      if (cambiato === 'true' && Number(futuri) > 0) violazioni += 1;
      // Fermato = c'era almeno un appuntamento, e il servizio non è cambiato.
      if (fermato && (cambiato === 'true' || Number(futuri) === 0)) violazioni += 1;
      query(`delete from auth.users where id in (${clienti.map(q).join(',')});`);
    } finally {
      togliGiro(query, q, g);
    }
  }
  console.log(
    `     ${cosa}, ${GIRI} giri: ${riusciti} riusciti prima delle prenotazioni, ${fermati} fermati per conferma`,
  );
  verifica(
    violazioni === 0 && riusciti + fermati === GIRI && riusciti > 0 && fermati > 0,
    `${cosa} contro prenotazioni: mai un appuntamento futuro lasciato senza conferma, in tutte e due le strade della corsa`,
    `${violazioni} violazioni, ${riusciti} riusciti, ${fermati} fermati`,
  );
  verifica(
    Object.keys(inattesi).length === 0,
    `${cosa} contro prenotazioni: solo errori previsti, nessuno stallo`,
    JSON.stringify(inattesi),
  );
}

async function nomeDoppio({ psql, query, come, q, verifica, conta, dati }) {
  const attesa = alVia(q, 1500);
  const nomi = Array.from({ length: 10 }, (_, i) =>
    i % 2 ? `  stress   doppio ${'\t'}` : 'Stress Doppio',
  );
  const esiti = await Promise.all(
    nomi.map((nome) =>
      psql(
        attesa +
          come(
            dati.proprietario,
            `select public.salva_servizio(null, ${q(nome)}, '', 30, 1000, true, '[]') \\g /dev/null`,
          ),
      ),
    ),
  );
  const [nati] = query(`select count(*) from public.servizi where lower(nome) = 'stress doppio'`);
  const doppi = esiti.filter((e) => /già un servizio con questo nome/.test(e.err)).length;
  const inattesi = {};
  registraInattesi(conta, esiti, /già un servizio con questo nome/, inattesi);
  query(`delete from public.servizi where lower(nome) = 'stress doppio';`);
  verifica(
    Number(nati) === 1 && doppi === 9 && Object.keys(inattesi).length === 0,
    'stesso nome da dieci sessioni insieme: ne nasce uno solo, gli altri sanno perché',
    `creati ${nati}, nome_doppio ${doppi}, altri ${JSON.stringify(inattesi)}`,
  );
}

async function riordiniInParallelo({ psql, query, come, q, verifica, conta, dati }) {
  const prima = query(`select id || '|' || ordine from public.servizi`);
  // Si rilegge l'elenco a ogni giro: il servizio aggiunto nel giro prima ne fa parte.
  const mescola = (ids) =>
    ids
      .map((id) => [Math.random(), id])
      .sort((a, b) => a[0] - b[0])
      .map(([, id]) => id);
  try {
    const esiti = [];
    for (let giro = 0; giro < 5; giro += 1) {
      const ids = query('select id from public.servizi');
      const attesa = alVia(q, 800);
      const sessioni = Array.from({ length: 8 }, () =>
        psql(
          attesa +
            come(
              dati.proprietario,
              `select public.riordina_servizi(array[${mescola(ids).map(q).join(',')}]::uuid[]) \\g /dev/null`,
            ),
        ),
      );
      sessioni.push(
        psql(
          attesa +
            come(
              dati.proprietario,
              `select public.salva_servizio(null, ${q(`Stress Riordino ${giro}`)}, '', 30, 1000, true, '[]') \\g /dev/null`,
            ),
        ),
      );
      esiti.push(...(await Promise.all(sessioni)));
    }
    const inattesi = {};
    registraInattesi(conta, esiti, /L'elenco è cambiato/, inattesi);
    const [ripetuti] = query(
      `select count(*) from (select ordine from public.servizi group by ordine having count(*) > 1) x`,
    );
    verifica(
      Object.keys(inattesi).length === 0 && Number(ripetuti) === 0,
      'riordini in parallelo con un servizio aggiunto: solo elenco_cambiato, nessuno stallo, nessun ordine ripetuto',
      `ordini ripetuti ${ripetuti}, altri ${JSON.stringify(inattesi)}`,
    );
  } finally {
    query(`delete from public.servizi where nome like 'Stress Riordino %';
update public.servizi s set ordine = v.ordine
from (values ${prima.map((r) => `(${q(r.split('|')[0])}::uuid, ${Number(r.split('|')[1])})`).join(',')}) v (id, ordine)
where s.id = v.id;`);
  }
}

async function serviziSottoCarico(aiuti) {
  await controPrenotazioni(aiuti, false);
  await controPrenotazioni(aiuti, true);
  await nomeDoppio(aiuti);
  await riordiniInParallelo(aiuti);
}

module.exports = { serviziSottoCarico };
