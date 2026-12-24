// Prova di robustezza degli account inattivi (migrazione 0029, T2-13). Tre corse:
// 1. due pulizie notturne insieme (timer e lancio a mano): un solo avviso per account;
// 2. due postini insieme: ogni avviso preso e spedito una volta sola;
// 3. la pulizia che elimina mentre alcuni clienti rientrano nell'app (accesso, rinnovo della
//    sessione, telefono registrato), altri eliminano l'account da soli e altri ricevono un
//    appuntamento dal salone: nessuno stallo che resti, ogni account eliminato annotato una volta,
//    nessun appuntamento futuro senza cliente, chi è rientrato prima della pulizia resta;
// 4. tempo della pulizia con le eliminazioni sospese, sotto una soglia.
// La lancia scripts/stress-db.js.
'use strict';

async function inattiviInParallelo({ dati, psql, query, come, q, verifica }) {
  // Clienti 160–171: solo di questo scenario.
  const clienti = dati.clienti.slice(160, 172);
  const lista = clienti.map(q).join(',');
  const rientrano = clienti.slice(0, 3);
  const siEliminano = clienti.slice(3, 6);
  const alBanco = clienti.slice(6, 9);
  const rientratiPrima = clienti.slice(9, 10);
  const lasciati = clienti.slice(10);

  // Fermi da 30 mesi, email confermata, un appuntamento vecchio ciascuno.
  query(`
update auth.users
set created_at = now() - interval '30 months', updated_at = now() - interval '30 months',
    last_sign_in_at = now() - interval '30 months', email_confirmed_at = now() - interval '30 months'
where id in (${lista});
set session_replication_role = replica;
update public.profili set aggiornato_il = now() - interval '30 months' where id in (${lista});
delete from public.dispositivi_notifiche where utente_id in (${lista});
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo, prezzo_centesimi, stato)
select c, b.id, s.id,
  tstzrange(now() - interval '30 months' - make_interval(hours => n::int), now() - interval '30 months' - make_interval(hours => n::int) + interval '30 minutes', '[)'),
  1801, 'svolto'
from unnest(array[${lista}]::uuid[]) with ordinality as x (c, n), public.barbieri b, public.servizi s
where b.nome = 'Stress A' and s.nome = 'Stress 30';
set session_replication_role = origin;
-- Con i trigger spenti gli appuntamenti svolti sono nati senza timbro: lo recupera la funzione della 0053.
select private.riempi_carte();
create table if not exists private.stress_invii (utente_id uuid not null);
truncate private.stress_invii;`);

  // 1. Due pulizie insieme.
  let via = new Date(Date.now() + 1500).toISOString();
  const alVia = (v) =>
    `select pg_sleep(greatest(0, extract(epoch from (${q(v)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  const pulizia = (v) => `${alVia(v)}select private.gestisci_account_inattivi() \\g /dev/null\n`;
  const prima = await Promise.all([psql(pulizia(via)), psql(pulizia(via))]);
  const [avvisi, doppi] = query(`
select (select count(*) from private.avvisi_inattivita where utente_id in (${lista}) and stato = 'in_attesa'),
       (select count(*) - count(distinct utente_id) from private.avvisi_inattivita)`)[0]
    .split('|')
    .map(Number);
  const erroriPrima = prima.filter((e) => /ERROR/.test(e.err)).map((e) => e.err);
  verifica(
    avvisi === clienti.length && doppi === 0 && erroriPrima.length === 0,
    'account inattivi: due pulizie notturne insieme creano un solo avviso per account',
    `avvisi ${avvisi}/${clienti.length}, doppi ${doppi}, errori ${erroriPrima.join(' / ')}`,
  );

  // 2. Due postini insieme, un avviso per volta, ogni passo nella sua transazione.
  via = new Date(Date.now() + 1500).toISOString();
  const postino = `${alVia(via)}
do $$
declare
  a record;
begin
  for giro in 1..30 loop
    select * into a from private.prendi_avvisi_inattivita(1);
    commit;
    exit when a.utente_id is null;
    insert into private.stress_invii values (a.utente_id);
    perform pg_sleep(0.005);
    perform private.segna_avviso_inattivita(a.utente_id, a.presa, 'inviato');
    commit;
  end loop;
end $$;`;
  const spedizioni = await Promise.all([psql(postino), psql(postino)]);
  const [inviati, invii, inviiDoppi] = query(`
select (select count(*) from private.avvisi_inattivita where utente_id in (${lista}) and stato = 'inviato'),
       (select count(*) from private.stress_invii where utente_id in (${lista})),
       (select count(*) - count(distinct utente_id) from private.stress_invii)`)[0]
    .split('|')
    .map(Number);
  const erroriPostino = spedizioni.filter((e) => /ERROR/.test(e.err)).map((e) => e.err);
  verifica(
    inviati === clienti.length &&
      invii === clienti.length &&
      inviiDoppi === 0 &&
      erroriPostino.length === 0,
    'account inattivi: due postini insieme spediscono ogni avviso una volta sola',
    `inviati ${inviati}/${clienti.length}, email ${invii}, doppie ${inviiDoppi}, errori ${erroriPostino.join(' / ')}`,
  );

  // 3. Data passata: la pulizia elimina mentre i clienti fanno altro.
  query(
    `update private.avvisi_inattivita set cancellazione_dal = now() - interval '1 minute' where utente_id in (${lista});
update auth.users set last_sign_in_at = now() where id in (${rientratiPrima.map(q).join(',')});`,
  );
  // I tre modi di rientrare che Auth e l'app lasciano nel database.
  const rientro = [
    (c) => `update auth.users set last_sign_in_at = now() where id = ${q(c)};`,
    (c) =>
      `insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at)
values (gen_random_uuid(), ${q(c)}, now() - interval '30 months', now() - interval '30 months', now() at time zone 'UTC');`,
    (c) =>
      `insert into public.dispositivi_notifiche (utente_id, token, piattaforma, ultimo_uso)
select ${q(c)}, 'ExponentPushToken[stress-rientro-' || left(${q(c)}, 8) || ']', 'android', now()
where exists (select 1 from auth.users where id = ${q(c)});`,
  ];
  via = new Date(Date.now() + 2000).toISOString();
  const sessioni = [
    psql(pulizia(via)),
    // Rientro nell'app: accesso, rinnovo della sessione, telefono che si registra.
    ...rientrano.map((c, i) => psql(alVia(via) + rientro[i](c))),
    // Il cliente elimina l'account da solo nello stesso istante.
    ...siEliminano.map((c) =>
      psql(alVia(via) + come(c, 'select public.elimina_account() \\g /dev/null')),
    ),
    // Il salone gli segna un appuntamento al banco per la settimana prossima.
    ...alBanco.map((c, i) =>
      psql(`${alVia(via)}insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select ${q(c)}, b.id, s.id, tstzrange(date_trunc('hour', now()) + make_interval(days => ${400 + i}), null, '[)')
from public.barbieri b, public.servizi s where b.nome = 'Stress A' and s.nome = 'Stress 30';`),
    ),
  ];
  const esiti = await Promise.all(sessioni);
  // L'appuntamento al banco per un account appena eliminato fallisce sulla chiave esterna: è giusto.
  // Lo stesso per la sessione o il telefono di un account eliminato un istante prima.
  const ammesso = (e) => /appuntamenti_cliente_id_fkey|violates foreign key constraint/.test(e);
  const errori = esiti
    .flatMap((e) => e.err.split('\n'))
    .filter((r) => /ERROR/.test(r) && !ammesso(r));
  // Un secondo giro toglie gli avvisi di chi è rimasto perché attivo.
  query('select private.gestisci_account_inattivi();');
  const [
    restano,
    annotati,
    doppiEliminati,
    fantasmi,
    avvisiRimasti,
    nonAnonimi,
    lasciatiVivi,
    eliminatiDaSoli,
    rimastiPrima,
  ] = query(`
select (select count(*) from auth.users where id in (${lista})),
       (select count(*) from private.account_eliminati where id in (${lista})),
       (select count(*) - count(distinct id) from private.account_eliminati),
       (select count(*) from public.appuntamenti a join public.barbieri b on b.id = a.barbiere_id
        where b.nome = 'Stress A' and a.cliente_id is null and a.cliente_senza_app_id is null
          and a.stato = 'prenotato' and lower(a.periodo) > now()),
       (select count(*) from private.avvisi_inattivita where utente_id in (${lista})),
       (select count(*) from public.appuntamenti where prezzo_centesimi = 1801 and cliente_id is null and cliente_senza_app_id is not null),
       (select count(*) from auth.users where id in (${lasciati.map(q).join(',')})),
       (select count(*) from auth.users where id in (${siEliminano.map(q).join(',')})),
       (select count(*) from auth.users where id in (${rientratiPrima.map(q).join(',')}))`)[0]
    .split('|')
    .map(Number);
  verifica(
    errori.length === 0 &&
      restano + annotati === clienti.length &&
      doppiEliminati === 0 &&
      fantasmi === 0 &&
      avvisiRimasti === 0 &&
      lasciatiVivi === 0 &&
      eliminatiDaSoli === 0 &&
      rimastiPrima === rientratiPrima.length &&
      nonAnonimi === 0,
    "account inattivi: eliminazione notturna insieme a rientri, eliminazioni dall'app e appuntamenti al banco: nessun errore, ogni eliminato annotato una volta, nessun appuntamento futuro senza cliente, chi è rientrato prima resta",
    `restano ${restano}, rientrati prima rimasti ${rimastiPrima}/${rientratiPrima.length}, eliminati ${annotati}, doppi ${doppiEliminati}, appuntamenti fantasma ${fantasmi}, avvisi rimasti ${avvisiRimasti}, nomi non tolti ${nonAnonimi}, inattivi non eliminati ${lasciatiVivi}, errori ${errori.join(' / ')}`,
  );
  query('drop table if exists private.stress_invii;');

  // 4. Tempo della pulizia, con le eliminazioni sospese (non cambia niente): misura il costo di
  //    ultima_attivita su tutti gli account, che cresce con il salone.
  const ms = Number(
    query(`
do $$ begin perform set_config('stress.inizio', clock_timestamp()::text, false); end $$;
select private.gestisci_account_inattivi(false) \\g /dev/null
select round(extract(epoch from clock_timestamp() - current_setting('stress.inizio')::timestamptz) * 1000);`).pop(),
  );
  const utenti = Number(query('select count(*) from auth.users;')[0]);
  verifica(
    ms < 1000,
    `account inattivi: la pulizia notturna su ${utenti} account sotto 1 s (${ms} ms, soglia 1000 ms)`,
    `${ms} ms`,
  );
}

module.exports = { inattiviInParallelo };
