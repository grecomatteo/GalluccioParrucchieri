// Scenario della prova di robustezza per le notifiche della fedeltà (migrazione 0065), chiamato da
// scripts/stress-db.js. Usa clienti suoi (carta-N@stress.test) e un giorno lontano (300), che
// nessun altro scenario tocca.
//
// - Sei postini accodano insieme il promemoria della stessa giornata: una riga per proprietario.
// - Carte che si riempiono e si svuotano, mentre due postini prendono e chiudono i messaggi e metà
//   dei clienti elimina l'account: nessuno stallo, un messaggio per premio, nessuna riga orfana e
//   nessun premio tolto annunciato.
// Tempo: il giro a vuoto del promemoria (ogni 5 minuti, per sempre) sotto 5 ms, con lo storico degli
// altri scenari.
'use strict';

const CLIENTI = 12;
const GIRI = 25;

const alVia = (q, istante) =>
  `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;

async function notificheFedelta({ dati, psql, query, come, q, verifica }) {
  const [fuso, timbri] = query(
    `select fuso_orario || '|' || carta_timbri from public.impostazioni_salone`,
  )[0].split('|');
  const clienti =
    query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'carta-' || g || '@stress.test', '{"nome":"Stress"}', '{}', now(), now()
from generate_series(1, ${CLIENTI}) g returning id;`);
  const elenco = clienti.map(q).join(',');
  const [a] = dati.barbieri;
  const [, s30] = dati.servizi;
  try {
    // 1. Sei postini sulla stessa giornata, finita da un minuto.
    const app =
      query(`insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
values (${q(clienti[0])}, ${q(a)}, ${q(s30)}, tstzrange(current_date + 300 + time '21:00', null)) returning id;`)[0];
    const adesso = `(select upper(periodo) + interval '1 minute' from public.appuntamenti where id = ${q(app)})`;
    const via = new Date(Date.now() + 1200).toISOString();
    const accodati = await Promise.all(
      Array.from({ length: 6 }, () =>
        psql(
          alVia(q, via) + `select private.accoda_promemoria_conferma_alle(${adesso});\n`.repeat(20),
          ['-tA'],
        ),
      ),
    );
    const nati = accodati
      .flatMap((e) => e.out.split('\n').filter(Boolean).map(Number))
      .reduce((x, y) => x + y, 0);
    const [righe, proprietari] =
      query(`select count(*) || '|' || (select count(*) from public.ruoli_utente r
  join public.profili p on p.id = r.utente_id where r.ruolo = 'proprietario' and p.avvisi_staff_fine_giornata)
from private.coda_notifiche where giornata > current_date + 290`)[0]
        .split('|')
        .map(Number);
    const erroriAccoda = accodati.filter((e) => /ERROR/.test(e.err)).length;
    verifica(
      erroriAccoda === 0 && righe === proprietari && nati === righe && righe > 0,
      'sei postini accodano la stessa giornata: un promemoria per proprietario',
      `righe ${righe}, proprietari ${proprietari}, dichiarate ${nati}, errori ${erroriAccoda}`,
    );
    query(`delete from private.coda_notifiche where giornata > current_date + 290;
delete from public.appuntamenti where id = ${q(app)};`);

    // 2. Carte, postini ed eliminazioni insieme. Un fuso in cui adesso è mezzogiorno, altrimenti
    //    di sera i premi aspetterebbero le nove. I dieci minuti si tolgono da una sessione a parte.
    const scarto = 12 - new Date().getUTCHours();
    query(`update public.impostazioni_salone set fuso_orario = 'Etc/GMT${scarto > 0 ? '-' : '+'}${Math.abs(scarto)}';
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
select x, 'ExponentPushToken[stress-carta-' || n || '-a1b2c3]', 'ios' from unnest(array[${elenco}]::uuid[]) with ordinality u (x, n);`);
    const via2 = new Date(Date.now() + 1500).toISOString();
    const muovi = (c, n) =>
      `select public.salone_muovi_timbri(${q(c)}, ${n}, gen_random_uuid()) \\g /dev/null\n`;
    const postino = `drop table if exists lotto;
create temp table lotto as select * from private.prendi_lotto(5) where tipo::text = 'premio_pronto';
select format('select private.segna_inviata(%s, %L)', l.id, l.presa) from lotto l \\gexec
select pg_sleep(0.03) \\g /dev/null
`.repeat(40);
    const corse = await Promise.all([
      ...clienti.map((c) =>
        psql(
          alVia(q, via2) +
            come(dati.proprietario, muovi(c, timbri) + (muovi(c, -1) + muovi(c, 1)).repeat(GIRI)),
        ),
      ),
      psql(postino.replace(/^/, alVia(q, via2))),
      psql(postino.replace(/^/, alVia(q, via2))),
      psql(
        alVia(q, via2) +
          `update private.coda_notifiche set invia_dopo = now(), previsto_il = now()
where id in (select id from private.coda_notifiche where premio_id is not null and stato = 'in_attesa' and invia_dopo > now() for update skip locked);
select pg_sleep(0.02) \\g /dev/null
`.repeat(40),
      ),
      ...clienti
        .slice(CLIENTI / 2)
        .map((c, i) =>
          psql(
            alVia(q, via2) +
              come(
                c,
                `select pg_sleep(${0.05 + i * 0.05}) \\g /dev/null\nselect public.elimina_account() \\g /dev/null`,
              ),
          ),
        ),
    ]);
    // Dopo l'eliminazione i timbri di quel cliente sono rifiutati (non_trovato): è giusto così.
    const storti = corse
      .flatMap((e) => e.err.split('\n'))
      .filter((r) => /ERROR/.test(r) && !/[Cc]liente|aborted/.test(r));
    for (const r of storti.slice(0, 3)) console.log(`       ${r}`);
    const [premi, messaggi, orfani, eliminati, inviati] = query(`select concat_ws('|',
  (select count(*) from public.premi p join public.carte k on k.id = p.carta_id where k.cliente_id in (${elenco}) and p.stato = 'pronto'),
  (select count(distinct c.premio_id) from private.coda_notifiche c join public.premi p on p.id = c.premio_id and p.stato = 'pronto' where c.destinatario_id in (${elenco})),
  (select count(*) from private.coda_notifiche c where c.destinatario_id in (${elenco}) and not exists (select 1 from public.profili p where p.id = c.destinatario_id)),
  (select ${CLIENTI} - count(*) from auth.users where id in (${elenco})),
  (select count(*) from private.coda_notifiche where destinatario_id in (${elenco}) and stato = 'inviata'))`)[0]
      .split('|')
      .map(Number);
    verifica(
      storti.length === 0 &&
        premi === CLIENTI / 2 &&
        messaggi === premi &&
        orfani === 0 &&
        inviati > 0,
      'carte che si riempiono, postini e account eliminati insieme: un messaggio per premio, nessuno stallo',
      `errori ${storti.length}, premi pronti ${premi}, annunciati ${messaggi}, righe orfane ${orfani}, account eliminati ${eliminati}, inviate ${inviati}`,
    );

    // 3. Il giro a vuoto.
    const tempi = query(`\\timing on
${'select private.accoda_promemoria_conferma();\n'.repeat(21)}`)
      .map((r) => /^Time: ([\d.]+) ms/.exec(r)?.[1])
      .filter(Boolean)
      .map(Number)
      .sort((x, y) => x - y);
    const mediana = tempi[10] ?? Infinity;
    verifica(
      mediana < 5,
      'accoda_promemoria_conferma, giro ogni 5 minuti: sotto 5 ms',
      `mediana ${mediana} ms`,
    );
  } finally {
    query(`update public.impostazioni_salone set fuso_orario = ${q(fuso)};
delete from private.coda_notifiche where destinatario_id in (${elenco}) or giornata is not null;
delete from public.appuntamenti where cliente_id in (${elenco});
delete from auth.users where id in (${elenco});
delete from private.account_eliminati where id in (${elenco});`);
  }
}

module.exports = { notificheFedelta };
