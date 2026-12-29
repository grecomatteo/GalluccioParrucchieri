#!/usr/bin/env node
// Prova di robustezza del database: tante sessioni vere in parallelo che prenotano, disdicono,
// eliminano l'account e inseriscono come salone, con orari anche sbagliati o assurdi; alla fine
// controlla che le regole non siano mai state violate (invarianti). I test pgTAP provano un caso
// alla volta dentro una transazione; qui si provano le corse tra transazioni diverse.
//
// Uso: npm run db:stress (serve lo stack locale avviato con lo Storage: npm run db:avvia).
// Gli scenari dei contatti (anche i salvataggi con la versione dei moduli del gestionale) e delle
// foto del salone sono in scripts/stress-salone.js, quelli
// dell'elenco degli account eliminati in scripts/stress-eliminati.js, quelli degli orari liberi
// in scripts/stress-prenotazione.js, quelli dello spostamento in scripts/stress-spostamento.js, quelli dei telefoni per le notifiche
// in scripts/stress-dispositivi.js, quelli della coda delle notifiche in scripts/stress-notifiche.js (quelle della fedeltà in scripts/stress-notifiche-fedelta.js), quelli della registrazione con Auth vero in scripts/stress-registrazione.js, quelli
// dell'ordine dei lock dei telefoni (revisione della tappa 2) in scripts/stress-revisione.js, quelli
// degli account inattivi (T2-13) in scripts/stress-inattivi.js, quelli dell'agenda dello staff
// (tappa 3) in scripts/stress-agenda.js, i clienti senza app e la ricerca in scripts/stress-clienti.js,
// le operazioni del salone (nuovo, annulla, non venuto) in scripts/stress-operazioni.js,
// orari e accessi dal gestionale (e "Tieni" contro i cambi d'orario) in scripts/stress-orari.js, sposta e cambia servizio dal salone in
// scripts/stress-modifiche.js, agenda in tempo reale e notifiche ai barbieri in scripts/stress-tempo-reale.js, servizi e prezzi
// dal gestionale in scripts/stress-servizi.js, il tetto giornaliero delle email in scripts/stress-budget-email.js, gli avvisi su Telegram del
// proprietario in scripts/stress-avvisi.js, l'account dello staff eliminato mentre si annulla ciò che
// aveva scritto (revisione finale della tappa 3) in scripts/stress-fine-tappa-3.js, la carta fedeltà
// (tappa 4) in scripts/stress-fedelta.js, la conferma di fine giornata in scripts/stress-conferma.js, i codici
// dello sconto in scripts/stress-premio.js, il collegamento di una scheda in
// scripts/stress-collegamento.js, i consensi (tappa 5) in scripts/stress-consensi.js,
// lavori e vetrina in scripts/stress-contenuti.js, avvisi ai clienti in scripts/stress-avvisi-clienti.js,
// i numeri del salone in scripts/stress-numeri.js, i calendari collegati in scripts/stress-calendari.js, il registro degli errori
// dell'app in scripts/stress-errori.js, la revoca dell'accesso Apple in scripts/stress-apple.js, la password scelta prima della conferma in
// scripts/stress-password.js.
// Lavora solo su dati suoi (barbieri "Stress …", utenti @stress.test) e li cancella alla fine.
// Mentre si lavora su uno scenario: STRESS_SOLO=<parti del nome della funzione, con la virgola>, per esempio
// STRESS_SOLO=fedelta npm run db:stress. Prima del push si lancia sempre tutto.
// Opzioni: STRESS_GIRI (operazioni per sessione, default 300), STRESS_SESSIONI (default 8),
// DB_CONTAINER (default supabase_db_<project_id>).
'use strict';

const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { scaricoDeiDati } = require('./stress-scarico');
const { contattiConcorrenti, salvataggiConVersione, fotoInParallelo } = require('./stress-salone');
const { eliminazioniInParallelo } = require('./stress-eliminati');
const { equivalenza, orariSottoCarico, prestazioniOrari } = require('./stress-prenotazione');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');
const { spostamentiInParallelo } = require('./stress-spostamento');
const { dispositiviInParallelo } = require('./stress-dispositivi');
const { codaInParallelo } = require('./stress-notifiche');
const { notificheFedelta } = require('./stress-notifiche-fedelta');
const { registrazioneConAuth } = require('./stress-registrazione');
const { consensiSottoCarico } = require('./stress-consensi');
const { contenutiSottoCarico, prestazioniContenuti } = require('./stress-contenuti');
const { passwordMaiConfermata } = require('./stress-password');
const {
  avvisiClientiSottoCarico,
  avvisiInCodaSottoCarico,
  prestazioniAvvisiClienti,
} = require('./stress-avvisi-clienti');
const { numeriSottoCarico } = require('./stress-numeri');
const { calendariSottoCarico } = require('./stress-calendari');
const { erroriSottoCarico } = require('./stress-errori');
const { revocheAppleInCorsa } = require('./stress-apple');
const { secondoFattoreConAuth, secondoFattoreInCorsa } = require('./stress-secondo-fattore');
const { ordineLockTelefoni } = require('./stress-revisione');
const { inattiviInParallelo } = require('./stress-inattivi');
const { periodiSottoCarico, prestazioniPeriodi } = require('./stress-periodi');
const { staffInParallelo, prestazioniAgenda } = require('./stress-agenda');
const { schedeInParallelo, puliziaEPrenotazioni, prestazioniRicerca } = require('./stress-clienti');
const { operazioniSalone } = require('./stress-operazioni');
const { modificheSalone } = require('./stress-modifiche');
const { tempoRealeSottoCarico } = require('./stress-tempo-reale');
const { chiusureSottoCarico } = require('./stress-chiusure');
const { serviziSottoCarico } = require('./stress-servizi');
const { serieSottoCarico } = require('./stress-serie');
const { durataSottoCarico } = require('./stress-durata');
const { budgetEmailSottoCarico } = require('./stress-budget-email');
const { avvisiSottoCarico } = require('./stress-avvisi');
const { staffEliminatoInCorsa } = require('./stress-fine-tappa-3');
const { fedeltaSottoCarico, prestazioniFedelta } = require('./stress-fedelta');
const {
  collegamentoInCorsa,
  collegaInPoltrona,
  prestazioniCollegamento,
} = require('./stress-collegamento');
const { premioSottoCarico, prestazioniPremio } = require('./stress-premio');
const { confermaSottoCarico, prestazioniConferma } = require('./stress-conferma');

const {
  orarioSottoCarico,
  tieniSottoCarico,
  disattivazioneSottoCarico,
  accessiInParallelo,
  prestazioniOrari: prestazioniSalvaOrario,
} = require('./stress-orari');

const GIRI = Number(process.env.STRESS_GIRI ?? 300);
const SESSIONI = Number(process.env.STRESS_SESSIONI ?? 8);
const SOLO = process.env.STRESS_SOLO?.toLowerCase().split(',');

function container() {
  if (process.env.DB_CONTAINER) return process.env.DB_CONTAINER;
  const config = readFileSync(path.join(process.cwd(), 'supabase', 'config.jsonc'), 'utf8');
  const id = /"project_id"\s*:\s*"([^"]+)"/.exec(config)?.[1];
  if (!id) throw new Error('project_id non trovato in supabase/config.jsonc');
  return `supabase_db_${id}`;
}

const CONTAINER = container();
const PSQL = [
  'exec',
  '-i',
  CONTAINER,
  'psql',
  '-U',
  'postgres',
  '-X',
  '-q',
  '-v',
  'ON_ERROR_STOP=0',
];

/** Esegue SQL in una sessione nuova; restituisce stdout e stderr. */
function psql(sql, extra = []) {
  return new Promise((resolve, reject) => {
    const figlio = spawn('docker', [...PSQL, ...extra]);
    let out = '';
    let err = '';
    figlio.stdout.on('data', (d) => (out += d));
    figlio.stderr.on('data', (d) => (err += d));
    figlio.on('error', reject);
    figlio.on('close', () => resolve({ out, err }));
    figlio.stdin.end(sql);
  });
}

/** Esegue SQL e restituisce le righe (valori separati da |), fallendo su qualunque errore. */
function query(sql, extra = []) {
  const r = spawnSync('docker', [...PSQL, '-tA', '-v', 'ON_ERROR_STOP=1', ...extra], {
    input: sql,
  });
  if (r.status !== 0) throw new Error(`SQL fallito:\n${r.stderr}\n${sql.slice(0, 500)}`);
  return String(r.stdout)
    .split('\n')
    .filter((riga) => riga !== '');
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const caso = (lista) => lista[Math.floor(Math.random() * lista.length)];

/** Una transazione eseguita come l'utente indicato (stessi permessi che avrebbe dall'API). */
function come(utente, corpo) {
  const claims = JSON.stringify({ sub: utente, role: 'authenticated' });
  return `begin;
select set_config('request.jwt.claims', ${q(claims)}, true), set_config('role', 'authenticated', true) \\g /dev/null
${corpo}
commit;
`;
}

/** Aspetta lo stesso istante in tutte le sessioni, per far partire le corse insieme. */
const alVia = (istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

/**
 * Gli errori di una o più sessioni, contati per testo. "Transazione interrotta" è solo la coda di un
 * errore già contato (le istruzioni dopo, spesso un pg_sleep): da sola non esiste, e chi confronta
 * con i rifiuti previsti falliva o no secondo chi arrivava prima.
 */
function conta(errori) {
  const conteggio = {};
  for (const riga of errori.split('\n')) {
    const m = /^(?:psql:[^E]*)?ERROR:\s+(.*)$/.exec(riga.trim());
    if (m && !/^current transaction is aborted/.test(m[1]))
      conteggio[m[1]] = (conteggio[m[1]] ?? 0) + 1;
  }
  return conteggio;
}

let problemi = 0;
function verifica(condizione, descrizione, dettaglio = '') {
  console.log(
    `${condizione ? 'ok  ' : 'NO  '} ${descrizione}${dettaglio ? ` (${dettaglio})` : ''}`,
  );
  if (!condizione) problemi += 1;
}

// ---------------------------------------------------------------------------------------------
// Preparazione: utenti, barbieri, servizi, orari e chiusure solo per questa prova.

function pulisci(dati) {
  // Gli account di prova eliminati finiscono nell'elenco degli eliminati (trigger della 0016):
  // a fine giro si tolgono anche da lì.
  const nostri = dati ? [...dati.clienti, dati.proprietario].map(q).join(',') : '';
  query(`
delete from public.appuntamenti where barbiere_id in (select id from public.barbieri where nome like 'Stress %');
delete from public.barbieri where nome like 'Stress %';
delete from public.servizi where nome like 'Stress %';
delete from auth.users where email like '%@stress.test';
delete from public.clienti_senza_app where nome like 'Stress %';
${nostri ? `delete from private.account_eliminati where id in (${nostri});` : ''}`);
}

/**
 * Il cliente al banco (senza app, 0031): una scheda per barbiere, creata al primo uso. Una scheda è
 * una persona e non ha due appuntamenti sovrapposti (0050): con una sola per tutti, due barbieri
 * alla stessa ora si rifiuterebbero per la scheda e non per la regola che lo scenario prova.
 */
const banchi = new Map();
function bancoDi(barbiere) {
  if (!banchi.has(barbiere)) {
    const [id] = query(
      `insert into public.clienti_senza_app (nome, cognome) values ('Stress banco', ${q(barbiere)}) returning id;`,
    );
    banchi.set(barbiere, id);
  }
  return banchi.get(barbiere);
}

function prepara(clienti) {
  pulisci();
  const valori = Array.from({ length: clienti }, (_, i) => {
    const id = randomUUID();
    return `(${q(id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cliente${i}@stress.test', '{"nome":"Stress"}', '{}', now(), now())`;
  });
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ${valori.join(',\n')};`);
  const ids = query(
    `select id from auth.users where email like 'cliente%@stress.test' order by email`,
  );

  const proprietario = randomUUID();
  query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(proprietario)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proprietario@stress.test', '{}', '{}', now(), now());
insert into public.ruoli_utente (utente_id, ruolo) values (${q(proprietario)}, 'proprietario');`);

  const barbieri = query(`
insert into public.barbieri (nome, attivo) values
  ('Stress A', true), ('Stress B', true), ('Stress C', true), ('Stress D', true), ('Stress Spento', false)
returning id;`);
  const servizi = query(`
insert into public.servizi (nome, durata_minuti, prezzo_centesimi, attivo) values
  ('Stress 15', 15, 1000, true), ('Stress 30', 30, 1800, true), ('Stress 45', 45, 2500, true),
  ('Stress 90', 90, 6000, true), ('Stress Spento', 30, 1500, false)
returning id;`);
  // Il barbiere D non fa il servizio da 90 minuti.
  query(`
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, s.id from public.barbieri b, public.servizi s
where b.nome like 'Stress %' and s.nome like 'Stress %' and not (b.nome = 'Stress D' and s.nome = 'Stress 90');
-- Il barbiere nuovo nasce con l'orario del salone (0037): qui ognuno ha il suo.
delete from public.orari_settimanali where barbiere_id in (select id from public.barbieri where nome like 'Stress %');
-- Martedì–sabato 9–13 e 15–19; il barbiere C anche la domenica 10–12.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, f.i, f.f
from public.barbieri b, generate_series(2, 6) g, (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (i, f)
where b.nome like 'Stress %';
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select id, 7, '10:00', '12:00' from public.barbieri where nome = 'Stress C';
-- Il barbiere B è in ferie dal 5° al 7° giorno da oggi.
insert into public.chiusure (barbiere_id, periodo, motivo)
select id, tstzrange(current_date + 5, current_date + 8), 'Stress ferie' from public.barbieri where nome = 'Stress B';`);
  return { clienti: ids, proprietario, barbieri, servizi, bancoDi };
}

/** Un orario a caso: spesso giusto, a volte passato, troppo avanti, storto o con i secondi. */
function orarioCasuale() {
  const giorno = Math.floor(Math.random() * 40) - 2; // da 2 giorni fa a 37 giorni avanti
  const ora = 7 + Math.floor(Math.random() * 14); // 7–20
  const minuti = caso([0, 0, 15, 30, 45, 45, 7, 50]);
  const extra = caso(['', '', '', '', " + interval '0.4 seconds'", " + interval '30 seconds'"]);
  return `(((current_date + ${giorno})::timestamp + make_time(${ora}, ${minuti}, 0)) at time zone (select fuso_orario from public.impostazioni_salone))${extra}`;
}

// ---------------------------------------------------------------------------------------------
// Scenari

async function garaStessoOrario({ dati }) {
  // Tutti i clienti vogliono lo stesso orario dello stesso barbiere nello stesso istante.
  const barbiere = dati.barbieri[0];
  const servizio = dati.servizi[1];
  const via = new Date(Date.now() + 3000).toISOString();
  const orario = query(
    `select (((current_date + 3 + (7 + 2 - extract(isodow from current_date + 3)::int) % 7)::timestamp + time '10:00') at time zone 'Europe/Rome')`,
  )[0];
  const sessioni = dati.clienti
    .slice(0, 40)
    .map((cliente) =>
      psql(
        alVia(via) +
          come(
            cliente,
            `insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (${q(barbiere)}, ${q(servizio)}, tstzrange(${q(orario)}, null, '[)'));`,
          ),
      ),
    );
  const esiti = await Promise.all(sessioni);
  const presi = Number(
    query(
      `select count(*) from public.appuntamenti where barbiere_id = ${q(barbiere)} and lower(periodo) = ${q(orario)} and stato = 'prenotato'`,
    )[0],
  );
  const rifiuti = esiti.filter((e) => /niente_sovrapposizioni/.test(e.err)).length;
  const stalli = esiti.filter((e) => /deadlock/.test(e.err)).length;
  verifica(
    stalli === 0,
    '40 clienti sullo stesso orario: nessuno stallo (40P01)',
    `stalli ${stalli}`,
  );
  verifica(
    presi === 1,
    '40 clienti sullo stesso orario nello stesso istante: uno solo lo prende',
    `presi ${presi}, rifiutati per sovrapposizione ${rifiuti}`,
  );
}

async function garaStessoCliente({ dati }) {
  // Lo stesso cliente, da 20 sessioni insieme, prenota lo stesso servizio con barbieri e orari diversi.
  const cliente = dati.clienti[45];
  const servizio = dati.servizi[0];
  const via = new Date(Date.now() + 3000).toISOString();
  const sessioni = Array.from({ length: 20 }, (_, i) => {
    const barbiere = dati.barbieri[i % 4];
    const giorno = 10 + Math.floor(i / 4);
    const orario = `(((current_date + ${giorno} + (7 + 2 - extract(isodow from current_date + ${giorno})::int) % 7)::timestamp + time '11:00') at time zone 'Europe/Rome')`;
    return psql(
      alVia(via) +
        come(
          cliente,
          `insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (${q(barbiere)}, ${q(servizio)}, tstzrange(${orario}, null, '[)'));`,
        ),
    );
  });
  await Promise.all(sessioni);
  const presi = Number(
    query(
      `select count(*) from public.appuntamenti where cliente_id = ${q(cliente)} and servizio_id = ${q(servizio)} and stato = 'prenotato'`,
    )[0],
  );
  verifica(
    presi === 1,
    'lo stesso cliente da 20 sessioni insieme: un solo appuntamento per servizio',
    `presi ${presi}`,
  );

  // Stesso cliente, stesso orario, servizi e barbieri diversi.
  const cliente2 = dati.clienti[46];
  const via2 = new Date(Date.now() + 3000).toISOString();
  const orario = `(((current_date + 4 + (7 + 3 - extract(isodow from current_date + 4)::int) % 7)::timestamp + time '15:00') at time zone 'Europe/Rome')`;
  await Promise.all(
    [0, 1, 2, 3].map((i) =>
      psql(
        alVia(via2) +
          come(
            cliente2,
            `insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (${q(dati.barbieri[i])}, ${q(dati.servizi[i])}, tstzrange(${orario}, null, '[)'));`,
          ),
      ),
    ),
  );
  const insieme = Number(
    query(
      `select count(*) from public.appuntamenti where cliente_id = ${q(cliente2)} and stato = 'prenotato'`,
    )[0],
  );
  verifica(
    insieme === 1,
    'lo stesso cliente non sta su due poltrone nemmeno con 4 sessioni insieme',
    `presi ${insieme}`,
  );
}

async function disdettaDoppia({ dati }) {
  // Il cliente preme "disdici" su 10 dispositivi nello stesso istante.
  const cliente = dati.clienti[47];
  const id = query(`
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (${q(cliente)}, ${q(dati.barbieri[3])}, ${q(dati.servizi[0])}, tstzrange(now() + interval '20 days', now() + interval '20 days 15 minutes'))
returning id;`)[0];
  const via = new Date(Date.now() + 3000).toISOString();
  const esiti = await Promise.all(
    Array.from({ length: 10 }, () =>
      psql(
        alVia(via) + come(cliente, `select public.annulla_appuntamento(${q(id)}) \\g /dev/null`),
      ),
    ),
  );
  const riuscite = esiti.filter((e) => !/ERROR/.test(e.err)).length;
  verifica(
    riuscite === 1,
    '10 disdette simultanee dello stesso appuntamento: ne passa una',
    `riuscite ${riuscite}`,
  );
}

async function eliminaMentrePrenota({ dati }) {
  // Il cliente elimina l'account mentre (da un altro dispositivo) sta prenotando. Alla fine non
  // deve restare nessun appuntamento attivo senza cliente: occuperebbe un orario per nessuno.
  let orfani = 0;
  for (let giro = 0; giro < 15; giro += 1) {
    const cliente = dati.clienti[48 + giro];
    const via = new Date(Date.now() + 1500).toISOString();
    const prenotazioni = Array.from({ length: 6 }, (_, i) => {
      const orario = `(((current_date + ${12 + i} + (7 + 4 - extract(isodow from current_date + ${12 + i})::int) % 7)::timestamp + make_time(${9 + (giro % 4)}, ${(giro * 15) % 60}, 0)) at time zone 'Europe/Rome')`;
      return psql(
        alVia(via) +
          come(
            cliente,
            `insert into public.appuntamenti (barbiere_id, servizio_id, periodo) values (${q(dati.barbieri[i % 4])}, ${q(dati.servizi[i % 4])}, tstzrange(${orario}, null, '[)'));`,
          ),
      );
    });
    const eliminazione = psql(
      alVia(via) +
        come(
          cliente,
          `select pg_sleep(random() * 0.02) \\g /dev/null\nselect public.elimina_account() \\g /dev/null`,
        ),
    );
    await Promise.all([...prenotazioni, eliminazione]);
  }
  orfani = Number(
    query(`select count(*) from public.appuntamenti a join public.barbieri b on b.id = a.barbiere_id
where b.nome like 'Stress %' and a.cliente_id is null and a.cliente_senza_app_id is null and a.stato = 'prenotato' and lower(a.periodo) > now()`)[0],
  );
  verifica(
    orfani === 0,
    "eliminazione dell'account durante prenotazioni in corso: nessun appuntamento futuro resta senza cliente",
    `orfani ${orfani}`,
  );
}

async function fuzzConcorrente({ dati }) {
  // SESSIONI sessioni in parallelo, ognuna con GIRI operazioni a caso: prenotazioni (anche con dati
  // sbagliati), disdette, inserimenti del salone.
  const servizi = dati.servizi;
  const barbieri = dati.barbieri;
  const clienti = dati.clienti.slice(0, 40);
  const lavori = Array.from({ length: SESSIONI }, () => {
    let sql = '';
    for (let i = 0; i < GIRI; i += 1) {
      const tiro = Math.random();
      if (tiro < 0.8) {
        const servizio = Math.random() < 0.03 ? randomUUID() : caso(servizi);
        sql += come(
          caso(clienti),
          `insert into public.appuntamenti (barbiere_id, servizio_id, periodo, prezzo_centesimi, stato) values (${q(caso(barbieri))}, ${q(servizio)}, tstzrange(${orarioCasuale()}, null, '[)'), 0, 'svolto');`,
        );
      } else if (tiro < 0.95) {
        const cliente = caso(clienti);
        sql += come(
          cliente,
          `select public.annulla_appuntamento(id) from public.appuntamenti where cliente_id = ${q(cliente)} and stato = 'prenotato' order by random() limit 1 \\g /dev/null`,
        );
      } else {
        const barbiere = caso(barbieri.slice(0, 4));
        sql += come(
          dati.proprietario,
          `insert into public.appuntamenti (cliente_senza_app_id, barbiere_id, servizio_id, periodo) values (${q(dati.bancoDi(barbiere))}, ${q(barbiere)}, ${q(caso(servizi.slice(0, 4)))}, tstzrange(${orarioCasuale()}, null, '[)'));`,
        );
      }
    }
    return psql(sql);
  });
  const inizio = Date.now();
  const esiti = await Promise.all(lavori);
  const secondi = (Date.now() - inizio) / 1000;
  const errori = conta(esiti.map((e) => e.err).join('\n'));
  const totali = query(
    `select stato, count(*) from public.appuntamenti a join public.barbieri b on b.id = a.barbiere_id where b.nome like 'Stress %' group by stato order by stato`,
  );
  console.log(
    `     ${SESSIONI * GIRI} operazioni in ${secondi.toFixed(1)} s; appuntamenti per stato: ${totali.join(', ')}`,
  );
  console.log('     rifiuti per motivo:');
  for (const [motivo, n] of Object.entries(errori).sort((a, b) => b[1] - a[1]))
    console.log(`       ${n}\t${motivo}`);
  // Dalla 0032 anche il proprietario si ferma alle chiusure ("… è assente in quell'orario").
  // Dalla 0040 il cliente si ferma anche a un orario che lascerebbe un buco ("non è più disponibile").
  const inattesi = Object.keys(errori).filter(
    (m) =>
      !/violates exclusion constraint|L'orario è già passato|Non si può ancora prenotare|Il barbiere non lavora|Orario non previsto|chiuso in questo orario|non fa questo servizio|Servizio inesistente|troppo vicino|Hai già un appuntamento|non si può più disdire|Manca troppo poco|troppe modifiche|è assente in quell'orario|non è più disponibile/.test(
        m,
      ),
  );
  verifica(
    inattesi.length === 0,
    'nessun errore inatteso (solo i rifiuti previsti dalle regole)',
    inattesi.join(' | '),
  );
}

function invarianti({ dati }) {
  // Le regole che devono valere sempre, qualunque cosa sia successa prima.
  const controlli = {
    'nessuna sovrapposizione per barbiere': `
select count(*) from public.appuntamenti a join public.appuntamenti b
  on a.barbiere_id = b.barbiere_id and a.id < b.id and a.periodo && b.periodo
where a.stato <> 'annullato' and b.stato <> 'annullato'`,
    'nessuna sovrapposizione per cliente': `
select count(*) from public.appuntamenti a join public.appuntamenti b
  on a.cliente_id = b.cliente_id and a.id < b.id and a.periodo && b.periodo
where a.stato <> 'annullato' and b.stato <> 'annullato'`,
    'mai due appuntamenti attivi collegati da sostituisce_id': `
select count(*) from public.appuntamenti nuovo join public.appuntamenti vecchio on vecchio.id = nuovo.sostituisce_id
where nuovo.stato <> 'annullato' and vecchio.stato <> 'annullato'`,
    'ogni appuntamento annullato per spostamento ha il suo sostituto, del cliente stesso': `
select count(*) from public.appuntamenti v
where v.motivo_annullamento = 'spostato' and v.cliente_id is not null
  and not exists (select 1 from public.appuntamenti n where n.sostituisce_id = v.id and n.cliente_id = v.cliente_id)`,
    'al massimo un appuntamento futuro per servizio e cliente': `
select count(*) from (
  select cliente_id, servizio_id from public.appuntamenti
  where stato = 'prenotato' and upper(periodo) > now() and cliente_id is not null
  group by 1, 2 having count(*) > 1) x`,
    'prenotazioni dei clienti: prezzo dal servizio, durata del barbiere (0040), stato iniziale corretto': `
select count(*) from public.appuntamenti a join public.servizi s on s.id = a.servizio_id
where a.creato_da = a.cliente_id and (a.prezzo_centesimi <> s.prezzo_centesimi
  or upper(a.periodo) - lower(a.periodo) <> make_interval(mins => private.durata(a.barbiere_id, a.servizio_id))
  or a.stato not in ('prenotato', 'annullato'))`,
    'prenotazioni dei clienti: al minuto esatto, dentro una fascia, sul passo': `
select count(*) from public.appuntamenti a, public.impostazioni_salone imp
where a.creato_da = a.cliente_id and (
  lower(a.periodo) <> date_trunc('minute', lower(a.periodo))
  or not exists (
    -- L'orario che vale quel giorno (base o periodo, 0026). Lo scenario dei periodi cambia
    -- l'orario mentre si prenota: i suoi appuntamenti li controlla lui (stress-periodi.js).
    select 1 from private.fasce_effettive(array[a.barbiere_id],
                                          (lower(a.periodo) at time zone imp.fuso_orario)::date,
                                          (lower(a.periodo) at time zone imp.fuso_orario)::date) o
    where o.inizio <= (lower(a.periodo) at time zone imp.fuso_orario)::time
      and (upper(a.periodo) at time zone imp.fuso_orario) <= o.giorno + o.fine
      and extract(epoch from ((lower(a.periodo) at time zone imp.fuso_orario)::time - o.inizio))::int % (imp.passo_minuti * 60) = 0)
  ) and not exists (select 1 from public.barbieri b where b.id = a.barbiere_id and b.nome = 'Stress Periodi')`,
    'prenotazioni dei clienti: mai durante una chiusura': `
select count(*) from public.appuntamenti a join public.chiusure c
  on (c.barbiere_id is null or c.barbiere_id = a.barbiere_id) and c.periodo && a.periodo
where a.creato_da = a.cliente_id`,
    'prenotazioni dei clienti: barbiere e servizio attivi e abbinati': `
select count(*) from public.appuntamenti a
join public.barbieri b on b.id = a.barbiere_id join public.servizi s on s.id = a.servizio_id
where a.creato_da = a.cliente_id and (not b.attivo or not s.attivo
  or not exists (select 1 from public.barbieri_servizi bs where bs.barbiere_id = b.id and bs.servizio_id = s.id))`,
    'prenotazioni dei clienti: mai dentro il preavviso': `
select count(*) from public.appuntamenti a, public.impostazioni_salone imp
where a.creato_da = a.cliente_id and lower(a.periodo) < a.creato_il + make_interval(mins => imp.minuti_preavviso)`,
    "prenotazioni dei clienti: mai su un'ora locale saltata o ripetuta dal cambio dell'ora": `
select count(*) from public.appuntamenti a, public.impostazioni_salone imp
where a.creato_da = a.cliente_id
  and not private.ora_locale_valida(lower(a.periodo) at time zone imp.fuso_orario, imp.fuso_orario)`,
    'data di disdetta presente solo e sempre sugli annullati': `
select count(*) from public.appuntamenti where (stato = 'annullato') <> (annullato_il is not null)`,
    "nessun account nell'elenco degli eliminati esiste ancora": `
select count(*) from private.account_eliminati e join auth.users u on u.id = e.id`,
    'coda: al massimo un promemoria in attesa per tipo e appuntamento': `
select count(*) from (select 1 from private.coda_notifiche where stato = 'in_attesa'
  and tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima') group by appuntamento_id, tipo having count(*) > 1) x`,
    'coda: nessun promemoria in attesa per un appuntamento annullato, spostato, chiuso o cambiato': `
select count(*) from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
where c.stato = 'in_attesa' and c.tipo in ('promemoria_giorno_prima', 'promemoria_ora_prima')
  and (a.stato <> 'prenotato' or a.periodo <> c.periodo_previsto or a.cliente_id is distinct from c.destinatario_id)`,
    'coda: ogni appuntamento futuro di un cliente con account ha la sua conferma (o il suo spostamento)': `
select count(*) from public.appuntamenti a
where a.cliente_id is not null and a.stato = 'prenotato' and lower(a.periodo) > a.creato_il
  and not exists (select 1 from private.coda_notifiche c where c.appuntamento_id = a.id
                  and c.destinatario_id = a.cliente_id and c.tipo in ('confermata', 'spostata'))`,
    'coda: ogni disdetta del cliente ha il suo messaggio, mai per gli spostamenti': `
select count(*) from public.appuntamenti a
where a.cliente_id is not null and lower(a.periodo) > a.annullato_il
  and ((a.motivo_annullamento = 'disdetta_cliente'
        and not exists (select 1 from private.coda_notifiche c where c.appuntamento_id = a.id and c.tipo = 'disdetta'))
    or (a.motivo_annullamento = 'spostato'
        and exists (select 1 from private.coda_notifiche c where c.appuntamento_id = a.id
                    and c.tipo in ('disdetta', 'annullata_dal_salone', 'spostata'))))`,
    'coda: nessun messaggio per gli appuntamenti al banco, senza account': `
select count(*) from private.coda_notifiche c join public.appuntamenti a on a.id = c.appuntamento_id
where a.cliente_senza_app_id in (select k.id from public.clienti_senza_app k where k.nome = 'Stress banco')`,
    'nessun appuntamento futuro attivo senza cliente né nome': `
select count(*) from public.appuntamenti where cliente_id is null and cliente_senza_app_id is null and stato = 'prenotato' and lower(periodo) > now()`,
  };
  for (const [descrizione, sql] of Object.entries(controlli)) {
    const n = Number(query(sql)[0]);
    verifica(n === 0, `invariante: ${descrizione}`, n ? `${n} violazioni` : '');
  }
}

/**
 * Le corse della fedeltà creano barbieri propri a ogni giro. Prima dei tempi escono dal salone: con
 * decine di colonne in più si misurerebbe un salone che non esiste.
 */
function congedaBarbieriFedelta() {
  query(`
create temporary table congedati as select id from public.barbieri
where nome like 'Stress Fedeltà%' or nome like 'Stress Conferma%' or nome like 'Stress Collega%'
   or nome like 'Stress Poltrona%';
update public.barbieri set attivo = false where id in (select id from congedati);
delete from public.orari_settimanali where barbiere_id in (select id from congedati);`);
}

function prestazioni({ dati }) {
  // Quasi due anni di storico (20.000 appuntamenti passati) e i tempi delle query più frequenti.
  query(`
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, stato)
select (array[${dati.clienti.slice(0, 40).map(q).join(',')}]::uuid[])[1 + (i % 40)],
       (array[${dati.barbieri.slice(0, 4).map(q).join(',')}]::uuid[])[1 + (i % 4)],
       ${q(dati.servizi[1])},
       tstzrange(t, t + interval '30 minutes'),
       'svolto'
from (select i, date_trunc('day', now()) - interval '700 days' + (i / 32) * interval '1 day'
             + interval '9 hours' + ((i % 32) / 4) * interval '30 minutes' as t
      from generate_series(0, 19999) i) x;`);
  const misura = (utente, sql) =>
    misuraEntro(soglia(100), () => mediana(tempiDa(query(come(utente, copioneTempi(sql))))));
  const cliente = dati.clienti[1];
  const delCliente = misura(
    cliente,
    `select id, periodo, stato from public.appuntamenti where cliente_id = '${cliente}' order by periodo desc limit 20`,
  );
  const settimana = misura(
    dati.proprietario,
    `select count(*) from public.appuntamenti where periodo && tstzrange(now(), now() + interval '7 days')`,
  );
  const profili = misura(dati.proprietario, `select count(*) from public.profili`);
  console.log(`     storico: ${query(`select count(*) from public.appuntamenti`)[0]} appuntamenti`);
  console.log(
    `     appuntamenti del cliente: ${delCliente.ms} ms; agenda di una settimana (proprietario): ${settimana.ms} ms; elenco profili: ${profili.ms} ms`,
  );
  verifica(
    delCliente.ok && settimana.ok && profili.ok,
    'query frequenti sotto i 100 ms con 20.000 appuntamenti di storico',
    [delCliente, settimana, profili].map((t) => t.dettaglio).join('; '),
  );
}

async function main() {
  console.log(
    `Prova di robustezza del database (${CONTAINER}), ${SESSIONI} sessioni × ${GIRI} operazioni\n`,
  );
  const dati = prepara(176);
  // Il limite contro gli abusi (T2-06) fermerebbe i clienti che prenotano centinaia di volte
  // nelle prove: si alza al massimo e si rimette com'era alla fine. Lo scenario del limite lo
  // riabbassa da sé.
  const limite = query('select max_modifiche_giornaliere from public.impostazioni_salone')[0];
  query('update public.impostazioni_salone set max_modifiche_giornaliere = 100;');
  try {
    const aiuti = { dati, psql, query, come, q, verifica, conta, contenitore: CONTAINER };
    // Uno alla volta, in quest'ordine: le invarianti e i tempi leggono ciò che lasciano gli altri.
    const scenari = [
      garaStessoOrario,
      garaStessoCliente,
      disdettaDoppia,
      eliminaMentrePrenota,
      fuzzConcorrente,
      contattiConcorrenti,
      salvataggiConVersione,
      fotoInParallelo,
      scaricoDeiDati,
      eliminazioniInParallelo,
      equivalenza,
      orariSottoCarico,
      periodiSottoCarico,
      spostamentiInParallelo,
      dispositiviInParallelo,
      codaInParallelo,
      ordineLockTelefoni,
      inattiviInParallelo,
      staffInParallelo,
      schedeInParallelo,
      puliziaEPrenotazioni,
      operazioniSalone,
      orarioSottoCarico,
      tieniSottoCarico,
      disattivazioneSottoCarico,
      accessiInParallelo,
      modificheSalone,
      tempoRealeSottoCarico,
      chiusureSottoCarico,
      serviziSottoCarico,
      serieSottoCarico,
      durataSottoCarico,
      budgetEmailSottoCarico,
      notificheFedelta,
      avvisiSottoCarico,
      staffEliminatoInCorsa,
      registrazioneConAuth,
      consensiSottoCarico,
      contenutiSottoCarico,
      passwordMaiConfermata,
      avvisiClientiSottoCarico,
      avvisiInCodaSottoCarico,
      fedeltaSottoCarico,
      confermaSottoCarico,
      premioSottoCarico,
      collegamentoInCorsa,
      collegaInPoltrona,
      invarianti,
      congedaBarbieriFedelta,
      prestazioni,
      prestazioniOrari,
      prestazioniPeriodi,
      prestazioniAgenda,
      prestazioniRicerca,
      prestazioniSalvaOrario,
      prestazioniConferma,
      prestazioniPremio,
      prestazioniCollegamento,
      prestazioniFedelta,
      prestazioniContenuti,
      prestazioniAvvisiClienti,
      numeriSottoCarico,
      calendariSottoCarico,
      erroriSottoCarico,
      revocheAppleInCorsa,
      secondoFattoreConAuth,
      secondoFattoreInCorsa,
    ];
    const scelti = scenari.filter(
      (s) => !SOLO || SOLO.some((parte) => s.name.toLowerCase().includes(parte)),
    );
    if (scelti.length === 0)
      throw new Error(`nessuno scenario contiene "${process.env.STRESS_SOLO}"`);
    for (const scenario of scelti) {
      // Gli account eliminati dallo scenario prima lasciano le loro email nel conto di oggi (0092).
      query('delete from private.email_di_righe_tolte;');
      await scenario(aiuti);
    }
  } finally {
    query(`update public.impostazioni_salone set max_modifiche_giornaliere = ${Number(limite)};`);
    pulisci(dati);
    query('delete from private.email_di_righe_tolte;');
  }
  console.log(problemi ? `\n${problemi} controlli falliti` : '\nTutti i controlli sono passati');
  process.exit(problemi ? 1 : 0);
}

main().catch((errore) => {
  console.error(errore);
  try {
    pulisci();
  } catch {
    // la pulizia è best effort: il prossimo avvio ripulisce comunque
  }
  process.exit(1);
});
