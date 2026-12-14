// Prova di robustezza della durata per barbiere e della regola dei buchi (migrazione 0040),
// chiamata da scripts/stress-db.js. Due barbieri di prova fanno lo stesso servizio da 30 minuti:
// Veloce con la durata del servizio, Lento con 45 minuti (il suo servizio più breve).
// - Buchi in parallelo: per ogni giorno quattro clienti prenotano Veloce nello stesso istante, alle
//   10:00, 10:45, 12:00 e 12:30. Da soli vanno tutti bene; 10:00 e 10:45 insieme lascerebbero 15
//   minuti nel mezzo di uno spazio lungo: passa uno solo dei due, in qualunque ordine arrivino
//   (l'altro riceve lascia_buco); 12:00 e 12:30 passano sempre. (Con 9:00 e 9:45 invece passano
//   tutti e due se arriva prima 9:45: lo spazio 9:00–9:45 è troppo corto per non lasciare avanzi e
//   la regola accetta l'orario attaccato all'inizio della fascia.)
// - "Chiunque" e Lento: 30 clienti leggono gli orari di tutti e due per lo stesso giorno e
//   prenotano insieme uno dei primi orari mostrati. Ogni appuntamento dura quanto il suo barbiere.
// - Cambio di barbiere: il proprietario passa a Lento appuntamenti di Veloce mentre i clienti
//   prenotano Lento proprio dopo. Gli spostati durano 45 minuti, mai sovrapposti.
// Poi: mai 40P01 né errori inattesi, mai due appuntamenti sovrapposti, nessuno con una durata che
// non è quella del suo barbiere, e tra gli appuntamenti dei clienti di un giorno vuoto nessun buco
// più corto del servizio più breve. L'equivalenza con durate casuali è in stress-prenotazione.js.
'use strict';

const GIORNI_BUCHI = 10;
const CLIENTI_CHIUNQUE = 30;
const SPOSTAMENTI = 3;

const uuid = (r) => /^[0-9a-f-]{36}$/.test(r);

// Rifiuti attesi: orario preso (23P01), buco (lascia_buco), servizio già prenotato, appuntamento
// appena cambiato dal salone.
const AMMESSI =
  /violates exclusion constraint|non è più disponibile|Hai già un appuntamento|appena cambiato/;

async function durataSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const servizio = dati.servizi[1]; // 30 minuti
  const proprietario = dati.proprietario;
  let barbieri = [];
  try {
    barbieri = query(`
begin;
insert into public.barbieri (nome, attivo) values ('Stress Durata Veloce', true), ('Stress Durata Lento', true)
returning id;
commit;`).filter(uuid);
    const [veloce, lento] = barbieri;
    query(`
begin;
insert into public.barbieri_servizi (barbiere_id, servizio_id, durata_minuti)
values (${q(veloce)}, ${q(servizio)}, null), (${q(lento)}, ${q(servizio)}, 45);
-- Un barbiere nuovo nasce con l'orario base del salone: qui serve una fascia nota, 9–13.
delete from public.orari_settimanali where barbiere_id in (${q(veloce)}, ${q(lento)});
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b, g, '09:00', '13:00' from unnest(array[${q(veloce)}, ${q(lento)}]::uuid[]) b, generate_series(1, 7) g;
commit;`);
    const clienti = query(`
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'durata-' || lpad(i::text, 3, '0') || '@stress.test', '{"nome":"Stress","cognome":"Durata"}', '{}', now(), now()
from generate_series(1, ${GIORNI_BUCHI * 4 + CLIENTI_CHIUNQUE + SPOSTAMENTI}) i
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
    const prenota = (cliente, barbiere, giorno, minuti) =>
      come(
        cliente,
        `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbiere)}, ${q(servizio)}, tstzrange(${istante(giorno, minuti)}, null)) \\g /dev/null`,
      );
    let usati = 0;

    // --- Buchi in parallelo
    {
      const via = attesa();
      const lavori = [];
      for (let g = 0; g < GIORNI_BUCHI; g += 1) {
        const giorno = 3 + g;
        for (const minuti of [10 * 60, 10 * 60 + 45, 12 * 60, 12 * 60 + 30]) {
          lavori.push(psql(via + prenota(clienti[usati], veloce, giorno, minuti)));
          usati += 1;
        }
      }
      somma(await Promise.all(lavori));
      const giorni = query(`
select x.giorno || '|' || count(*) || '|' || count(*) filter (where x.ora in ('10:00', '10:45'))
from (select (lower(a.periodo) at time zone ${fuso})::date as giorno, (lower(a.periodo) at time zone ${fuso})::time as ora
      from public.appuntamenti a
      where a.barbiere_id = ${q(veloce)} and a.stato <> 'annullato') x
group by x.giorno order by x.giorno;`).map((r) => r.split('|').map((x, i) => (i ? Number(x) : x)));
      const sbagliati = giorni.filter(([, tutti, mattina]) => tutti !== 3 || mattina !== 1);
      verifica(
        giorni.length === GIORNI_BUCHI && sbagliati.length === 0,
        'buchi: 10:00 e 10:45 insieme, ne passa uno solo; 12:00 e 12:30 passano (tre per giorno)',
        `${giorni.length} giorni, sbagliati ${sbagliati.map((s) => s.join('/')).join(' ')}`,
      );
    }

    // --- "Chiunque" e Lento: si legge, poi si prenota insieme
    {
      const giorno = 3 + GIORNI_BUCHI + 1;
      const orari = query(`
begin;
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: clienti[usati], role: 'authenticated' }))}, true), set_config('role', 'authenticated', true) \\g /dev/null
select o.barbiere_id || '|' || extract(epoch from o.inizio)::bigint
from public.orari_liberi(${q(servizio)}, null, current_date + ${giorno}, 1) o
where o.barbiere_id in (${lista});
rollback;`)
        .filter((r) => r.includes('|'))
        .map((r) => r.split('|'));
      const via = attesa();
      const lavori = [];
      for (let k = 0; k < CLIENTI_CHIUNQUE; k += 1) {
        const [b, epoca] = orari[k % Math.min(orari.length, 8)];
        lavori.push(
          psql(
            via +
              come(
                clienti[usati],
                `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(b)}, ${q(servizio)}, tstzrange(to_timestamp(${epoca}), null)) \\g /dev/null`,
              ),
          ),
        );
        usati += 1;
      }
      somma(await Promise.all(lavori));
    }

    // --- Cambio di barbiere mentre i clienti prenotano Lento subito dopo
    {
      const giorno = 3 + GIORNI_BUCHI + 2;
      const spostare = query(`
begin;
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: proprietario, role: 'authenticated' }))}, true), set_config('role', 'authenticated', true) \\g /dev/null
select public.salone_nuovo_appuntamento(null, null, jsonb_build_object('nome', 'Banco ' || i), ${q(servizio)}, ${q(veloce)},
  ${istante(giorno, 0)} + make_interval(mins => 9 * 60 + 60 * i))
from generate_series(0, ${SPOSTAMENTI - 1}) i;
commit;`).filter(uuid);
      const via = attesa();
      const lavori = [];
      for (const [i, id] of spostare.entries()) {
        lavori.push(
          psql(
            via +
              come(
                proprietario,
                `select public.salone_modifica_appuntamento(${q(id)}, ${istante(giorno, 9 * 60 + 60 * i)}, ${q(lento)}, ${q(servizio)}, false,
  (select aggiornato_il from public.appuntamenti where id = ${q(id)})) \\g /dev/null`,
              ),
          ),
        );
        // Un cliente vuole Lento proprio dove finirebbe lo spostato da 30 minuti.
        lavori.push(psql(via + prenota(clienti[usati], lento, giorno, 9 * 60 + 60 * i + 30)));
        usati += 1;
      }
      somma(await Promise.all(lavori));
      const [spostati, daQuarantacinque] = query(`
select count(*) || '|' || count(*) filter (where upper(periodo) - lower(periodo) = interval '45 minutes')
from public.appuntamenti where id in (${spostare.map(q).join(',')}) and barbiere_id = ${q(lento)};`)[0]
        .split('|')
        .map(Number);
      verifica(
        spostati === daQuarantacinque,
        'cambio di barbiere: ogni appuntamento passato a Lento dura 45 minuti',
        `${spostati} spostati, ${daQuarantacinque} da 45`,
      );
    }

    console.log('     durata per barbiere, rifiuti per motivo:');
    for (const [motivo, n] of Object.entries(errori).sort((x, y) => y[1] - x[1]))
      console.log(`       ${n}\t${motivo}`);
    const inattesi = Object.keys(errori).filter((m) => !AMMESSI.test(m));
    verifica(
      inattesi.length === 0,
      'durata per barbiere: prenotazioni, "Chiunque" e cambi di barbiere insieme, mai 40P01 né errori inattesi',
      inattesi.join('; '),
    );

    const [sovrapposti, durateSbagliate, buchi, appuntamenti] = query(`
with a as (
  select x.*, lag(upper(x.periodo)) over (partition by x.barbiere_id, (lower(x.periodo) at time zone ${fuso})::date
                                          order by lower(x.periodo)) as fine_prima
  from public.appuntamenti x
  where x.barbiere_id in (${lista}) and x.stato <> 'annullato'
)
select
  (select count(*) from a join a b on a.barbiere_id = b.barbiere_id and a.id < b.id and a.periodo && b.periodo),
  (select count(*) from a where a.cliente_id is not null
     and upper(a.periodo) - lower(a.periodo) <> make_interval(mins => private.durata(a.barbiere_id, a.servizio_id))),
  (select count(*) from a where a.cliente_id is not null and a.fine_prima is not null
     and lower(a.periodo) - a.fine_prima > interval '0'
     and lower(a.periodo) - a.fine_prima < private.durata_minima(a.barbiere_id)
     and (lower(a.periodo) at time zone ${fuso})::date
         between current_date + 3 and current_date + ${3 + GIORNI_BUCHI}),
  (select count(*) from a);`)[0]
      .split('|')
      .map(Number);
    console.log(`     durata per barbiere: ${appuntamenti} appuntamenti`);
    verifica(
      sovrapposti === 0,
      'durata per barbiere: mai due appuntamenti sovrapposti',
      `${sovrapposti}`,
    );
    verifica(
      durateSbagliate === 0,
      'durata per barbiere: ogni prenotazione dei clienti dura quanto il suo barbiere',
      `${durateSbagliate}`,
    );
    verifica(
      buchi === 0,
      'buchi: nei giorni prenotati solo dai clienti nessuno spazio più corto del servizio più breve',
      `${buchi}`,
    );
  } finally {
    if (barbieri.length > 0) {
      const lista = barbieri.map(q).join(',');
      query(`delete from public.appuntamenti where barbiere_id in (${lista});
delete from public.barbieri where id in (${lista});`);
    }
    query(`create temporary table durata_via as select id from auth.users where email like 'durata-%@stress.test';
delete from auth.users where id in (select id from durata_via);
delete from private.account_eliminati where id in (select id from durata_via);`);
  }
}

module.exports = { durataSottoCarico };
