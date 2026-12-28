// Prova di robustezza del registro degli errori dell'app (migrazione 0101), chiamata da
// scripts/stress-db.js: otto sessioni che scrivono errori senza fermarsi mentre un cliente prenota.
// I tetti tengono anche in parallelo e la prenotazione resta nei tempi. I casi rari sono in pgTAP.
'use strict';

const { randomUUID } = require('node:crypto');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

// Il registro non dice di chi è una riga: le nostre si riconoscono da una versione che non esiste.
const VERSIONE = '9999.0.0';
const PULIZIA = `delete from private.errori_app where versione = '${VERSIONE}';
delete from auth.users where email = 'errori@stress.test';`;
const SESSIONI = 8;
const SECONDI = 12;
// Lo stesso limite di una prenotazione sul database locale, con e senza errori in arrivo.
const LIMITE_MS = 40;

/** Una sessione che scrive senza fermarsi, una transazione per errore come fa l'API. */
const raffica = (codice) => `set role anon;
do $$
declare
  fine constant timestamptz := clock_timestamp() + interval '${SECONDI} seconds';
begin
  while clock_timestamp() < fine loop
    perform public.registra_errore('${codice}', '/prenota', '${VERSIONE}', 'android 16');
    commit;
  end loop;
end;
$$;`;

async function erroriSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  // Un cliente suo: gli scenari prima eliminano account e lasciano appuntamenti agli altri.
  const cliente = randomUUID();
  // Prenota davvero (tutti i controlli e i trigger) e torna indietro, così si può ripetere.
  const prenota = () =>
    tempiDa(
      query(
        `create function pg_temp.prova() returns text language plpgsql as $$
begin
  insert into public.appuntamenti (barbiere_id, servizio_id, periodo)
  values (${q(dati.barbieri[0])}, ${q(dati.servizi[0])}, tstzrange(
    ((current_date + 45 + (9 - extract(isodow from current_date + 45)::int) % 7)::timestamp + time '10:00') at time zone 'Europe/Rome', null, '[)'));
  raise exception 'indietro' using errcode = 'ZZ001';
exception when sqlstate 'ZZ001' then return 'fatta';
end;
$$;
${come(cliente, copioneTempi('select pg_temp.prova();', { volte: 31 }).replaceAll('; \\g', ' \\g'))}`,
        ['-tA'],
      ),
    );
  query(`${PULIZIA}
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (${q(cliente)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'errori@stress.test', '{}', '{}', now(), now());`);
  try {
    const ferma = misuraEntro(soglia(LIMITE_MS), () => mediana(prenota()));
    const codici = ['server', 'tempo_scaduto', 'schermata_rotta', 'rete'];
    const inCorso = Array.from({ length: SESSIONI }, (_, i) =>
      psql(raffica(codici[i % codici.length])),
    );
    await new Promise((fatto) => setTimeout(fatto, 1500));
    const sottoCarico = misuraEntro(soglia(LIMITE_MS), () => mediana(prenota()));
    const errori = conta((await Promise.all(inCorso)).map((e) => e.err).join('\n'));
    verifica(
      ferma.ok && sottoCarico.ok,
      'errori: prenotare resta nei tempi mentre otto sessioni scrivono errori senza fermarsi',
      `da ${ferma.ms} a ${sottoCarico.ms} ms, soglia ${soglia(LIMITE_MS)} ms`,
    );
    // Il tetto si guarda senza lock: può sforare al più di una riga per ogni altra sessione insieme.
    const [massimi] = query(`
select coalesce(max(n), 0) || '|' || coalesce(max(m), 0) || '|' || count(*) from (
  select sum(count(*)) over (partition by minuto) as n, count(*) as m
  from private.errori_app where versione = '${VERSIONE}' group by minuto, codice) x`);
    const [alMinuto, perCodice] = massimi.split('|').map(Number);
    verifica(
      Object.keys(errori).length === 0 &&
        alMinuto >= 50 &&
        alMinuto < 60 + SESSIONI &&
        perCodice < 20 + SESSIONI,
      'errori: i tetti al minuto tengono anche in parallelo, senza stalli',
      `${alMinuto} in tutto, ${perCodice} per codice ${JSON.stringify(errori)}`,
    );
  } finally {
    query(`${PULIZIA}\ndelete from private.account_eliminati where id = ${q(cliente)};`);
  }
}

module.exports = { erroriSottoCarico };
