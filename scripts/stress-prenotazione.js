// Prova di robustezza degli orari liberi (migrazione 0020), lanciata da scripts/stress-db.js.
//
// - Equivalenza: con impostazioni, fasce, periodi di orario sovrapposti, chiusure, durate per
//   barbiere (0040, quindi anche la regola dei buchi) e appuntamenti casuali (fusi diversi, passi strani, giorni del cambio dell'ora, fasce fino a mezzanotte), ogni orario che orari_liberi
//   mostra si prenota e ogni orario che non mostra è rifiutato. Ogni caso gira in una transazione
//   annullata, con un tentativo di prenotazione ogni 5 minuti per ogni barbiere.
// - Sotto carico: 30 clienti leggono gli orari e prenotano lo stesso giorno insieme; chi perde
//   riceve 23P01 e gli orari letti dopo non si sovrappongono mai a un appuntamento confermato.
// - Prestazioni: "Chiunque" con 6 barbieri e 14 giorni sotto i 150 ms, primi_posti_liberi senza
//   nessun posto libero sotto i 300 ms (60 giorni) e sotto 1 s (365 giorni), sopra lo storico di
//   20.000 appuntamenti. Mediane con riscaldamento; in CI soglie doppie (scripts/stress-tempi.js).
// Opzioni: STRESS_EQUIVALENZE (casi casuali, default 30).
'use strict';

const { randomUUID } = require('node:crypto');

const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const EQUIVALENZE = Number(process.env.STRESS_EQUIVALENZE ?? 30);

const FUSI = [
  'Europe/Rome',
  'Europe/Rome',
  'America/New_York',
  'Asia/Kolkata', // +5:30, senza ora legale
  'Australia/Lord_Howe', // l'ora legale sposta di 30 minuti
  'America/Santiago', // il cambio dell'ora avviene a mezzanotte
];

const caso = (lista) => lista[Math.floor(Math.random() * lista.length)];
const intero = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const hhmm = (minuti) =>
  `${String(Math.floor(minuti / 60)).padStart(2, '0')}:${String(minuti % 60).padStart(2, '0')}`;

/**
 * Da 0 a 3 fasce che non si sovrappongono in un giorno, a volte fino a mezzanotte, con minuti
 * storti o attaccate (una finisce dove comincia la successiva: un servizio non le scavalca).
 */
function fasceCasuali(notte) {
  if (notte) return [[0, 360]];
  const n = caso([0, 1, 2, 2, 2, 3]);
  const risoluzione = caso([5, 5, 15, 1]);
  const tagli = new Set();
  while (tagli.size < n * 2) tagli.add(Math.round(intero(0, 1440) / risoluzione) * risoluzione);
  const ordinati = [...tagli].sort((a, b) => a - b);
  const fasce = [];
  for (let i = 0; i < ordinati.length; i += 2) {
    if (ordinati[i + 1] > ordinati[i]) fasce.push([ordinati[i], Math.min(1440, ordinati[i + 1])]);
  }
  for (let i = 1; i < fasce.length; i++) {
    if (Math.random() < 0.3) fasce[i][0] = fasce[i - 1][1];
  }
  return fasce.filter(([da, a]) => a > da);
}

const FUNZIONE_EQUIVALENZA = `
create function pg_temp.equivalenza(servizio uuid, dal date, giorni int, fuso text)
returns text language plpgsql as $f$
declare
  mostrati jsonb;
  b uuid;
  t timestamptz;
  mostrato boolean;
  accettato boolean;
  casi int := 0;
  n_mostrati int := 0;
  diversi int := 0;
  inattesi int := 0;
  esempio text := '';
begin
  select coalesce(jsonb_object_agg(o.barbiere_id::text || '@' || extract(epoch from o.inizio)::bigint, true), '{}')
  into mostrati from public.orari_liberi(servizio, null, dal, giorni) o;
  for b in select bs.barbiere_id from public.barbieri_servizi bs where bs.servizio_id = servizio loop
    for t in select generate_series(dal::timestamp at time zone fuso,
                                    (dal + giorni)::timestamp at time zone fuso - interval '1 minute',
                                    interval '5 minutes') loop
      casi := casi + 1;
      mostrato := mostrati ? (b::text || '@' || extract(epoch from t)::bigint);
      if mostrato then n_mostrati := n_mostrati + 1; end if;
      begin
        insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
        values (b, servizio, tstzrange(t, null, '[)'));
        raise exception using errcode = 'P0002', message = 'annulla';
      exception when others then
        accettato := (sqlstate = 'P0002');
        if sqlstate not in ('P0002', 'P0001', '23P01') then
          inattesi := inattesi + 1;
          esempio := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      if mostrato <> accettato then
        diversi := diversi + 1;
        esempio := format('%s alle %s locali: mostrato=%s accettato=%s', b, t at time zone fuso, mostrato, accettato);
      end if;
    end loop;
  end loop;
  return format('%s|%s|%s|%s|%s', casi, n_mostrati, diversi, inattesi, esempio);
end;
$f$;
grant execute on function pg_temp.equivalenza(uuid, date, int, text) to authenticated;
`;

async function equivalenza({ dati, query, q, verifica }) {
  const attivi = dati.barbieri.slice(0, 4);
  const tutti = dati.barbieri;
  const servizi = dati.servizi.slice(0, 4);
  let casi = 0;
  let mostrati = 0;
  let diversi = 0;
  let inattesi = 0;
  let giorniDelCambio = 0;
  const esempi = [];
  for (let n = 0; n < EQUIVALENZE; n += 1) {
    const fuso = caso(FUSI);
    const passo = caso([5, 10, 15, 15, 20, 30, 60]);
    const giorniPrenotabili = caso([1, 2, 7, 60, 60, 365]);
    // Il preavviso è sempre minore dei giorni prenotabili (vincolo preavviso_entro_giorni_prenotabili).
    const preavviso = caso(
      [0, 30, 30, 45, 600, 1439, 1500].filter((m) => m < giorniPrenotabili * 1440),
    );
    // Il giorno da provare: oggi, domani, uno a caso, oppure un giorno del cambio dell'ora.
    const cambi = query(`
select d::date from generate_series((now() at time zone ${q(fuso)})::date, (now() at time zone ${q(fuso)})::date + 364, interval '1 day') d
where ((d at time zone ${q(fuso)}) - (d at time zone 'UTC'))
   <> (((d + interval '1 day') at time zone ${q(fuso)}) - ((d + interval '1 day') at time zone 'UTC'))`);
    const sceltaCambio = cambi.length > 0 && Math.random() < 0.4;
    const giorno = sceltaCambio
      ? caso(cambi)
      : query(`select (now() at time zone ${q(fuso)})::date + ${caso([0, 1, intero(0, 70)])}`)[0];
    if (sceltaCambio) giorniDelCambio += 1;
    const isodow = Number(query(`select extract(isodow from ${q(giorno)}::date)`)[0]);
    const cliente = dati.clienti[intero(0, 39)];
    const servizio = caso(servizi);

    let sql = `begin;
${FUNZIONE_EQUIVALENZA}
update public.impostazioni_salone set fuso_orario = ${q(fuso)}, passo_minuti = ${passo},
  minuti_preavviso = ${preavviso}, giorni_prenotabili = ${sceltaCambio ? 365 : giorniPrenotabili};
delete from public.orari_settimanali where barbiere_id in (${tutti.map(q).join(',')});
delete from public.periodi_orario where barbiere_id in (${tutti.map(q).join(',')});
delete from public.chiusure where barbiere_id in (${tutti.map(q).join(',')}) or barbiere_id is null;
-- Il cliente non ha appuntamenti futuri per questo servizio (gia_prenotato è una regola sul
-- cliente, R-02, provata a parte); può averne per altri servizi.
delete from public.appuntamenti where cliente_id = ${q(cliente)} and servizio_id = ${q(servizio)};
-- Durata per barbiere (0040): metà dei collegamenti con una durata propria, anche strana, così
-- cambiano sia le fini sia il servizio più breve di ogni barbiere (la regola dei buchi).
update public.barbieri_servizi
set durata_minuti = (array[null, null, null, 5, 10, 20, 25, 45, 50, 90, 125])[1 + floor(random() * 11)::int]
where barbiere_id in (${tutti.map(q).join(',')});
`;
    for (const barbiere of tutti) {
      for (let g = 1; g <= 7; g += 1) {
        const notte = sceltaCambio && g === isodow && Math.random() < 0.7;
        for (const [da, a] of fasceCasuali(notte)) {
          sql += `insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine) values (${q(barbiere)}, ${g}, ${q(hhmm(da))}, ${q(hhmm(a))});\n`;
        }
      }
    }
    // Periodi di orario casuali (0026): da 0 a 4, di barbieri a caso, lunghi da 1 giorno a un
    // anno, quasi sempre sopra il giorno provato, a volte annidati, a volte della stessa
    // lunghezza (vince il più recente: creato_il diversi o uguali), con una settimana tipo casuale
    // in cui i giorni senza fasce sono di riposo.
    for (let p = 0; p < caso([0, 1, 1, 2, 3, 4]); p += 1) {
      const lunghezza = caso([1, 1, 2, 7, 14, 31, 90, 366]);
      const inizio = Math.random() < 0.85 ? -intero(0, lunghezza - 1) : caso([1, -lunghezza]);
      const id = randomUUID();
      sql += `insert into public.periodi_orario (id, barbiere_id, validita, creato_il) values (${q(id)}, ${q(caso(tutti))}, daterange(${q(giorno)}::date + ${inizio}, ${q(giorno)}::date + ${inizio + lunghezza}), now() - interval '${caso([0, 0, 1, 2])} minutes');\n`;
      for (let g = 1; g <= 7; g += 1) {
        if (Math.random() < 0.2) continue;
        const notte = sceltaCambio && g === isodow && Math.random() < 0.5;
        for (const [da, a] of fasceCasuali(notte)) {
          sql += `insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine) select barbiere_id, id, ${g}, ${q(hhmm(da))}, ${q(hhmm(a))} from public.periodi_orario where id = ${q(id)};\n`;
        }
      }
    }
    // Chiusure casuali intorno al giorno, di un barbiere o di tutto il salone.
    for (let c = 0; c < intero(0, 3); c += 1) {
      const chi = Math.random() < 0.25 ? 'null' : q(caso(tutti));
      sql += `insert into public.chiusure (barbiere_id, periodo) select ${chi}, tstzrange(t, t + interval '${intero(15, 600)} minutes') from (select (${q(giorno)}::date::timestamp + interval '${intero(0, 1439)} minutes') at time zone ${q(fuso)} as t) x;\n`;
    }
    // Appuntamenti degli altri (dal salone) e del cliente stesso per altri servizi.
    for (let a = 0; a < intero(0, 12); a += 1) {
      const delCliente = Math.random() < 0.3;
      const altroServizio = caso(servizi.filter((s) => s !== servizio));
      const conChi = caso(attivi);
      sql += `do $a$ begin
insert into public.appuntamenti (cliente_id, cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select ${delCliente ? q(cliente) : 'null'}, ${delCliente ? 'null' : q(dati.bancoDi(conChi))}, ${q(conChi)}, ${q(delCliente ? altroServizio : caso(servizi))},
       tstzrange(t, t + interval '${caso([15, 30, 45, 60, 90])} minutes')
from (select (${q(giorno)}::date::timestamp + interval '${intero(0, 287) * 5} minutes') at time zone ${q(fuso)} as t) x;
exception when exclusion_violation then null; end $a$;\n`;
    }
    sql += `select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: cliente, role: 'authenticated' }))}, true), set_config('role', 'authenticated', true) \\g /dev/null
select pg_temp.equivalenza(${q(servizio)}, ${q(giorno)}, 1, ${q(fuso)});
rollback;`;
    const riga = query(sql).at(-1) ?? '';
    const [c, m, d, i, esempio] = riga.split('|');
    casi += Number(c);
    mostrati += Number(m);
    diversi += Number(d);
    inattesi += Number(i);
    if (Number(d) || Number(i))
      esempi.push(
        `${fuso} passo ${passo} preavviso ${preavviso} giorno ${giorno}: ${esempio} (${d} diversi, ${i} inattesi)`,
      );
  }
  console.log(
    `     ${EQUIVALENZE} casi casuali (${giorniDelCambio} nei giorni del cambio dell'ora): ${casi} orari provati, ${mostrati} mostrati`,
  );
  for (const e of esempi.slice(0, 5)) console.log(`       ${e}`);
  verifica(
    diversi === 0 && inattesi === 0 && mostrati > 0,
    'equivalenza: ogni orario mostrato si prenota, ogni orario non mostrato è rifiutato',
    diversi || inattesi ? `${diversi} diversi, ${inattesi} errori inattesi` : '',
  );
}

async function orariSottoCarico({ dati, psql, query, come, q, verifica }) {
  // 30 clienti leggono gli orari liberi di Stress A per lo stesso giorno, ne scelgono uno a caso
  // fra i primi 6 e prenotano tutti nello stesso istante.
  const barbiere = dati.barbieri[0];
  const servizio = dati.servizi[1];
  const giorno = query(
    // Il giorno è contato nel fuso del salone, come fa orari_liberi (non nella data UTC).
    `select oggi + 20 + (7 + 3 - extract(isodow from oggi + 20)::int) % 7
     from (select (now() at time zone fuso_orario)::date as oggi from public.impostazioni_salone) x`,
  )[0];
  // Le prove precedenti possono aver già messo appuntamenti in quel giorno: si contano solo quelli nuovi.
  const contaDelGiorno = () =>
    Number(
      query(
        `select count(*) from public.appuntamenti a, public.impostazioni_salone i
where a.barbiere_id = ${q(barbiere)} and a.stato = 'prenotato'
  and (lower(a.periodo) at time zone i.fuso_orario)::date = ${q(giorno)}`,
      )[0],
    );
  const primaDelTest = contaDelGiorno();
  // I 6 orari tra cui scegliere si fissano prima della corsa. Se ogni cliente li rileggesse da
  // sé, chi arriva un attimo dopo vedrebbe già i posti presi e ne sceglierebbe di nuovi: i
  // prenotati potrebbero superare 6 senza alcun errore (CI rossa falsa del 10/12/2026).
  const candidati = query(
    come(
      dati.clienti[0],
      `select inizio from public.orari_liberi(${q(servizio)}, ${q(barbiere)}, ${q(giorno)}, 1) limit 6;`,
    ),
  ).filter((riga) => /^\d{4}-/.test(riga));
  const via = new Date(Date.now() + 3000).toISOString();
  const clienti = dati.clienti.slice(0, 30);
  const esiti = await Promise.all(
    clienti.map((cliente) =>
      psql(
        come(
          cliente,
          // Ognuno legge comunque gli orari liberi (il carico che si vuole provare), poi prenota.
          `select count(*) from public.orari_liberi(${q(servizio)}, ${q(barbiere)}, ${q(giorno)}, 1) \\g /dev/null
select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null
insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbiere)}, ${q(servizio)}, tstzrange(${q(candidati[Math.floor(Math.random() * candidati.length)])}::timestamptz, null, '[)'));`,
        ),
      ),
    ),
  );
  const errori = esiti.map((e) => e.err).filter((e) => /ERROR/.test(e));
  const altri = errori.filter((e) => !/niente_sovrapposizioni|Hai già un appuntamento/.test(e));
  const presi = contaDelGiorno() - primaDelTest;
  for (const e of [...new Set(altri.map((a) => a.trim().split('\n')[0]))].slice(0, 3))
    console.log(`       ${e}`);
  verifica(
    candidati.length > 0 && altri.length === 0 && presi >= 1 && presi <= candidati.length,
    '30 clienti leggono e prenotano insieme: chi perde riceve solo 23P01',
    `presi ${presi}, rifiutati ${errori.length}, errori diversi ${altri.length}`,
  );
  const sovrapposizioni = Number(
    query(`
begin;
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: dati.clienti[60], role: 'authenticated' }))}, true) \\g /dev/null
create temp table liberi on commit drop as select * from public.orari_liberi(${q(servizio)}, ${q(barbiere)}, ${q(giorno)}, 1);
select count(*) from liberi l, public.appuntamenti a
where a.barbiere_id = l.barbiere_id and a.stato <> 'annullato'
  and a.periodo && tstzrange(l.inizio, l.fine);
rollback;`).at(-1),
  );
  verifica(
    sovrapposizioni === 0,
    'gli orari letti dopo non si sovrappongono mai a un appuntamento confermato',
    sovrapposizioni ? `${sovrapposizioni} sovrapposizioni` : '',
  );
}

function prestazioniOrari({ dati, query, come, q, verifica }) {
  // Due barbieri in più (6 in tutto) con gli stessi orari, metà degli orari dei prossimi 14
  // giorni già presi; lo storico di 20.000 appuntamenti c'è già (prestazioni di stress-db.js).
  const nuovi = query(`
insert into public.barbieri (nome, attivo) values ('Stress E', true), ('Stress F', true) returning id;`);
  [...dati.barbieri, ...nuovi].forEach((b) => dati.bancoDi(b));
  query(`
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b, s from unnest(array[${nuovi.map(q).join(',')}]::uuid[]) b, unnest(array[${dati.servizi
    .slice(0, 4)
    .map(q)
    .join(',')}]::uuid[]) s;
delete from public.orari_settimanali where barbiere_id in (${nuovi.map(q).join(',')});
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, f.i, f.f
from unnest(array[${nuovi.map(q).join(',')}]::uuid[]) b, generate_series(2, 6) g,
     (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select k.id, b.id, ${q(dati.servizi[1])}, tstzrange(t, t + interval '30 minutes')
from public.barbieri b join public.clienti_senza_app k on k.nome = 'Stress banco' and k.cognome = b.id::text,
     generate_series(date_trunc('day', now()) + interval '1 day 9 hours',
                     date_trunc('day', now()) + interval '14 days 9 hours', interval '1 hour') t
where b.nome in ('Stress A', 'Stress B', 'Stress C', 'Stress D', 'Stress E', 'Stress F')
  and extract(hour from t) between 9 and 18
on conflict do nothing;`);
  // L'equivalenza lascia decine di migliaia di prenotazioni annullate a metà (righe morte negli
  // indici dei vincoli): in esercizio le toglie l'autovacuum, qui si toglie subito per misurare
  // il caso normale.
  query('vacuum (analyze) public.appuntamenti;');
  const cliente = dati.clienti[61];
  const misura = (limite, sql) =>
    misuraEntro(limite, () => mediana(tempiDa(query(come(cliente, copioneTempi(sql))))));
  const quanti = query(
    come(
      cliente,
      `select count(*), count(distinct barbiere_id) from public.orari_liberi(${q(dati.servizi[1])}, null, null, 14);`,
    ),
  ).at(-1);
  const chiunque = misura(
    soglia(150),
    `select count(*) from public.orari_liberi(${q(dati.servizi[1])}, null, null, 14)`,
  );
  // Solo per saperlo: la soglia è sul caso peggiore, qui sotto.
  const primi = misura(Infinity, `select * from public.primi_posti_liberi(${q(dati.servizi[1])})`);
  // Caso peggiore: nessun posto in tutti i giorni prenotabili (salone chiuso per 61 giorni).
  // Chiusure e impostazioni si cambiano in una transazione annullata, poi si misura come cliente.
  const claims = q(JSON.stringify({ sub: cliente, role: 'authenticated' }));
  const senzaPosti = (limite, preparazione, volte) =>
    misuraEntro(soglia(limite), () =>
      mediana(
        tempiDa(
          query(`
begin;
${preparazione}
select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true) \\g /dev/null
${copioneTempi(`select * from public.primi_posti_liberi(${q(dati.servizi[1])})`, { volte })}
rollback;`),
        ),
      ),
    );
  const peggiore = senzaPosti(
    300,
    `insert into public.chiusure (barbiere_id, periodo) values (null, tstzrange(now(), now() + interval '61 days'));`,
    7,
  );
  // Ancora peggio: giorni prenotabili al massimo (365) e salone chiuso per tutto l'anno.
  const anno = senzaPosti(
    1000,
    `update public.impostazioni_salone set giorni_prenotabili = 365;
insert into public.chiusure (barbiere_id, periodo) values (null, tstzrange(now(), now() + interval '367 days'));`,
    5,
  );
  console.log(
    `     orari liberi con "Chiunque" (${quanti.replace('|', ' orari, ')} barbieri, 14 giorni): ${chiunque.ms} ms; primi posti liberi: ${primi.ms} ms; senza nessun posto: ${peggiore.ms} ms (60 giorni), ${anno.ms} ms (365 giorni) (mediane)`,
  );
  verifica(chiunque.ok, '"Chiunque" per 14 giorni sotto i 150 ms', chiunque.dettaglio);
  verifica(
    peggiore.ok,
    'primi_posti_liberi senza nessun posto libero sotto i 300 ms',
    peggiore.dettaglio,
  );
  verifica(
    anno.ok,
    'primi_posti_liberi senza posti in 365 giorni prenotabili sotto il secondo',
    anno.dettaglio,
  );
}

module.exports = { equivalenza, orariSottoCarico, prestazioniOrari };
