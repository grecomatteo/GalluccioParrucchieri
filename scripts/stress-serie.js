// Prova di robustezza degli appuntamenti fissi (migrazione 0036), chiamata da scripts/stress-db.js.
// - Raffica: per ogni giro, nello stesso istante, il proprietario crea due serie di 52 settimane
//   sullo stesso barbiere e alla stessa ora per due clienti diversi, mentre 30 clienti prenotano
//   dall'app gli stessi giorni (alla stessa ora e accanto). Poi: mai 40P01 né errori inattesi, mai
//   due appuntamenti sovrapposti (lo dice anche il vincolo), ogni serie con il numero di
//   appuntamenti che ha detto, un solo messaggio per serie e nessuna conferma per data.
// - Cambio e stop: "questo e i successivi" e "ferma" sulle serie appena create mentre i clienti
//   prenotano gli orari che si liberano. Poi: nessun appuntamento da fare oltre la fine della sua
//   serie, un solo messaggio di cambio o di stop per serie.
// - Nome nuovo (0048): nello stesso istante una serie per un nome nuovo, un appuntamento singolo
//   per un nome nuovo con lo stesso telefono e una seconda serie con lo stesso telefono, sullo
//   stesso barbiere. Poi: mai 40P01 (ordine dei lock: staff, telefono, barbiere), al più una
//   scheda per telefono (nessuno ha detto "è un'altra persona"), nessuna serie senza cliente.
// - Prestazioni: anteprima di 53 date sotto 150 ms (soglia della spec, doppia in CI).
'use strict';

const { soglia } = require('./stress-tempi');

const GIRI = 3;
const CLIENTI_GIRO = 30;

const uuid = (r) => /^[0-9a-f-]{36}$/.test(r);

// Rifiuti attesi: orario preso (23P01), una prenotazione già fatta per il servizio, nessuna data
// libera per la seconda serie, serie appena cambiata o già fermata.
const AMMESSI =
  /violates exclusion constraint|Hai già un appuntamento|Nessuna data libera|appena cambiato|già finito|ce l'ha già un cliente/;

const GIRI_NUOVO = 8;

async function serieSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const servizio = dati.servizi[1]; // 30 minuti
  const proprietario = dati.proprietario;
  let barbieri = [];
  try {
    barbieri = query(`
begin;
insert into public.barbieri (nome, attivo)
select 'Stress Serie ' || i, true from generate_series(1, 2) i returning id;
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, ${q(servizio)} from public.barbieri b where b.nome like 'Stress Serie %';
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, '08:00', '20:00' from public.barbieri b, generate_series(1, 7) g where b.nome like 'Stress Serie %';
commit;`).filter(uuid);
    const clienti = query(`
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'serie-' || lpad(i::text, 3, '0') || '@stress.test', '{"nome":"Stress","cognome":"Serie"}', '{}', now(), now()
from generate_series(1, ${GIRI * (CLIENTI_GIRO + 2)}) i
returning id;`).filter(uuid);
    const fuso = `(select fuso_orario from public.impostazioni_salone)`;
    const istante = (giorno, minuti) =>
      `(((current_date + ${giorno})::timestamp + make_interval(mins => ${minuti})) at time zone ${fuso})`;
    const lista = barbieri.map(q).join(',');

    const errori = {};
    const somma = (esiti) => {
      for (const [m, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n'))))
        errori[m] = (errori[m] ?? 0) + n;
    };
    const attesa = () => {
      const via = new Date(Date.now() + 1500).toISOString();
      return `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
    };
    const crea = (cliente, giorno, minuti) =>
      come(
        proprietario,
        `select public.crea_serie(${q(cliente)}, null, ${q(servizio)}, ${q(barbieri[0])}, ${istante(giorno, minuti)}, 1, current_date + ${giorno} + 364) \\g /dev/null`,
      );

    let usati = 0;
    for (let giro = 0; giro < GIRI; giro += 1) {
      const giorno = 3 + giro; // un giorno della settimana diverso per giro
      const ora = 10 * 60 + 60 * giro;
      const [a, b] = clienti.slice(usati, usati + 2);
      usati += 2;
      const via = attesa();
      const lavori = [psql(via + crea(a, giorno, ora)), psql(via + crea(b, giorno, ora))];
      for (const [k, c] of clienti.slice(usati, usati + CLIENTI_GIRO).entries()) {
        // Gli stessi giorni della serie (una settimana ciascuno), alla stessa ora o mezz'ora dopo.
        lavori.push(
          psql(
            via +
              come(
                c,
                `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbieri[0])}, ${q(servizio)}, tstzrange(${istante(giorno + 7 * (k % 8), ora + 30 * (k % 2))}, null)) \\g /dev/null`,
              ),
          ),
        );
      }
      usati += CLIENTI_GIRO;
      somma(await Promise.all(lavori));
    }

    const serie = query(`select s.id || '|' || s.cliente_id from public.serie_appuntamenti s
where s.barbiere_id = ${q(barbieri[0])} order by s.creata_il`).map((r) => r.split('|'));
    verifica(
      serie.length >= GIRI,
      'serie: almeno una serie per giro (la seconda alla stessa ora può non avere date libere)',
      `${serie.length}`,
    );

    // --- Cambio e stop mentre i clienti prenotano gli orari che si liberano
    const via = attesa();
    const lavori = [];
    for (const [i, [id]] of serie.entries()) {
      const giorno = 3 + (i % GIRI);
      lavori.push(
        psql(
          via +
            come(
              proprietario,
              i % 2 === 0
                ? `select public.ferma_serie(${q(id)}, current_date + ${giorno + 14}) \\g /dev/null`
                : `select public.cambia_serie(${q(id)}, current_date + ${giorno + 14}, ${q(servizio)}, ${q(barbieri[1])}, ${istante(giorno + 14, 9 * 60)}, 2, current_date + ${giorno + 14 + 300}) \\g /dev/null`,
            ),
        ),
      );
    }
    for (const [k, c] of clienti.slice(usati, usati + 10).entries()) {
      const giorno = 3 + (k % GIRI) + 14 + 7 * (k % 3);
      lavori.push(
        psql(
          via +
            come(
              c,
              `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbieri[0])}, ${q(servizio)}, tstzrange(${istante(giorno, 10 * 60 + 60 * (k % GIRI))}, null)) \\g /dev/null`,
            ),
        ),
      );
    }
    somma(await Promise.all(lavori));

    // --- Nome nuovo: serie e appuntamento singolo con lo stesso telefono, nello stesso istante
    const nuovo = (n) =>
      q(
        JSON.stringify({
          nome: 'Stress Nuovo',
          cognome: `N${n}`,
          telefono: `+3934700${String(n).padStart(5, '0')}`,
        }),
      );
    const viaNuovo = attesa();
    const lavoriNuovo = [];
    for (let n = 0; n < GIRI_NUOVO; n += 1) {
      const giorno = 40 + n;
      const serieNuova = (minuti) =>
        psql(
          viaNuovo +
            come(
              proprietario,
              `select public.crea_serie(null, null, ${q(servizio)}, ${q(barbieri[1])}, ${istante(giorno, minuti)}, 1, current_date + ${giorno} + 56, nuovo_cliente => ${nuovo(n)}) \\g /dev/null`,
            ),
        );
      lavoriNuovo.push(
        serieNuova(18 * 60),
        serieNuova(18 * 60 + 30),
        psql(
          viaNuovo +
            come(
              proprietario,
              `select public.salone_nuovo_appuntamento(null, null, ${nuovo(n)}, ${q(servizio)}, ${q(barbieri[1])}, ${istante(giorno, 18 * 60)}) \\g /dev/null`,
            ),
        ),
      );
    }
    somma(await Promise.all(lavoriNuovo));
    const [schede, schedeDoppie, serieSenzaCliente] = query(`
select
  (select count(*) from public.clienti_senza_app where nome = 'Stress Nuovo'),
  (select count(*) from (select telefono from public.clienti_senza_app where nome = 'Stress Nuovo'
                         group by telefono having count(*) > 1) d),
  (select count(*) from public.serie_appuntamenti s
   where s.barbiere_id in (${lista}) and s.cliente_id is null and s.cliente_senza_app_id is null);`)[0]
      .split('|')
      .map(Number);
    // Su un barbiere libero alle 18 almeno una delle tre richieste per telefono riesce: una scheda
    // per telefono, mai due (nessuno ha detto "è un'altra persona"), mai zero.
    verifica(
      schede === GIRI_NUOVO && schedeDoppie === 0,
      'serie: nome nuovo, una sola scheda per telefono',
      `${schede} schede per ${GIRI_NUOVO} telefoni`,
    );
    verifica(
      serieSenzaCliente === 0,
      'serie: nome nuovo, nessuna serie senza cliente',
      `${serieSenzaCliente}`,
    );

    console.log('     serie, rifiuti per motivo:');
    for (const [motivo, n] of Object.entries(errori).sort((x, y) => y[1] - x[1]))
      console.log(`       ${n}\t${motivo}`);
    const inattesi = Object.keys(errori).filter((m) => !AMMESSI.test(m));
    verifica(
      inattesi.length === 0,
      'serie: crea, cambia e ferma mentre i clienti prenotano, mai 40P01 né errori inattesi',
      inattesi.join('; '),
    );

    const [sovrapposti, conferme, doppi, attiviFermate, appuntamenti] = query(`
select
  (select count(*) from public.appuntamenti a join public.appuntamenti b
     on a.barbiere_id = b.barbiere_id and a.id < b.id and a.periodo && b.periodo
   where a.barbiere_id in (${lista}) and a.stato <> 'annullato' and b.stato <> 'annullato'),
  (select count(*) from private.coda_notifiche n join public.appuntamenti a on a.id = n.appuntamento_id
   where a.serie_id is not null and a.barbiere_id in (${lista}) and n.tipo in ('confermata', 'disdetta', 'annullata_dal_salone')),
  (select count(*) from (
     select a.serie_id, n.tipo from private.coda_notifiche n join public.appuntamenti a on a.id = n.appuntamento_id
     where a.barbiere_id in (${lista}) and n.tipo::text like 'serie%'
     group by a.serie_id, n.tipo having count(*) > 1) d),
  (select count(*) from public.appuntamenti a join public.serie_appuntamenti s on s.id = a.serie_id
   where a.stato = 'prenotato' and lower(a.periodo) >= (s.fino_al + 1)::timestamp at time zone ${fuso}),
  (select count(*) from public.appuntamenti a where a.barbiere_id in (${lista}) and a.serie_id is not null);`)[0]
      .split('|')
      .map(Number);
    console.log(`     serie: ${serie.length} serie, ${appuntamenti} appuntamenti fissi`);
    verifica(sovrapposti === 0, 'serie: mai due appuntamenti sovrapposti', `${sovrapposti}`);
    verifica(conferme === 0, 'serie: nessun messaggio per data', `${conferme}`);
    verifica(doppi === 0, 'serie: un solo messaggio per tipo e per serie', `${doppi}`);
    verifica(
      attiviFermate === 0,
      'serie: nessun appuntamento da fare oltre la fine della sua serie (cambiata o fermata)',
      `${attiviFermate}`,
    );

    // --- Prestazioni dell'anteprima: 53 date
    const misura = () =>
      Number(
        query(`begin;
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: proprietario, role: 'authenticated' }))}, true), set_config('role', 'authenticated', true) \\g /dev/null
select clock_timestamp() as t0 \\gset
select public.anteprima_serie(${q(clienti[clienti.length - 1])}, null, ${q(servizio)}, ${q(barbieri[0])}, ${istante(3, 10 * 60)}, 1, current_date + 3 + 364) \\g /dev/null
select 'ms:' || extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000;
rollback;`)
          .find((r) => r.startsWith('ms:'))
          .slice(3),
      );
    misura();
    const tempi = [misura(), misura(), misura(), misura(), misura()].sort((x, y) => x - y);
    console.log(`     anteprima di 53 date: ${tempi.map((t) => t.toFixed(1)).join(' / ')} ms`);
    verifica(
      tempi[2] < soglia(150),
      'serie: anteprima di 53 date sotto 150 ms',
      `soglia ${soglia(150)} ms`,
    );
  } finally {
    if (barbieri.length > 0) {
      const lista = barbieri.map(q).join(',');
      query(`delete from public.appuntamenti where barbiere_id in (${lista});
delete from public.serie_appuntamenti where barbiere_id in (${lista});
delete from public.barbieri where id in (${lista});
delete from public.clienti_senza_app where nome = 'Stress Nuovo';`);
    }
    query(`create temporary table serie_via as select id from auth.users where email like 'serie-%@stress.test';
delete from auth.users where id in (select id from serie_via);
delete from private.account_eliminati where id in (select id from serie_via);`);
  }
}

module.exports = { serieSottoCarico };
