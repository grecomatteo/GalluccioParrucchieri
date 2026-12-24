// Prova di robustezza dei periodi di orario (migrazione 0026), lanciata da scripts/stress-db.js.
//
// Il proprietario mette e toglie di continuo un periodo "senza pausa" (9–19) su un barbiere
// mentre 30 clienti prenotano nella pausa (13–15) dello stesso giorno, a volte dagli orari liberi
// e a volte a mano. Si controlla che:
// - nessuna sessione riceva errori diversi da quelli previsti (niente stalli, niente errori
//   interni): fuori orario, sovrapposizione, già prenotato;
// - nessun appuntamento finisca fuori da 9–19 o fuori dal passo, qualunque orario valesse;
// - a periodo tolto, public.appuntamenti_fuori_orario elenca esattamente le prenotazioni rimaste
//   nella pausa (gli appuntamenti già presi restano, scelta di Matteo dell'11/12/2026).
'use strict';

const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

const CLIENTI = 30;
const CAMBI = 20;

async function periodiSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const [barbiere] = query(`
insert into public.barbieri (nome, attivo) values ('Stress Periodi', true) returning id;`);
  const servizi = dati.servizi.slice(0, 2); // 15 e 30 minuti
  // Il giorno: fra 10 giorni (fuso del salone), lontano da preavviso e limite.
  const giorno = query(
    `select (now() at time zone fuso_orario)::date + 10 from public.impostazioni_salone`,
  )[0];
  query(`
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select ${q(barbiere)}, s from unnest(array[${servizi.map(q).join(',')}]::uuid[]) s;
delete from public.orari_settimanali where barbiere_id = ${q(barbiere)};
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select ${q(barbiere)}, g, f.i, f.f
from generate_series(1, 7) g, (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f);`);

  const via = new Date(Date.now() + 3000).toISOString();
  const attesa = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

  // Il proprietario: mette il periodo, aspetta un po', lo toglie, aspetta, e così via. Alla fine
  // il periodo non c'è.
  let copione = attesa;
  for (let i = 0; i < CAMBI; i += 1) {
    copione += come(
      dati.proprietario,
      `insert into public.periodi_orario (barbiere_id, nome, validita)
values (${q(barbiere)}, 'Stress senza pausa', daterange(${q(giorno)}::date, ${q(giorno)}::date + 1));
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
select ${q(barbiere)}, p.id, extract(isodow from ${q(giorno)}::date), '09:00', '19:00'
from public.periodi_orario p where p.barbiere_id = ${q(barbiere)};`,
    );
    copione += `select pg_sleep(${(Math.random() * 0.08).toFixed(3)}) \\g /dev/null\n`;
    copione += come(
      dati.proprietario,
      `delete from public.periodi_orario where barbiere_id = ${q(barbiere)};`,
    );
    copione += `select pg_sleep(${(Math.random() * 0.08).toFixed(3)}) \\g /dev/null\n`;
  }

  // I clienti: cinque tentativi ciascuno, ognuno nella sua transazione (la sessione resta del
  // cliente), metà dagli orari liberi della pausa, metà a mano.
  const clienti = dati.clienti.slice(130, 130 + CLIENTI);
  const fuso = '(select fuso_orario from public.impostazioni_salone)';
  const tentativi = (cliente, servizio) => {
    const claims = q(JSON.stringify({ sub: cliente, role: 'authenticated' }));
    let sql = `select set_config('request.jwt.claims', ${claims}, false), set_config('role', 'authenticated', false) \\g /dev/null\n${attesa}`;
    for (let t = 0; t < 5; t += 1) {
      const minuti = 13 * 60 + 15 * Math.floor(Math.random() * 8); // 13:00–14:45
      const scelto =
        Math.random() < 0.5
          ? `(select inizio from public.orari_liberi(${q(servizio)}, ${q(barbiere)}, ${q(giorno)}, 1)
              where (inizio at time zone ${fuso})::time between '13:00' and '14:45'
              order by random() limit 1)`
          : `((${q(giorno)}::date + make_time(${Math.floor(minuti / 60)}, ${minuti % 60}, 0)) at time zone ${fuso})`;
      sql += `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
select ${q(barbiere)}, ${q(servizio)}, tstzrange(x.t, null, '[)') from (select ${scelto} as t) x where x.t is not null;
select pg_sleep(${(Math.random() * 0.05).toFixed(3)}) \\g /dev/null\n`;
    }
    return sql;
  };
  const esiti = await Promise.all([
    psql(copione),
    ...clienti.map((cliente, i) => psql(tentativi(cliente, servizi[i % 2]))),
  ]);

  const errori = esiti.map((e) => e.err).join('\n');
  const conteggio = conta(errori);
  const previsti =
    /niente_sovrapposizioni|Il barbiere non lavora in questo orario|Hai già un appuntamento/;
  const inattesi = Object.entries(conteggio).filter(([messaggio]) => !previsti.test(messaggio));
  for (const [messaggio, n] of inattesi.slice(0, 3)) console.log(`       ${n}× ${messaggio}`);
  verifica(
    inattesi.length === 0,
    'periodi messi e tolti mentre 30 clienti prenotano: solo errori previsti, nessuno stallo',
    inattesi.length ? `${inattesi.length} errori inattesi` : '',
  );

  const [fuori, nellaPausa] = query(`
select count(*) filter (where (lower(a.periodo) at time zone i.fuso_orario)::time < '09:00'
                          or (upper(a.periodo) at time zone i.fuso_orario) > ${q(giorno)}::date + time '19:00'
                          or extract(minute from lower(a.periodo) at time zone i.fuso_orario)::int % i.passo_minuti <> 0),
       count(*) filter (where tstzrange((${q(giorno)}::date + time '13:00') at time zone i.fuso_orario,
                                        (${q(giorno)}::date + time '15:00') at time zone i.fuso_orario) && a.periodo)
from public.appuntamenti a, public.impostazioni_salone i
where a.barbiere_id = ${q(barbiere)} and a.stato = 'prenotato';`)[0]
    .split('|')
    .map(Number);
  verifica(
    fuori === 0,
    'periodi sotto carico: nessuna prenotazione fuori da 9–19 o fuori dal passo',
    fuori ? `${fuori} fuori` : '',
  );

  // Senza il periodo la pausa torna: le prenotazioni rimaste nella pausa sono fuori orario.
  const elencati = Number(
    query(
      come(
        dati.proprietario,
        `select count(*) from public.appuntamenti_fuori_orario(30) f where f.barbiere_id = ${q(barbiere)};`,
      ),
    ).at(-1),
  );
  console.log(
    `     ${CAMBI} cambi di orario, ${nellaPausa} prenotazioni nella pausa prese mentre il periodo valeva`,
  );
  verifica(
    elencati === nellaPausa,
    'tolto il periodo, appuntamenti_fuori_orario elenca esattamente le prenotazioni nella pausa',
    `${elencati} elencati, ${nellaPausa} nella pausa`,
  );
  verifica(
    Number(
      query(`select count(*) from public.periodi_orario where barbiere_id = ${q(barbiere)}`)[0],
    ) === 0,
    'periodi sotto carico: alla fine nessun periodo rimasto',
  );
  // Il barbiere di questa prova non resta per le misure dei tempi che seguono.
  query(`
delete from public.appuntamenti where barbiere_id = ${q(barbiere)};
delete from public.barbieri where id = ${q(barbiere)};`);
}

// Tempi con cinque anni di periodi accumulati (revisione, M1): per ogni barbiere di prova un
// periodo al mese e una vigilia all'anno, ognuno con sei fasce, da quattro anni fa a un anno avanti.
// E per un anno intero un appuntamento al giorno a testa, uno su due fuori orario: senza, il fuori
// orario non avrebbe niente da giudicare. Tutto si mette in una transazione annullata e si misura dentro, come proprietario e
// come cliente.
function prestazioniPeriodi({ dati, query, q, verifica }) {
  const barbieri = dati.barbieri.slice(0, 4);
  const preparazione = `
insert into public.periodi_orario (barbiere_id, nome, validita)
select b, 'Stress mese', daterange(m::date, (m + interval '1 month')::date)
from unnest(array[${barbieri.map(q).join(',')}]::uuid[]) b,
     generate_series(date_trunc('month', current_date) - interval '4 years',
                     date_trunc('month', current_date) + interval '11 months', interval '1 month') m;
insert into public.periodi_orario (barbiere_id, nome, validita)
select b, 'Stress vigilia', daterange(make_date(a, 12, 24), make_date(a, 12, 25))
from unnest(array[${barbieri.map(q).join(',')}]::uuid[]) b,
     generate_series(extract(year from current_date)::int - 4, extract(year from current_date)::int + 1) a;
insert into public.orari_settimanali (barbiere_id, periodo_id, giorno_settimana, inizio, fine)
select p.barbiere_id, p.id, g, f.i, f.f
from public.periodi_orario p, generate_series(1, 6) g,
     (values (time '09:00', time '13:00'), (time '14:00', time '19:00')) f (i, f)
where p.nome like 'Stress %' and (p.nome = 'Stress mese' or g = extract(isodow from lower(p.validita)));
insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo)
select v.scheda, v.b, ${q(dati.servizi[1])}, tstzrange(t, t + interval '30 minutes')
from (values ${barbieri.map((b) => `(${q(dati.bancoDi(b))}::uuid, ${q(b)}::uuid)`).join(', ')}) v (scheda, b),
     generate_series(1, 365) g,
     lateral (select ((current_date + g)::timestamp + case when g % 2 = 0 then time '10:00' else time '21:00' end)
                     at time zone (select fuso_orario from public.impostazioni_salone) as t) x
on conflict do nothing;`;
  const misura = (limite, utente, sql) =>
    misuraEntro(soglia(limite), () =>
      mediana(
        tempiDa(
          query(`
begin;
${preparazione}
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: utente, role: 'authenticated' }))}, true), set_config('role', 'authenticated', true) \\g /dev/null
${copioneTempi(sql)}
rollback;`),
        ),
      ),
    );
  const fuori = misura(
    60,
    dati.proprietario,
    'select count(*) from public.appuntamenti_fuori_orario(366)',
  );
  const chiunque = misura(
    150,
    dati.clienti[61],
    `select count(*) from public.orari_liberi(${q(dati.servizi[1])}, null, null, 14)`,
  );
  // Solo per saperlo: non ha una soglia.
  const home = misura(
    Infinity,
    dati.clienti[61],
    'select count(*) from public.orari_salone(null, 31)',
  );
  console.log(
    `     con cinque anni di periodi: appuntamenti fuori orario su 366 giorni ${fuori.ms} ms, "Chiunque" 14 giorni ${chiunque.ms} ms, orario del salone 31 giorni ${home.ms} ms (mediane)`,
  );
  verifica(
    fuori.ok,
    'appuntamenti_fuori_orario(366) con cinque anni di periodi sotto i 60 ms',
    fuori.dettaglio,
  );
  verifica(
    chiunque.ok,
    '"Chiunque" per 14 giorni con cinque anni di periodi sotto i 150 ms',
    chiunque.dettaglio,
  );
}

module.exports = { periodiSottoCarico, prestazioniPeriodi };
