// Prova di robustezza di sposta e cambia servizio dal salone (migrazione 0033), chiamata da
// scripts/stress-db.js. Per ogni giro, tutto nello stesso istante:
// - quattro barbieri modificano lo stesso appuntamento con la stessa versione (ora, barbiere,
//   servizio diversi): ne passa uno solo, gli altri ricevono "appena cambiato";
// - sullo stesso appuntamento il cliente lo sposta dall'app;
// - su un secondo appuntamento un barbiere cambia il servizio mentre il cliente lo sposta.
// Poi: mai 40P01 né errori inattesi, al massimo una modifica dello staff per appuntamento e
// versione, un messaggio ("spostata" o "modificata_dal_salone") e una voce del registro per ogni
// modifica riuscita, prezzo e durata del listino del servizio di adesso. Le sovrapposizioni le
// controllano le invarianti di stress-db.js.
'use strict';

const { randomUUID } = require('node:crypto');

const GIRI = 8;

function creaAccount(query, q, email) {
  const id = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${q(email)}, '{"nome":"Stress"}', '{}', now(), now());`);
  return id;
}

// Le corse possibili: un altro ha già cambiato l'appuntamento (versione o lock), il cliente l'ha
// spostato prima (non è più da fare, o il nuovo orario è preso), lo staff l'ha cambiato prima del
// cliente sullo stesso orario.
const AMMESSI =
  /appena cambiato|non è più da fare|exclusion constraint|stato spostato: modifica quello nuovo|Questo orario non è più libero/;

const uuid = (righe) => righe.find((r) => /^[0-9a-f-]{36}$/.test(r));

async function modificheSalone({ dati, psql, query, come, q, verifica, conta }) {
  const [servA, servB] = [dati.servizi[0], dati.servizi[1]];
  const inattesi = {};
  let doppie = 0;
  let barbieri = [];
  const appuntamenti = [];
  const riuscite = new Map();
  try {
    barbieri = query(`
begin;
insert into public.barbieri (nome, attivo)
select 'Stress Modifica ' || i, true from generate_series(1, 4) i returning id;
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, s from public.barbieri b, unnest(array[${q(servA)}, ${q(servB)}]::uuid[]) s
where b.nome like 'Stress Modifica %';
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, '08:00', '20:00' from public.barbieri b, generate_series(1, 7) g where b.nome like 'Stress Modifica %';
commit;`).filter((r) => /^[0-9a-f-]{36}$/.test(r));
    const staff = barbieri.map((b, i) => {
      const utente = creaAccount(query, q, `modifica-staff-${i}@stress.test`);
      query(`insert into public.ruoli_utente (utente_id, ruolo) values (${q(utente)}, 'barbiere');
insert into private.account_barbieri (barbiere_id, utente_id) values (${q(b)}, ${q(utente)});`);
      return utente;
    });
    const ora = (giorno, h, m) =>
      `(((current_date + ${giorno})::timestamp + make_time(${h}, ${m}, 0)) at time zone (select fuso_orario from public.impostazioni_salone))`;
    const versione = (id) =>
      query(`select aggiornato_il from public.appuntamenti where id = ${q(id)}`)[0];

    for (let giro = 0; giro < GIRI; giro += 1) {
      const giorno = 30 + giro;
      const [c1, c2] = [1, 2].map((n) =>
        creaAccount(query, q, `modifica-${giro}-${n}@stress.test`),
      );
      const a1 = uuid(
        query(
          come(
            staff[0],
            `select public.salone_nuovo_appuntamento(${q(c1)}, null, null, ${q(servA)}, ${q(barbieri[0])}, ${ora(giorno, 10, 0)});`,
          ),
        ),
      );
      const a2 = uuid(
        query(
          come(
            staff[1],
            `select public.salone_nuovo_appuntamento(${q(c2)}, null, null, ${q(servA)}, ${q(barbieri[1])}, ${ora(giorno, 14, 0)});`,
          ),
        ),
      );
      appuntamenti.push(a1, a2);
      const [v1, v2] = [versione(a1), versione(a2)];
      const via = new Date(Date.now() + 1500).toISOString();
      const attesa = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
      // Quattro modifiche diverse dello stesso appuntamento: ora, barbiere, servizio, tutto.
      const modifiche = [
        [ora(giorno, 11, 0), barbieri[0], servA],
        [ora(giorno, 10, 0), barbieri[1], servA],
        [ora(giorno, 10, 0), barbieri[0], servB],
        [ora(giorno, 12, 0), barbieri[2], servB],
      ];
      const lavori = [
        ...staff.map((s, i) => {
          const [inizio, barbiere, servizio] = modifiche[i];
          return psql(
            attesa +
              come(
                s,
                `select public.salone_modifica_appuntamento(${q(a1)}, ${inizio}, ${q(barbiere)}, ${q(servizio)}, false, ${q(v1)}) \\g /dev/null`,
              ),
          );
        }),
        psql(
          attesa +
            come(
              c1,
              `select public.sposta_appuntamento(${q(a1)}, ${ora(giorno, 16, 0)}) \\g /dev/null`,
            ),
        ),
        psql(
          attesa +
            come(
              staff[3],
              `select public.salone_modifica_appuntamento(${q(a2)}, ${ora(giorno, 14, 0)}, ${q(barbieri[1])}, ${q(servB)}, false, ${q(v2)}) \\g /dev/null`,
            ),
        ),
        psql(
          attesa +
            come(
              c2,
              `select public.sposta_appuntamento(${q(a2)}, ${ora(giorno, 17, 0)}, ${q(barbieri[3])}) \\g /dev/null`,
            ),
        ),
      ];
      const esiti = await Promise.all(lavori);
      const staffA1 = esiti.slice(0, 4).filter((e) => !/ERROR/.test(e.err)).length;
      if (staffA1 > 1) doppie += 1;
      riuscite.set(a1, staffA1);
      riuscite.set(a2, /ERROR/.test(esiti[5].err) ? 0 : 1);
      for (const [errore, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n')))) {
        if (!AMMESSI.test(errore)) inattesi[errore] = (inattesi[errore] ?? 0) + n;
      }
    }

    // Per ogni appuntamento: messaggi e voci del registro dello staff uguali alle modifiche
    // riuscite; prezzo e durata del listino del servizio di adesso.
    const righe = query(`
select a.id,
  (select count(*) from private.coda_notifiche c where c.appuntamento_id = a.id
     and c.tipo in ('spostata', 'modificata_dal_salone')),
  (select count(*) from private.storico_appuntamenti h where h.appuntamento_id = a.id
     and h.autore = 'staff' and h.azione in ('spostato', 'modificato')),
  (a.prezzo_centesimi = s.prezzo_centesimi and upper(a.periodo) - lower(a.periodo) = make_interval(mins => private.durata(a.barbiere_id, a.servizio_id)))
from public.appuntamenti a join public.servizi s on s.id = a.servizio_id
where a.id in (${appuntamenti.map(q).join(',')});`);
    let messaggiSbagliati = 0;
    let registroSbagliato = 0;
    let fuoriListino = 0;
    for (const riga of righe) {
      const [id, messaggi, voci, listino] = riga.split('|');
      if (Number(messaggi) !== riuscite.get(id)) messaggiSbagliati += 1;
      if (Number(voci) !== riuscite.get(id)) registroSbagliato += 1;
      if (listino !== 't') fuoriListino += 1;
    }
    verifica(
      Object.keys(inattesi).length === 0,
      'modifiche del salone: quattro barbieri e il cliente sullo stesso appuntamento, nessuno stallo né errore inatteso',
      JSON.stringify(inattesi),
    );
    verifica(
      doppie === 0,
      'modifiche del salone: con la stessa versione passa una modifica sola',
      `giri con più modifiche riuscite ${doppie}`,
    );
    verifica(
      messaggiSbagliati === 0 && registroSbagliato === 0 && fuoriListino === 0,
      'modifiche del salone: un messaggio e una voce del registro per modifica, prezzo e durata del listino',
      `messaggi sbagliati ${messaggiSbagliati}, registro sbagliato ${registroSbagliato}, fuori listino ${fuoriListino}`,
    );
  } finally {
    if (barbieri.length > 0) {
      const lista = barbieri.map(q).join(',');
      query(`delete from public.appuntamenti where barbiere_id in (${lista});
delete from public.barbieri where id in (${lista});`);
    }
    query(`create temporary table modifica_via as select id from auth.users where email like 'modifica-%@stress.test';
delete from auth.users where id in (select id from modifica_via);
delete from private.account_eliminati where id in (select id from modifica_via);`);
  }
}

module.exports = { modificheSalone };
