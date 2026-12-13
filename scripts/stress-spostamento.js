// Scenari della prova di robustezza per lo spostamento e la disdetta (migrazione 0021),
// chiamati da scripts/stress-db.js. Usano i clienti 70–100, che nessun altro scenario tocca.
//
// - Lo stesso appuntamento spostato da 20 sessioni insieme: uno solo passa.
// - Spostamento contro disdetta dello stesso appuntamento: mai tutti e due, mai nessun attivo
//   per sbaglio.
// - Dieci clienti spostano verso lo stesso orario: uno solo lo prende, gli altri tengono il loro.
// - Spostamenti e disdette mentre il cliente elimina l'account: mai 40P01, nessun orfano.
// - Due clienti che si scambiano l'orario nello stesso istante: mai 40P01, mai sovrapposizioni.
// - Prenotazioni in parallelo al confine del limite contro gli abusi: mai oltre il limite.
// Ovunque: mai uno stallo (40P01) e mai due appuntamenti attivi collegati da sostituisce_id.
'use strict';

// Giorni dopo quelli delle altre prove (che arrivano a 37 giorni da oggi), dentro i 60 prenotabili.
// Ogni scenario ha i suoi barbieri, giorni o ore, così non si pestano i piedi a vicenda:
// 1 barbiere A, giorno G; 2 barbiere B, G–G+3; 3 barbiere C, G+4; 5 barbiere D, G;
// 6 tutti, G+7–G+11 alle 15 e alle 17; 4 A, B, C, G+12–G+16.
const GIORNO = 38;

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

// Un giorno lavorativo dei barbieri "Stress" (martedì–sabato) almeno `dopo` giorni avanti, nel
// fuso del salone, e un istante a quell'ora locale.
function istante(query, q, dopo, ore, minuti = 0) {
  return query(`
select ((g + make_time(${ore}, ${minuti}, 0)) at time zone i.fuso_orario)
from public.impostazioni_salone i,
     lateral (select ((now() at time zone i.fuso_orario)::date + n)::timestamp as g
              from generate_series(${dopo}, ${dopo} + 7) n
              where extract(isodow from (now() at time zone i.fuso_orario)::date + n) between 2 and 6
              order by n limit 1) x`)[0];
}

async function spostamentiInParallelo({ dati, psql, query, come, q, verifica }) {
  const clienti = dati.clienti.slice(70, 101);
  const [a, b, c, d] = dati.barbieri;
  const [s15, s30] = dati.servizi;
  const errori = [];
  const raccogli = (esiti) => {
    for (const e of esiti) errori.push(...e.err.split('\n').filter((r) => /ERROR/.test(r)));
    return esiti;
  };
  const prenota = (cliente, barbiere, servizio, inizio) =>
    query(
      come(
        cliente,
        `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbiere)}, ${q(servizio)}, tstzrange(${q(inizio)}, null, '[)')) returning id;`,
      ),
    )[0];
  const sposta = (cliente, id, inizio, barbiere = null) =>
    `select public.sposta_appuntamento(${q(id)}, ${q(inizio)}${barbiere ? `, ${q(barbiere)}` : ''});`;

  // 1. Lo stesso appuntamento da 20 sessioni, ognuna verso un orario diverso.
  const primo = clienti[0];
  const originale = prenota(primo, a, s15, istante(query, q, GIORNO, 9));
  let via = new Date(Date.now() + 2000).toISOString();
  const stesso = raccogli(
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        psql(
          alVia(q, via) +
            come(
              primo,
              sposta(primo, originale, istante(query, q, GIORNO, 10 + (i % 3), (i % 4) * 15)),
            ),
        ),
      ),
    ),
  );
  const riusciti = stesso.filter((e) => !/ERROR/.test(e.err)).length;
  const attiviPrimo = Number(
    query(
      `select count(*) from public.appuntamenti where cliente_id = ${q(primo)} and stato = 'prenotato'`,
    )[0],
  );
  verifica(
    riusciti === 1 && attiviPrimo === 1,
    'lo stesso appuntamento spostato da 20 sessioni insieme: uno solo passa',
    `riusciti ${riusciti}, attivi ${attiviPrimo}`,
  );

  // 2. Spostamento contro disdetta, 10 volte con clienti diversi.
  let entrambi = 0;
  for (let giro = 0; giro < 10; giro += 1) {
    const cliente = clienti[1 + giro];
    const giorno = GIORNO + Math.floor(giro / 4);
    const id = prenota(cliente, b, s30, istante(query, q, giorno, 9 + (giro % 4)));
    via = new Date(Date.now() + 800).toISOString();
    raccogli(
      await Promise.all([
        psql(
          alVia(q, via) +
            come(cliente, sposta(cliente, id, istante(query, q, giorno, 15 + (giro % 4)))),
        ),
        psql(alVia(q, via) + come(cliente, `select public.annulla_appuntamento(${q(id)});`)),
      ]),
    );
    const [attivi, vecchio] = query(`
select count(*) filter (where stato = 'prenotato'),
       max(motivo_annullamento::text) filter (where id = ${q(id)})
from public.appuntamenti where cliente_id = ${q(cliente)};`)[0].split('|');
    // Vince lo spostamento (un attivo, il vecchio "spostato") o la disdetta (nessun attivo).
    const coerente =
      (attivi === '1' && vecchio === 'spostato') ||
      (attivi === '0' && vecchio === 'disdetta_cliente');
    if (!coerente) entrambi += 1;
  }
  verifica(
    entrambi === 0,
    'spostamento e disdetta insieme: vince uno solo, mai tutti e due',
    `incoerenti ${entrambi}`,
  );

  // 3. Dieci clienti spostano verso lo stesso orario dello stesso barbiere.
  const conteso = istante(query, q, GIORNO + 4, 11);
  const contendenti = clienti.slice(11, 21);
  // Ognuno parte da un suo orario di 30 minuti, lontano da quello conteso.
  const partenze = [
    [9, 0],
    [9, 30],
    [10, 0],
    [10, 30],
    [12, 0],
    [12, 30],
    [15, 0],
    [15, 30],
    [16, 0],
    [16, 30],
  ];
  const loro = contendenti.map((cliente, i) =>
    prenota(cliente, c, s30, istante(query, q, GIORNO + 4, ...partenze[i])),
  );
  via = new Date(Date.now() + 1500).toISOString();
  raccogli(
    await Promise.all(
      contendenti.map((cliente, i) =>
        psql(alVia(q, via) + come(cliente, sposta(cliente, loro[i], conteso))),
      ),
    ),
  );
  const [presi, tenuti] = query(`
select count(*) filter (where lower(periodo) = ${q(conteso)}::timestamptz),
       count(*) filter (where id in (${loro.map(q).join(',')}))
from public.appuntamenti
where cliente_id in (${contendenti.map(q).join(',')}) and stato = 'prenotato';`)[0]
    .split('|')
    .map(Number);
  verifica(
    presi === 1 && tenuti === 9,
    'dieci clienti spostano verso lo stesso orario: uno lo prende, gli altri tengono il loro',
    `presi ${presi}, vecchi ancora attivi ${tenuti}`,
  );

  // 4. Spostamenti e disdette mentre il cliente elimina l'account.
  for (let giro = 0; giro < 5; giro += 1) {
    const cliente = clienti[21 + giro];
    const ids = [0, 1, 2].map((k) =>
      prenota(
        cliente,
        dati.barbieri[k],
        dati.servizi[k],
        istante(query, q, GIORNO + 12 + giro, 9 + k),
      ),
    );
    via = new Date(Date.now() + 1000).toISOString();
    raccogli(
      await Promise.all([
        psql(
          alVia(q, via) +
            come(cliente, sposta(cliente, ids[0], istante(query, q, GIORNO + 12 + giro, 16))),
        ),
        psql(
          alVia(q, via) +
            come(cliente, sposta(cliente, ids[1], istante(query, q, GIORNO + 12 + giro, 17))),
        ),
        psql(alVia(q, via) + come(cliente, `select public.annulla_appuntamento(${q(ids[2])});`)),
        psql(
          alVia(q, via) +
            come(
              cliente,
              `select pg_sleep(random() * 0.02) \\g /dev/null\nselect public.elimina_account() \\g /dev/null`,
            ),
        ),
      ]),
    );
  }
  const orfani = Number(
    query(`select count(*) from public.appuntamenti
where cliente_id is null and cliente_senza_app_id is null and stato = 'prenotato' and lower(periodo) > now()
  and barbiere_id in (${dati.barbieri.map(q).join(',')})`)[0],
  );
  verifica(
    orfani === 0,
    "spostamenti e disdette durante l'eliminazione dell'account: nessun appuntamento resta senza cliente",
    `orfani ${orfani}`,
  );

  // 5. Due clienti si scambiano l'orario nello stesso istante, 5 volte. Ognuno vuole l'orario
  // ancora occupato dall'altro: tutti e due ricevono 23P01 e tengono il proprio (lo scambio non
  // si fa in un colpo solo), senza stalli.
  let scambiStrani = 0;
  for (let giro = 0; giro < 5; giro += 1) {
    const [x, y] = [clienti[26 + (giro % 2) * 2], clienti[27 + (giro % 2) * 2]];
    query(`update public.appuntamenti set stato = 'annullato'
where cliente_id in (${q(x)}, ${q(y)}) and stato = 'prenotato';`);
    const ora = [9, 10, 11, 12, 15][giro];
    const t1 = istante(query, q, GIORNO, ora);
    const t2 = istante(query, q, GIORNO, ora, 15);
    const ax = prenota(x, d, s15, t1);
    const ay = prenota(y, d, s15, t2);
    via = new Date(Date.now() + 800).toISOString();
    raccogli(
      await Promise.all([
        psql(alVia(q, via) + come(x, sposta(x, ax, t2))),
        psql(alVia(q, via) + come(y, sposta(y, ay, t1))),
      ]),
    );
    const tenuti = Number(
      query(`select count(*) from public.appuntamenti
where id in (${q(ax)}, ${q(ay)}) and stato = 'prenotato'`)[0],
    );
    if (tenuti !== 2) scambiStrani += 1;
  }
  verifica(
    scambiStrani === 0,
    "due clienti si scambiano l'orario insieme: ognuno tiene il suo",
    `giri diversi ${scambiStrani}`,
  );

  // 6. Al confine del limite contro gli abusi: limite 3, dieci prenotazioni insieme su quattro
  // servizi diversi (la regola "uno per servizio" da sola ne lascerebbe passare quattro).
  const vecchioLimite = query(
    'select max_modifiche_giornaliere from public.impostazioni_salone',
  )[0];
  query('update public.impostazioni_salone set max_modifiche_giornaliere = 3;');
  const avido = clienti[30];
  via = new Date(Date.now() + 1500).toISOString();
  try {
    raccogli(
      await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          psql(
            alVia(q, via) +
              come(
                avido,
                `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(dati.barbieri[i % 3])}, ${q(dati.servizi[i % 4])}, tstzrange(${q(istante(query, q, GIORNO + 7 + (i % 5), 15 + Math.floor(i / 5) * 2))}, null, '[)'));`,
              ),
          ),
        ),
      ),
    );
  } finally {
    query(
      `update public.impostazioni_salone set max_modifiche_giornaliere = ${Number(vecchioLimite)};`,
    );
  }
  const fatte = Number(
    query(`select count(*) from public.appuntamenti where cliente_id = ${q(avido)}`)[0],
  );
  verifica(
    fatte >= 1 && fatte <= 3,
    'dieci prenotazioni insieme con il limite a 3: mai più di 3',
    `prenotate ${fatte}`,
  );

  // Ovunque: niente stalli, solo i rifiuti previsti.
  const stalli = errori.filter((e) => /deadlock|40P01/.test(e));
  const inattesi = errori.filter(
    (e) =>
      !/violates exclusion constraint|non si può più (spostare|disdire)|appena cambiato|Appuntamento non trovato|troppe modifiche|Hai già un appuntamento|Accesso richiesto|Account non trovato|is not present in table "profili"|violates foreign key/.test(
        e,
      ),
  );
  for (const e of [...new Set(inattesi.map((r) => r.trim()))].slice(0, 5))
    console.log(`       ${e}`);
  verifica(
    stalli.length === 0,
    'spostamenti e disdette in parallelo: nessuno stallo (40P01)',
    `stalli ${stalli.length}`,
  );
  verifica(
    inattesi.length === 0,
    'spostamenti e disdette in parallelo: solo i rifiuti previsti',
    `inattesi ${inattesi.length}`,
  );
}

module.exports = { spostamentiInParallelo };
