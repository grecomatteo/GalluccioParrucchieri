// Prova di robustezza delle chiusure con avvisi (migrazione 0035), chiamata da scripts/stress-db.js.
// - Raffica: per ogni giro, nello stesso istante, 30 clienti prenotano sui giorni che il
//   proprietario sta chiudendo con chiudi_e_annulla, mentre tre clienti che avevano già un
//   appuntamento in quei giorni eliminano l'account. Poi: mai 40P01 né errori inattesi, nessun
//   appuntamento prenotato dentro una chiusura, ogni appuntamento annullato per la chiusura
//   collegato alla sua chiusura e con il suo messaggio (se il cliente c'è ancora), mai due messaggi.
//   Nello stesso istante anche una seconda chiusura sovrapposta su un altro barbiere (o sotto
//   quella del salone), la riapertura della chiusura del giro prima con tre clienti che prenotano
//   lì, e il salone che segna una persona nuova senza app dentro il periodo che si chiude.
// - Prestazioni: una chiusura che annulla 200 appuntamenti (con i messaggi) sotto 500 ms (soglia
//   della spec, doppia in CI), in transazioni annullate.
'use strict';

const { soglia } = require('./stress-tempi');

const GIRI = 5;
const CLIENTI_GIRO = 30;
const ELIMINATI_GIRO = 3;
// I primi per la raffica (165), gli ultimi 200 per la misura: mai uno che ha eliminato l'account.
const CLIENTI = 400;

const uuid = (r) => /^[0-9a-f-]{36}$/.test(r);

// Rifiuti attesi nelle corse: orario preso (23P01), giorno già chiuso, cliente appena eliminato,
// prenotazioni che arrivano durante la chiusura (riprova), una prenotazione già fatta per il
// servizio.
const AMMESSI =
  /violates exclusion constraint|chiuso in questo orario|è assente in quell'orario|Stanno arrivando prenotazioni|foreign key constraint|Cliente non trovato|Hai già un appuntamento/;

async function chiusureSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const servizio = dati.servizi[1]; // 30 minuti
  const proprietario = dati.proprietario;
  let barbieri = [];
  try {
    barbieri = query(`
begin;
insert into public.barbieri (nome, attivo)
select 'Stress Chiusura ' || i, true from generate_series(1, 3) i returning id;
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, ${q(servizio)} from public.barbieri b where b.nome like 'Stress Chiusura %';
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, '08:00', '20:00' from public.barbieri b, generate_series(1, 7) g where b.nome like 'Stress Chiusura %';
commit;`).filter(uuid);
    const clienti = query(`
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'chiusura-' || lpad(i::text, 3, '0') || '@stress.test', '{"nome":"Stress","cognome":"Chiusura"}', '{}', now(), now()
from generate_series(1, ${CLIENTI}) i
returning id;`).filter(uuid);
    const fuso = `(select fuso_orario from public.impostazioni_salone)`;
    const istante = (giorno, minuti) =>
      `(((current_date + ${giorno})::timestamp + make_interval(mins => ${minuti})) at time zone ${fuso})`;
    const lista = barbieri.map(q).join(',');

    // --- Raffica: prenotazioni ed eliminazioni mentre si chiude
    const tuttiErrori = {};
    let usati = 0;
    let precedente = null;
    const riaperte = [];
    for (let giro = 0; giro < GIRI; giro += 1) {
      // Chiusura di due giorni dentro i giorni prenotabili; al terzo giro tutto il salone (tocca
      // anche i barbieri degli altri scenari: la chiusura si toglie alla fine).
      const giorno = 20 + giro * 4;
      const chiuso = giro === 2 ? null : barbieri[giro % 2];
      // Chi elimina l'account ha già un appuntamento nei giorni chiusi (anche sugli altri barbieri).
      const eliminati = clienti.slice(usati, usati + ELIMINATI_GIRO);
      usati += ELIMINATI_GIRO;
      for (const [i, c] of eliminati.entries()) {
        query(
          come(
            c,
            `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbieri[i % 3])}, ${q(servizio)}, tstzrange(${istante(giorno, 8 * 60 + 30 * i)}, null)) \\g /dev/null`,
          ),
        );
      }
      const prenotano = clienti.slice(usati, usati + CLIENTI_GIRO);
      usati += CLIENTI_GIRO;
      const via = new Date(Date.now() + 1500).toISOString();
      const attesa = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
      const lavori = prenotano.map((c, k) =>
        psql(
          attesa +
            come(
              c,
              // Metà sul primo giorno chiuso, metà sul secondo; tre barbieri; orari che si
              // pestano un po' i piedi (23P01 atteso).
              `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(barbieri[k % 3])}, ${q(servizio)}, tstzrange(${istante(giorno + (k % 2), 9 * 60 + 30 * Math.floor(k / 4))}, null)) \\g /dev/null`,
            ),
        ),
      );
      for (const c of eliminati) {
        lavori.push(psql(attesa + come(c, 'select public.elimina_account() \\g /dev/null')));
      }
      // Nello stesso istante: una seconda chiusura sovrapposta su un altro barbiere (due
      // operazioni di massa con clienti diversi), la riapertura della chiusura del giro prima con
      // tre clienti che prenotano lì, e il salone che segna una persona nuova senza app dentro il
      // periodo che si sta chiudendo.
      lavori.push(
        psql(
          attesa +
            come(
              proprietario,
              `select public.chiudi_e_annulla(${q(barbieri[2])}::uuid, ${istante(giorno + 1, 0)}, ${istante(giorno + 3, 0)}, 'Stress') \\g /dev/null`,
            ),
        ),
      );
      if (precedente) {
        lavori.push(
          psql(
            attesa +
              come(
                proprietario,
                `select public.riapri_chiusura(${q(precedente.id)}) \\g /dev/null`,
              ),
          ),
        );
        for (const [i, c] of clienti.slice(usati, usati + 3).entries()) {
          lavori.push(
            psql(
              attesa +
                come(
                  c,
                  `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(precedente.barbiere ?? barbieri[0])}, ${q(servizio)}, tstzrange(${istante(precedente.giorno, 15 * 60 + 30 * i)}, null)) \\g /dev/null`,
                ),
            ),
          );
        }
        usati += 3;
      }
      lavori.push(
        psql(
          attesa +
            come(
              proprietario,
              `select public.salone_nuovo_appuntamento(null, null, jsonb_build_object('nome', 'Stress Chiusura ${giro}', 'crea_comunque', true), ${q(servizio)}, ${q(barbieri[0])}, ${istante(giorno, 18 * 60)}, false) \\g /dev/null`,
            ),
        ),
      );
      lavori.push(
        psql(
          attesa +
            come(
              proprietario,
              `select public.chiudi_e_annulla(${chiuso ? `${q(chiuso)}::uuid` : 'null::uuid'}, ${istante(giorno, 0)}, ${istante(giorno + 2, 0)}, 'Stress') \\g /dev/null`,
            ),
        ),
      );
      const esiti = await Promise.all(lavori);
      const errori = conta(esiti.map((e) => e.err).join('\n'));
      for (const [m, n] of Object.entries(errori)) tuttiErrori[m] = (tuttiErrori[m] ?? 0) + n;
      // La chiusura stessa deve riuscire (al massimo tre ripartenze, poi "riprova").
      const chiusa = Number(
        query(`select count(*) from public.chiusure
where periodo = tstzrange(${istante(giorno, 0)}, ${istante(giorno + 2, 0)})
  and barbiere_id is not distinct from ${chiuso ? `${q(chiuso)}::uuid` : 'null::uuid'}`)[0],
      );
      verifica(chiusa === 1, `chiusure: giro ${giro + 1}, la chiusura è fatta`, `${chiusa}`);
      if (precedente) {
        riaperte.push(
          `tstzrange(${istante(precedente.giorno, 0)}, ${istante(precedente.giorno + 2, 0)})`,
        );
        const resta = Number(
          query(`select count(*) from public.chiusure where id = ${q(precedente.id)}`)[0],
        );
        verifica(
          resta === 0,
          `chiusure: giro ${giro + 1}, la chiusura del giro prima è riaperta`,
          `${resta}`,
        );
      }
      precedente = {
        id: query(`select id from public.chiusure
where periodo = tstzrange(${istante(giorno, 0)}, ${istante(giorno + 2, 0)})
  and barbiere_id is not distinct from ${chiuso ? `${q(chiuso)}::uuid` : 'null::uuid'}`)[0],
        barbiere: chiuso,
        giorno,
      };
    }
    console.log('     chiusure, rifiuti per motivo:');
    for (const [motivo, n] of Object.entries(tuttiErrori).sort((a, b) => b[1] - a[1]))
      console.log(`       ${n}\t${motivo}`);
    const inattesi = Object.keys(tuttiErrori).filter((m) => !AMMESSI.test(m));
    verifica(
      inattesi.length === 0,
      'chiusure: prenotazioni ed eliminazioni durante la chiusura, mai 40P01 né errori inattesi',
      inattesi.join('; '),
    );
    const [dentro, senzaChiusura, senzaMessaggio, doppi, annullati] = query(`
select
  (select count(*) from public.appuntamenti a join public.chiusure c
     on (c.barbiere_id is null or c.barbiere_id = a.barbiere_id) and c.periodo && a.periodo
   where a.barbiere_id in (${lista}) and a.stato = 'prenotato'),
  (select count(*) from public.appuntamenti a
   where a.barbiere_id in (${lista}) and a.motivo_annullamento = 'chiusura' and a.chiusura_id is null
     -- Riaperta una chiusura (cancellata), i suoi annullati perdono il collegamento: si escludono.
     and not (a.periodo && any (array[${riaperte.length ? riaperte.join(',') : 'null'}]::tstzrange[]))),
  (select count(*) from public.appuntamenti a
   where a.barbiere_id in (${lista}) and a.motivo_annullamento = 'chiusura' and a.cliente_id is not null
     and not exists (select 1 from private.coda_notifiche n
                     where n.appuntamento_id = a.id and n.tipo = 'annullata_per_chiusura')),
  (select count(*) from (select appuntamento_id from private.coda_notifiche n
     join public.appuntamenti a on a.id = n.appuntamento_id
     where a.barbiere_id in (${lista}) and n.tipo = 'annullata_per_chiusura'
     group by appuntamento_id having count(*) > 1) d),
  (select count(*) from public.appuntamenti a
   where a.barbiere_id in (${lista}) and a.motivo_annullamento = 'chiusura');`)[0]
      .split('|')
      .map(Number);
    console.log(`     chiusure: ${annullati} appuntamenti annullati per chiusura in ${GIRI} giri`);
    verifica(
      dentro === 0,
      'chiusure: nessun appuntamento prenotato dentro una chiusura',
      `${dentro}`,
    );
    verifica(
      senzaChiusura === 0,
      'chiusure: ogni appuntamento annullato da una chiusura ancora esistente porta il collegamento',
      `${senzaChiusura}`,
    );
    verifica(
      senzaMessaggio === 0,
      'chiusure: ogni cliente con app di un appuntamento annullato per chiusura ha il suo messaggio',
      `${senzaMessaggio}`,
    );
    verifica(doppi === 0, 'chiusure: mai due messaggi per lo stesso appuntamento', `${doppi}`);
    verifica(annullati > 0, 'chiusure: la raffica annulla davvero qualcosa', `${annullati}`);

    // --- Prestazioni: 200 appuntamenti annullati in una chiusura, transazioni annullate
    const lotto = `begin;
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select u.id, ${q(barbieri[2])}, ${q(servizio)},
  tstzrange(((current_date + 200 + n / 24)::timestamp + time '08:00' + make_interval(mins => 30 * (n % 24))) at time zone 'Europe/Rome',
            ((current_date + 200 + n / 24)::timestamp + time '08:30' + make_interval(mins => 30 * (n % 24))) at time zone 'Europe/Rome')
from (select id, (row_number() over (order by email desc) - 1)::int as n from auth.users
      where email like 'chiusura-%@stress.test' order by email desc limit 200) u;
select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: proprietario, role: 'authenticated' }))}, true), set_config('role', 'authenticated', true) \\g /dev/null
select clock_timestamp() as t0 \\gset
select public.chiudi_e_annulla(${q(barbieri[2])}::uuid, (current_date + 200)::timestamp at time zone 'Europe/Rome', (current_date + 210)::timestamp at time zone 'Europe/Rome', 'Stress') as cid \\gset
select 'ms:' || extract(epoch from (clock_timestamp() - :'t0'::timestamptz)) * 1000;
select 'annullati:' || count(*) from public.appuntamenti where chiusura_id = :'cid'::uuid;
rollback;`;
    const misura = () => {
      const righe = query(lotto);
      return {
        ms: Number(righe.find((r) => r.startsWith('ms:')).slice(3)),
        annullati: Number(righe.find((r) => r.startsWith('annullati:')).slice(10)),
      };
    };
    misura(); // riscaldamento
    const prove = [misura(), misura(), misura()];
    const tempi = prove.map((p) => p.ms).sort((a, b) => a - b);
    console.log(
      `     chiusura di 200 appuntamenti: ${tempi.map((t) => t.toFixed(1)).join(' / ')} ms (${prove[0].annullati} annullati)`,
    );
    verifica(
      prove.every((p) => p.annullati === 200),
      'chiusure: la chiusura annulla tutti i 200 appuntamenti',
      `${prove.map((p) => p.annullati).join(',')}`,
    );
    verifica(
      tempi[1] < soglia(500),
      'chiusure: 200 appuntamenti annullati con i messaggi sotto 500 ms',
      `soglia ${soglia(500)} ms`,
    );
  } finally {
    if (barbieri.length > 0) {
      const lista = barbieri.map(q).join(',');
      query(`delete from public.appuntamenti where barbiere_id in (${lista});
delete from public.chiusure where motivo = 'Stress';
delete from public.barbieri where id in (${lista});`);
    } else {
      query(`delete from public.chiusure where motivo = 'Stress';`);
    }
    query(`create temporary table chiusura_via as select id from auth.users where email like 'chiusura-%@stress.test';
delete from auth.users where id in (select id from chiusura_via);
delete from private.account_eliminati where id in (select id from chiusura_via);`);
    // Come farebbe l'autovacuum in esercizio, prima delle misure che seguono.
    query('vacuum (analyze) public.appuntamenti;');
    query('vacuum (analyze) public.chiusure;');
  }
}

module.exports = { chiusureSottoCarico };
