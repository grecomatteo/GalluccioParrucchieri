// Prova di robustezza delle operazioni del salone (migrazione 0032), chiamata da
// scripts/stress-db.js. Per ogni giro, tutto nello stesso istante su un barbiere e un giorno:
// - sei clienti prenotano dall'app e quattro barbieri segnano appuntamenti sugli stessi orari;
// - un barbiere si segna da sé dall'API a 0 €, già svolto, per 12 ore (resta un cliente);
// - un cliente elimina l'account mentre lo staff annulla il suo appuntamento e gliene segna un
//   altro;
// - un barbiere elimina il proprio account mentre annulla un appuntamento che aveva segnato lui e
//   ne segna un altro (revisione della PR 3: il registro indica il suo account).
// Poi: mai 40P01 né errori inattesi, ogni appuntamento dello staff con prezzo e durata del
// listino e un messaggio solo (conferma o annullamento), nessuno per le schede, il barbiere che si
// segna da sé con prezzo e stato del listino. Le sovrapposizioni le controllano le invarianti.
'use strict';

const { randomUUID } = require('node:crypto');

const GIRI = 8;

function creaAccount(query, q, email) {
  const id = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${q(email)}, '{"nome":"Stress"}', '{}', now(), now());`);
  return id;
}

// Errori che le corse possono dare: orario preso (23P01), appuntamento cambiato o sparito sotto
// le mani, cliente eliminato un istante prima (chiave esterna); e il barbiere che si segna da sé
// dal secondo giro ha già un taglio futuro: la regola del cliente vale anche per lui; il barbiere
// che ha appena eliminato l'account non è più del salone. Dalla 0040 un cliente può anche trovare
// il suo orario diventato un buco per un appuntamento vicino appena segnato ("non è più disponibile").
const AMMESSI =
  /exclusion constraint|appena cambiato|Appuntamento non trovato|Cliente non trovato|non è più da fare|foreign key constraint|Hai già un appuntamento per questo servizio|Solo il salone|non è più disponibile/;

async function operazioniSalone({ dati, psql, query, come, q, verifica, conta }) {
  const servizio = dati.servizi[1];
  const [prezzo, durata] = query(
    `select prezzo_centesimi, durata_minuti from public.servizi where id = ${q(servizio)}`,
  )[0].split('|');
  const inattesi = {};
  let barbieri = [];
  const staff = [];
  try {
    // Schede, servizio e orari in una transazione sola (la 0037 copia l'orario del salone su un
    // barbiere nuovo alla fine della transazione che lo crea).
    barbieri = query(`
begin;
insert into public.barbieri (nome, attivo)
select 'Stress Salone ' || i, true from generate_series(1, 5) i returning id;
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, ${q(servizio)} from public.barbieri b where b.nome like 'Stress Salone %';
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, '08:00', '20:00' from public.barbieri b, generate_series(1, 7) g where b.nome like 'Stress Salone %';
commit;`).filter((r) => /^[0-9a-f-]{36}$/.test(r));
    for (const [i, b] of barbieri.slice(0, 4).entries()) {
      const utente = creaAccount(query, q, `salone-staff-${i}@stress.test`);
      query(`insert into public.ruoli_utente (utente_id, ruolo) values (${q(utente)}, 'barbiere');
insert into private.account_barbieri (barbiere_id, utente_id) values (${q(b)}, ${q(utente)});`);
      staff.push(utente);
    }
    const bersaglio = barbieri[0];
    const ora = (giorno, h, m) =>
      `(((current_date + ${giorno})::timestamp + make_time(${h}, ${m}, 0)) at time zone (select fuso_orario from public.impostazioni_salone))`;

    for (let giro = 0; giro < GIRI; giro += 1) {
      const giorno = 20 + giro;
      const clienti = Array.from({ length: 6 }, (_, i) =>
        creaAccount(query, q, `salone-${giro}-${i}@stress.test`),
      );
      // Chi elimina l'account: ha già un appuntamento segnato dal salone alle 12.
      const via1 = creaAccount(query, q, `salone-via-${giro}@stress.test`);
      const suo = query(
        come(
          staff[1],
          `select public.salone_nuovo_appuntamento(${q(via1)}, null, null, ${q(servizio)}, ${q(barbieri[1])}, ${ora(giorno, 12, 0)});`,
        ),
      ).find((r) => /^[0-9a-f-]{36}$/.test(r));
      // La versione la legge l'amministratore: il barbiere non legge appuntamenti (T3-05), l'app
      // la riceve da appuntamento_salone.
      const [versione] = query(
        `select aggiornato_il from public.appuntamenti where id = ${q(suo)}`,
      );
      // Il barbiere di passaggio: collegato alla scheda 5 solo per questo giro, segna un appuntamento
      // (creato_da è lui) e poi, nello stesso istante, lo annulla ed elimina l'account.
      const passaggio = creaAccount(query, q, `salone-passaggio-${giro}@stress.test`);
      query(`insert into public.ruoli_utente (utente_id, ruolo) values (${q(passaggio)}, 'barbiere');
delete from private.account_barbieri where barbiere_id = ${q(barbieri[4])};
insert into private.account_barbieri (barbiere_id, utente_id) values (${q(barbieri[4])}, ${q(passaggio)});`);
      const suoStaff = query(
        come(
          passaggio,
          `select public.salone_nuovo_appuntamento(null, ${q(dati.bancoDi(barbieri[4]))}, null, ${q(servizio)}, ${q(barbieri[4])}, ${ora(giorno, 16, 0)});`,
        ),
      ).find((r) => /^[0-9a-f-]{36}$/.test(r));
      const [versioneStaff] = query(
        `select aggiornato_il from public.appuntamenti where id = ${q(suoStaff)}`,
      );
      const via = new Date(Date.now() + 1500).toISOString();
      const attesa = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
      const slot = (i) => ora(giorno, 9 + Math.floor((i % 4) / 2), (i % 2) * 15);
      const esiti = await Promise.all([
        ...clienti.map((c, i) =>
          psql(
            attesa +
              come(
                c,
                `insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
values (${q(bersaglio)}, ${q(servizio)}, tstzrange(${slot(i)}, null, '[)'));`,
              ),
          ),
        ),
        ...staff.map((s, i) =>
          psql(
            attesa +
              come(
                s,
                `select public.salone_nuovo_appuntamento(null, ${q(dati.bancoDi(bersaglio))}, null, ${q(servizio)}, ${q(bersaglio)}, ${slot(i + 1)}) \\g /dev/null`,
              ),
          ),
        ),
        // Il barbiere 3 si segna da sé dall'API con dati falsi (B1).
        psql(
          attesa +
            come(
              staff[3],
              `insert into public.appuntamenti (barbiere_id, servizio_id, periodo, stato, prezzo_centesimi)
values (${q(barbieri[2])}, ${q(servizio)}, tstzrange(${ora(giorno, 15, 0)}, ${ora(giorno, 15, 0)} + interval '12 hours'), 'svolto', 0);`,
            ),
        ),
        psql(attesa + come(via1, 'select public.elimina_account() \\g /dev/null')),
        psql(attesa + come(passaggio, 'select public.elimina_account() \\g /dev/null')),
        psql(
          attesa +
            come(
              passaggio,
              `select public.salone_annulla_appuntamento(${q(suoStaff)}, ${q(versioneStaff)}) \\g /dev/null`,
            ),
        ),
        psql(
          attesa +
            come(
              passaggio,
              `select public.salone_nuovo_appuntamento(null, ${q(dati.bancoDi(barbieri[4]))}, null, ${q(servizio)}, ${q(barbieri[4])}, ${ora(giorno, 17, 0)}) \\g /dev/null`,
            ),
        ),
        psql(
          attesa +
            come(
              staff[2],
              `select public.salone_annulla_appuntamento(${q(suo)}, ${q(versione)}) \\g /dev/null`,
            ),
        ),
        psql(
          attesa +
            come(
              staff[0],
              `select public.salone_nuovo_appuntamento(${q(via1)}, null, null, ${q(servizio)}, ${q(barbieri[1])}, ${ora(giorno, 13, 0)}) \\g /dev/null`,
            ),
        ),
      ]);
      for (const [errore, n] of Object.entries(conta(esiti.map((e) => e.err).join('\n')))) {
        if (!AMMESSI.test(errore)) inattesi[errore] = (inattesi[errore] ?? 0) + n;
      }
    }

    const lista = barbieri.map(q).join(',');
    const [listino, messaggi, annullati, perSe, schede] = query(`
select count(*) from public.appuntamenti a
join private.storico_appuntamenti h on h.appuntamento_id = a.id and h.azione = 'creato' and h.autore = 'staff'
where a.barbiere_id in (${lista})
  and (a.prezzo_centesimi <> ${Number(prezzo)} or upper(a.periodo) - lower(a.periodo) <> make_interval(mins => ${Number(durata)}));
select count(*) from public.appuntamenti a
join private.storico_appuntamenti h on h.appuntamento_id = a.id and h.azione = 'creato' and h.autore = 'staff'
where a.barbiere_id in (${lista}) and a.cliente_id is not null
  and (select count(*) from private.coda_notifiche c where c.appuntamento_id = a.id and c.tipo = 'confermata') <> 1;
select count(*) from public.appuntamenti a
where a.barbiere_id in (${lista}) and a.cliente_id is not null and a.motivo_annullamento = 'salone'
  and (select count(*) from private.coda_notifiche c where c.appuntamento_id = a.id and c.tipo = 'annullata_dal_salone') <> 1;
select count(*) from public.appuntamenti a
where a.barbiere_id = ${q(barbieri[2])} and a.cliente_id = ${q(staff[3])}
  and (a.stato <> 'prenotato' or a.prezzo_centesimi <> ${Number(prezzo)} or upper(a.periodo) - lower(a.periodo) <> make_interval(mins => ${Number(durata)}));
select count(*) from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
where a.barbiere_id in (${lista}) and a.cliente_senza_app_id is not null;`);
    verifica(
      Object.keys(inattesi).length === 0,
      'salone: staff e clienti sugli stessi orari, eliminazione dell’account in mezzo: nessuno stallo né errore inatteso',
      JSON.stringify(inattesi),
    );
    verifica(
      Number(listino) === 0 && Number(perSe) === 0,
      'salone: appuntamenti dello staff con prezzo e durata del listino; il barbiere che si segna da sé resta un cliente',
      `fuori listino ${listino}, barbiere da sé sbagliati ${perSe}`,
    );
    verifica(
      Number(messaggi) === 0 && Number(annullati) === 0 && Number(schede) === 0,
      'salone: un messaggio per operazione (una conferma, un annullamento), nessuno a chi non ha l’app',
      `conferme sbagliate ${messaggi}, annullamenti sbagliati ${annullati}, messaggi a schede ${schede}`,
    );
  } finally {
    if (barbieri.length > 0) {
      const lista = barbieri.map(q).join(',');
      query(`delete from public.appuntamenti where barbiere_id in (${lista});
delete from public.barbieri where id in (${lista});`);
    }
    query(`create temporary table salone_via as select id from auth.users where email like 'salone-%@stress.test';
delete from auth.users where id in (select id from salone_via);
delete from private.account_eliminati where id in (select id from salone_via);`);
  }
}

module.exports = { operazioniSalone };
