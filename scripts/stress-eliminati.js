// Prova di robustezza dell'elenco degli account eliminati (migrazione 0016, VPS-05): eliminazioni
// in parallelo dall'app, anche due volte dallo stesso cliente (due dispositivi), insieme a
// eliminazioni dal pannello. Ogni account eliminato deve finire nell'elenco una volta sola, e
// nessun account dell'elenco deve esistere ancora. Dalla 0028 ogni cliente ha anche un
// appuntamento futuro e un telefono, e un postino chiude i suoi messaggi nel frattempo: dopo,
// nessun appuntamento futuro resta prenotato senza cliente (anche eliminando dal pannello), e i
// lock di telefoni, appuntamenti e coda non vanno in stallo. La lancia scripts/stress-db.js.
'use strict';

async function eliminazioniInParallelo({ dati, psql, query, come, q, verifica }) {
  // Clienti 124–129: solo di questo scenario (63–69 li elimina già lo scarico dei dati,
  // 118–123 li usa la prova della revisione).
  const clienti = dati.clienti.slice(124, 130);
  const dalPannello = clienti.slice(0, 2);
  const dallApp = clienti.slice(2);
  const lista = clienti.map(q).join(',');
  const presenti = Number(query(`select count(*) from auth.users where id in (${lista})`)[0]);
  // Un appuntamento futuro (inserito dal salone, a giorni diversi per non sovrapporsi) e un
  // telefono per ciascuno: con i promemoria pronti da spedire, il postino li prende insieme alle
  // eliminazioni.
  query(
    clienti
      .map(
        (c, i) => `
insert into public.appuntamenti (cliente_id, barbiere_id, servizio_id, periodo)
select ${q(c)}, b.id, s.id, tstzrange(date_trunc('hour', now()) + make_interval(days => ${300 + i}), null, '[)')
from public.barbieri b, public.servizi s where b.nome = 'Stress A' and s.nome = 'Stress 30';
insert into public.dispositivi_notifiche (utente_id, token, piattaforma)
values (${q(c)}, ${q(`ExponentPushToken[stress-eliminati-${i}-${Date.now()}]`)}, 'android');
update private.coda_notifiche set invia_dopo = now() - interval '1 minute', previsto_il = now()
where destinatario_id = ${q(c)} and stato = 'in_attesa';`,
      )
      .join('\n'),
  );
  const via = new Date(Date.now() + 2000).toISOString();
  const alVia = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  // Il postino: prende i lotti e li chiude come fa il servizio, ogni passo nella sua transazione
  // (prendi_lotto, poi una segna_inviata per riga, che blocca i telefoni prima della riga).
  const postino = `${alVia}
do $$
declare
  lotto jsonb;
  r jsonb;
begin
  for giro in 1..20 loop
    select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) into lotto from private.prendi_lotto(50) l;
    commit;
    for r in select * from jsonb_array_elements(lotto) loop
      perform private.segna_inviata((r->>'id')::bigint, (r->>'presa')::uuid,
        coalesce((select jsonb_agg(jsonb_build_object('dispositivo_id', d->>'dispositivo_id', 'ticket', 'stress-' || (r->>'id') || '-' || n))
                  from jsonb_array_elements(r->'dispositivi') with ordinality as x (d, n)), '[]'::jsonb));
      commit;
    end loop;
    perform pg_sleep(0.01);
  end loop;
end $$;`;
  const sessioni = [
    // Ogni cliente preme "Elimina account" da due dispositivi insieme.
    ...dallApp.flatMap((c) => [
      psql(alVia + come(c, 'select public.elimina_account() \\g /dev/null')),
      psql(alVia + come(c, 'select public.elimina_account() \\g /dev/null')),
    ]),
    // Il salone elimina dal pannello mentre il cliente elimina dall'app.
    ...dalPannello.flatMap((c) => [
      psql(`${alVia}delete from auth.users where id = ${q(c)};`),
      psql(alVia + come(c, 'select public.elimina_account() \\g /dev/null')),
    ]),
    psql(postino),
  ];
  const esiti = await Promise.all(sessioni);
  // Il salone che elimina dal pannello mentre il cliente elimina dall'app può andare in stallo:
  // il pannello blocca l'account e poi, a cascata, il profilo; l'app blocca prima il profilo e poi
  // l'account. Postgres interrompe una delle due e l'altra elimina l'account: il risultato è lo
  // stesso, e qui si controlla proprio quello. Ogni altro errore è un problema.
  // Lo stallo è ammesso solo nelle coppie pannello + app (le ultime sessioni dell'elenco).
  const primaDelPannello = dallApp.length * 2;
  const dopoIlPannello = primaDelPannello + dalPannello.length * 2;
  const stallo = (e, i) =>
    i >= primaDelPannello && i < dopoIlPannello && /deadlock detected/.test(e.err);
  const stalli = esiti.filter(stallo).length;
  const errori = esiti.filter((e, i) => /ERROR/.test(e.err) && !stallo(e, i)).map((e) => e.err);
  const [rimasti, annotati, doppi, fantasmi, codaOrfana] = query(`
select (select count(*) from auth.users where id in (${lista})),
       (select count(*) from private.account_eliminati where id in (${lista})),
       (select count(*) - count(distinct id) from private.account_eliminati),
       (select count(*) from public.appuntamenti a join public.barbieri b on b.id = a.barbiere_id
        where b.nome = 'Stress A' and a.cliente_id is null and a.cliente_senza_app_id is null
          and a.stato = 'prenotato' and lower(a.periodo) > now()),
       (select count(*) from private.coda_notifiche where destinatario_id in (${lista}));`)[0]
    .split('|')
    .map(Number);
  verifica(
    presenti === clienti.length &&
      rimasti === 0 &&
      annotati === clienti.length &&
      doppi === 0 &&
      fantasmi === 0 &&
      codaOrfana === 0 &&
      errori.length === 0,
    "eliminazioni in parallelo (app due volte, app e pannello insieme, postino al lavoro): ogni account eliminato è nell'elenco una volta sola, nessun appuntamento futuro resta senza cliente",
    `presenti prima ${presenti}/${clienti.length}, stalli risolti ${stalli}, rimasti ${rimasti}, annotati ${annotati}/${clienti.length}, doppi ${doppi}, appuntamenti fantasma ${fantasmi}, messaggi rimasti ${codaOrfana}, errori ${errori.join(' / ')}`,
  );
}

module.exports = { eliminazioniInParallelo };
