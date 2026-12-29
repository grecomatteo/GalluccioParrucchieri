// Prova di robustezza del secondo fattore dello staff (migrazione 0103), chiamata da
// scripts/stress-db.js. Con Auth vero (HTTP): iscrizione, accesso, tentativi con la sola password,
// telefono rubato. In parallelo: telefoni che si registrano mentre cambiano ruolo e obbligo, account
// azzerati mentre si usano. I casi rari di una sessione sola sono in pgTAP.
// L'obbligo vale per tutto il database locale: si accende solo durante la prova e poi torna com'era.
'use strict';

const { createHmac, randomUUID } = require('node:crypto');
const { stackLocale } = require('./stress-salone');
const { alVia, tra, righeErrore } = require('./stress-fedelta');

const NOSTRI = `(select id from auth.users where email like '%@fattore.stress.test')`;
const PULIZIA = `create temp table nostri as select id from auth.users where email like '%@fattore.stress.test';
delete from private.storico_staff where utente_id in (select id from nostri) or fatto_da in (select id from nostri);
delete from auth.users where id in (select id from nostri);
delete from public.barbieri where nome like 'Fattore Stress%';
delete from private.account_eliminati where id in (select id from nostri);`;
const PASSWORD = 'Secondo-Fattore-2026!';

/** Il codice di sei cifre dell'app di autenticazione (RFC 6238, 30 secondi, SHA-1). */
function codiceTotp(segreto, adesso = Date.now()) {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bit = [...segreto.replace(/=+$/, '')]
    .map((c) => alfabeto.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const chiave = Buffer.from(bit.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const passo = Buffer.alloc(8);
  passo.writeBigUInt64BE(BigInt(Math.floor(adesso / 30_000)));
  const h = createHmac('sha1', chiave).update(passo).digest();
  const da = h[19] & 15;
  return String((h.readUInt32BE(da) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const conObbligo = async (query, lavoro) => {
  const [prima] = query('select obbligatorio from private.secondo_fattore');
  try {
    return await lavoro();
  } finally {
    query(`update private.secondo_fattore set obbligatorio = ${prima === 't'};\n${PULIZIA}`);
  }
};
const accendi = 'update private.secondo_fattore set obbligatorio = true;';

async function secondoFattoreConAuth({ query, q, verifica }) {
  const stack = stackLocale();
  const chiama = async (metodo, percorso, corpo, gettone) => {
    const r = await fetch(`${stack.API_URL}${percorso}`, {
      method: metodo,
      headers: {
        apikey: gettone === 'server' ? stack.SERVICE_ROLE_KEY : stack.ANON_KEY,
        'content-type': 'application/json',
        ...(gettone
          ? { Authorization: `Bearer ${gettone === 'server' ? stack.SERVICE_ROLE_KEY : gettone}` }
          : {}),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    return { stato: r.status, json: await r.json().catch(() => null) };
  };
  const rpc = (nome, gettone, corpo = {}) => chiama('POST', `/rest/v1/rpc/${nome}`, corpo, gettone);
  const entra = (email) =>
    chiama('POST', '/auth/v1/token?grant_type=password', { email, password: PASSWORD });
  const rinnova = (refresh_token) =>
    chiama('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token });
  const iscrivi = (gettone, friendly_name) =>
    chiama(
      'POST',
      '/auth/v1/factors',
      // Senza issuer Auth risponde 500: lo ricaverebbe dal site_url, che da noi è quello dell'app.
      { factor_type: 'totp', friendly_name, issuer: 'Galluccio Parrucchieri' },
      gettone,
    );
  const supera = async (gettone, fattore, segreto) => {
    const sfida = await chiama('POST', `/auth/v1/factors/${fattore}/challenge`, {}, gettone);
    return chiama(
      'POST',
      `/auth/v1/factors/${fattore}/verify`,
      { challenge_id: sfida.json?.id, code: codiceTotp(segreto) },
      gettone,
    );
  };
  const poteri = async (gettone) => {
    const { json } = await rpc('mio_ruolo', gettone);
    const r = json?.[0] ?? {};
    return `${r.proprietario} ${r.barbiere_id !== null} ${r.manca_secondo_fattore}`;
  };
  const oggi = new Date().toISOString().slice(0, 10);
  const agenda = async (gettone) => (await rpc('agenda_salone', gettone, { dal: oggi })).stato;
  const foto = async (gettone) =>
    (
      await fetch(
        `${stack.API_URL}/storage/v1/object/salone-pubblico/barbieri/${randomUUID()}.webp`,
        {
          method: 'POST',
          headers: {
            apikey: stack.ANON_KEY,
            Authorization: `Bearer ${gettone}`,
            'content-type': 'image/webp',
          },
          body: Buffer.from('RIFF0000WEBP'),
        },
      )
    ).status;
  const nuovo = async (nome) => {
    const email = `${nome}-${randomUUID().slice(0, 8)}@fattore.stress.test`;
    const r = await chiama(
      'POST',
      '/auth/v1/admin/users',
      { email, password: PASSWORD, email_confirm: true },
      'server',
    );
    if (r.stato !== 200) throw new Error(`nuovo utente: ${r.stato} ${JSON.stringify(r.json)}`);
    return { id: r.json.id, email };
  };

  query(PULIZIA);
  await conObbligo(query, async () => {
    // 0. Con l'obbligo spento: chi ha collegato un telefono non entra più con la sola password, e
    // un azzeramento ferma subito anche il gettone già emesso (0107).
    query('update private.secondo_fattore set obbligatorio = false');
    const primo = await nuovo('spento');
    query(
      `insert into public.ruoli_utente (utente_id, ruolo) values (${q(primo.id)}, 'proprietario')`,
    );
    const inTasca = (await entra(primo.email)).json;
    const daSola = [await poteri(inTasca.access_token), await agenda(inTasca.access_token)].join(
      ' ',
    );
    const registrato = await rpc('registra_dispositivo', inTasca.access_token, {
      token: 'ExponentPushToken[ladroladro]',
      piattaforma: 'android',
    });
    const f = (await iscrivi(inTasca.access_token, 'Telefono')).json;
    const conCodice = (await supera(inTasca.access_token, f.id, f.totp.secret)).json?.access_token;
    const [notifiche] = query(
      `select count(*) from public.dispositivi_notifiche where utente_id = ${q(primo.id)}`,
    );
    const nuovaSola = (await entra(primo.email)).json?.access_token;
    const dopoIlCodice = [
      await poteri(nuovaSola),
      await agenda(nuovaSola),
      await foto(nuovaSola),
      await poteri(conCodice),
      await agenda(conCodice),
    ].join(' ');
    query(`select private.azzera_secondo_fattore_dal_server(${q(primo.email)})`);
    const azzerata = [await agenda(conCodice), await agenda(nuovaSola)].join(' ');
    verifica(
      daSola === 'true false false 200' &&
        registrato.stato === 204 &&
        notifiche === '0' &&
        /^false false true 403 4\d\d true false false 200$/.test(dopoIlCodice) &&
        azzerata === '403 403',
      'secondo fattore non obbligatorio: collegato un telefono la sola password non basta, e l’azzeramento vale subito',
      `prima ${daSola}, notifiche rimaste ${notifiche}, dopo ${dopoIlCodice}, azzerata ${azzerata}`,
    );

    const capo = await nuovo('capo');
    const barbiere = await nuovo('barbiere');
    query(`insert into public.ruoli_utente (utente_id, ruolo) values (${q(capo.id)}, 'proprietario'), (${q(barbiere.id)}, 'barbiere');
with b as (insert into public.barbieri (nome) values ('Fattore Stress Auth') returning id)
insert into private.account_barbieri (barbiere_id, utente_id) select id, ${q(barbiere.id)} from b;`);

    // 1. Aperta prima dell'obbligo: vale finché è spento, poi non basta più.
    const vecchia = (await entra(capo.email)).json;
    const prima = await poteri(vecchia.access_token);
    query(accendi);
    const dopo = [
      await poteri(vecchia.access_token),
      await agenda(vecchia.access_token),
      await foto(vecchia.access_token),
    ].join(' ');
    verifica(
      prima === 'true false false' && /^false false true 403 4\d\d$/.test(dopo),
      'secondo fattore: una sessione aperta prima dell’obbligo perde subito agenda e foto',
      `prima ${prima}, dopo ${dopo}`,
    );

    // 2. Con la sola password si può attivare, e il codice apre tutto. Il gettone di prima no.
    const attiva = async (gettone) => {
      const f = (await iscrivi(gettone, 'Telefono')).json;
      const ok = await supera(gettone, f.id, f.totp.secret);
      return { id: f.id, segreto: f.totp.secret, ...ok };
    };
    const capoPieno = await attiva(vecchia.access_token);
    const pieno = capoPieno.json?.access_token;
    const aperto = [
      await poteri(pieno),
      await agenda(pieno),
      await foto(pieno),
      await poteri(vecchia.access_token),
    ].join(' ');
    const rinnovata = (await rinnova(capoPieno.json?.refresh_token)).json;
    verifica(
      aperto === 'true false false 200 200 false false true' &&
        (await poteri(rinnovata?.access_token)) === 'true false false',
      'secondo fattore: il codice apre il gestionale e il rinnovo lo tiene aperto; il gettone di prima resta senza',
      aperto,
    );

    // 3. Chi ha solo la password di chi lo ha già attivato non lo aggira da nessuna parte.
    const ladro = (await entra(capo.email)).json;
    const tentativi = {
      agenda: await agenda(ladro.access_token),
      'altro fattore': (await iscrivi(ladro.access_token, 'Del ladro')).stato,
      'togliere il fattore': (
        await chiama('DELETE', `/auth/v1/factors/${capoPieno.id}`, undefined, ladro.access_token)
      ).stato,
      'password nuova': (
        await chiama('PUT', '/auth/v1/user', { password: `${PASSWORD}2` }, ladro.access_token)
      ).stato,
      'email nuova': (
        await chiama(
          'PUT',
          '/auth/v1/user',
          { email: `ladro-${randomUUID().slice(0, 8)}@fattore.stress.test` },
          ladro.access_token,
        )
      ).stato,
      telefono: (
        await rpc('registra_dispositivo', ladro.access_token, {
          token: 'ExponentPushToken[ladroladro]',
          piattaforma: 'android',
        })
      ).stato,
      scarico: (await rpc('esporta_miei_dati', ladro.access_token)).stato,
      eliminazione: (await rpc('elimina_account', ladro.access_token)).stato,
    };
    verifica(
      Object.values(tentativi).every((s) => s >= 400 && s < 500),
      'secondo fattore: con la sola password niente agenda, altro fattore, password o email nuove, telefono, scarico, eliminazione',
      JSON.stringify(tentativi),
    );

    // 4. Telefono rubato: il proprietario azzera, e chi lo ha in mano è fuori.
    const barbiereSolo = (await entra(barbiere.email)).json;
    const rubato = await attiva(barbiereSolo.access_token);
    const primaDelFurto = await agenda(rubato.json?.access_token);
    const azzerato = (await rpc('azzera_secondo_fattore', pieno, { utente: barbiere.id })).stato;
    const fuori = {
      agenda: await agenda(rubato.json?.access_token),
      rinnovo: (await rinnova(rubato.json?.refresh_token)).stato,
      'rinnovo dell’altra': (await rinnova(barbiereSolo.refresh_token)).stato,
      password: (await entra(barbiere.email)).stato,
      'altro fattore': (await iscrivi(rubato.json?.access_token, 'Del ladro')).stato,
    };
    verifica(
      primaDelFurto === 200 &&
        azzerato === 204 &&
        Object.values(fuori).every((s) => s >= 400 && s < 500),
      'secondo fattore azzerato: gettone, rinnovi e password di prima non valgono più',
      `prima ${primaDelFurto}, azzerato ${azzerato}, ${JSON.stringify(fuori)}`,
    );

    // 5. Tolto il fattore dall'app, il gettone in mano dice ancora aal2 per un'ora: non basta.
    const tolto = (await chiama('DELETE', `/auth/v1/factors/${capoPieno.id}`, undefined, pieno))
      .stato;
    const senza = await poteri(pieno);
    verifica(
      tolto === 200 && senza === 'false false true',
      'secondo fattore tolto: la sessione torna subito a valere una password',
      `tolto ${tolto}, ${senza}`,
    );

    // 6. Un cliente non lo può attivare: chi ne ha la password lo chiuderebbe fuori per sempre.
    const cliente = await nuovo('cliente');
    const daCliente = (await entra(cliente.email)).json;
    const rifiutato = await iscrivi(daCliente.access_token, 'Del ladro');
    const [fattoriCliente] = query(
      `select count(*) from auth.mfa_factors where user_id = ${q(cliente.id)}`,
    );
    verifica(
      rifiutato.stato >= 400 && fattoriCliente === '0',
      'secondo fattore: un cliente non lo attiva',
      `${rifiutato.stato}, fattori ${fattoriCliente}`,
    );

    // 7. Codici provati a raffica: contano tutti, anche insieme, e dopo la soglia non passa
    // nemmeno quello giusto.
    const raffica = (await entra(capo.email)).json;
    const suo = await attiva(raffica.access_token);
    const sbagliato = (n) =>
      String((Number(codiceTotp(suo.segreto)) + 1000 + n) % 1e6).padStart(6, '0');
    // Una sfida sola e tanti codici: sfide nuove insieme sullo stesso fattore le rallenta già Auth.
    const sfida = (
      await chiama('POST', `/auth/v1/factors/${suo.id}/challenge`, {}, suo.json?.access_token)
    ).json;
    const provati = (
      await Promise.all(
        Array.from({ length: 40 }, (_, n) =>
          chiama(
            'POST',
            `/auth/v1/factors/${suo.id}/verify`,
            { challenge_id: sfida?.id, code: sbagliato(n) },
            suo.json?.access_token,
          ),
        ),
      )
    ).map((r) => r.stato);
    const [contati] = query(
      `select count(*) from private.codici_sbagliati where utente_id = ${q(capo.id)}`,
    );
    const ancora = (await entra(capo.email)).json;
    const giusto = await supera(ancora?.access_token, suo.id, suo.segreto);
    query(`delete from private.codici_sbagliati where utente_id = ${q(capo.id)}`);
    const passata = (await entra(capo.email)).json;
    const poi = await supera(passata?.access_token, suo.id, suo.segreto);
    verifica(
      suo.stato === 200 &&
        provati.every((s) => s >= 400 && s < 500) &&
        contati === '10' &&
        giusto.stato === 403 &&
        poi.stato === 200,
      'secondo fattore: dopo dieci codici sbagliati, anche insieme, non passa più nemmeno quello giusto',
      `attivato ${suo.stato}, contati ${contati} su 40 (${[...new Set(provati)].join(' ')}), giusto ${giusto.stato}, passata l’attesa ${poi.stato}`,
    );

    // 8. Bloccato dal server: non entra in nessun modo, sbloccato sì.
    query(
      `select private.blocca_accesso_dal_server(${q(capo.email)}, true);
update auth.users set encrypted_password = extensions.crypt(${q(PASSWORD)}, extensions.gen_salt('bf')) where id = ${q(capo.id)};`,
    );
    const bloccato = [
      (await entra(capo.email)).stato,
      (await rinnova(poi.json?.refresh_token)).stato,
    ];
    query(`select private.blocca_accesso_dal_server(${q(capo.email)}, false)`);
    const sbloccato = (await entra(capo.email)).stato;
    verifica(
      bloccato.every((s) => s >= 400 && s < 500) && sbloccato === 200,
      'secondo fattore: un account bloccato non rientra nemmeno con la password giusta, sbloccato sì',
      `bloccato ${bloccato.join(' ')}, sbloccato ${sbloccato}`,
    );
  });
}

async function secondoFattoreInCorsa({ psql, query, q, verifica }) {
  query(PULIZIA);
  const N = 60;
  const persone = Array.from({ length: N }, () => ({ id: randomUUID(), sessione: randomUUID() }));
  /** Come la persona, con la sua sessione: `livello` è quello del gettone. */
  const come = (p, livello, sql) =>
    `begin; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: p.id, role: 'authenticated', aal: livello, session_id: p.sessione }))}, true) \\g /dev/null
set local role authenticated; ${sql}\ncommit;`;
  const telefono = (p) =>
    `select public.registra_dispositivo('ExponentPushToken[${p.id}]', 'ios') \\g /dev/null`;
  const pausa = (s) => `select pg_sleep(${(Math.random() * s).toFixed(3)}) \\g /dev/null\n`;
  // Un rifiuto per il secondo fattore è una risposta giusta.
  const errori = (esiti) => righeErrore(esiti).filter((r) => !/Serve il secondo fattore/.test(r));

  await conObbligo(query, async () => {
    query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values ${persone.map((p) => `(${q(p.id)}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${p.id}@fattore.stress.test', '{}', '{}', now(), now())`).join(',')};
insert into auth.sessions (id, user_id, aal, created_at, updated_at)
values ${persone.map((p, i) => `(${q(p.sessione)}, ${q(p.id)}, '${i < 40 ? 'aal1' : 'aal2'}', now(), now())`).join(',')};
insert into public.barbieri (nome) select 'Fattore Stress ' || n from generate_series(1, ${N}) n;
${accendi}`);

    // 1. Un cliente registra il telefono con la sola password nello stesso istante in cui diventa
    // dello staff, e intanto l'obbligo si riaccende: nessun telefono così deve restare.
    const clienti = persone.slice(0, 40);
    const via = alVia(q, tra(1200));
    const corsa = [0, 1, 2, 3].flatMap((s) => {
      const miei = clienti.filter((_, i) => i % 4 === s);
      return [
        psql(via + miei.map((p) => come(p, 'aal1', telefono(p)) + pausa(0.06)).join('\n')),
        psql(
          via +
            miei
              .map(
                (p) =>
                  `insert into public.ruoli_utente (utente_id, ruolo) values (${q(p.id)}, 'barbiere');${pausa(0.06)}`,
              )
              .join('\n'),
        ),
      ];
    });
    corsa.push(
      psql(
        via +
          Array.from(
            { length: 4 }, // finisce prima degli altri: gli ultimi telefoni li toglie solo il ruolo
            () =>
              `update private.secondo_fattore set obbligatorio = false;${pausa(0.02)}
begin; update private.secondo_fattore set obbligatorio = true;
delete from public.dispositivi_notifiche d where d.utente_id in ${NOSTRI} and private.account_staff(d.utente_id); commit;${pausa(0.02)}`,
          ).join('\n'),
      ),
    );
    const primi = errori(await Promise.all(corsa));
    const [rimasti] = query(
      `select count(*) from public.dispositivi_notifiche d where d.utente_id in ${NOSTRI}`,
    );
    verifica(
      primi.length === 0 && rimasti === '0',
      'secondo fattore: chi diventa staff mentre registra il telefono con la sola password non lo tiene, nemmeno se l’obbligo si accende in quell’istante',
      `rimasti ${rimasti} ${primi.slice(0, 3).join(' | ')}`,
    );

    // 1b. Obbligo spento: la persona conferma il suo primo telefono dei codici mentre altri, con la
    // sola password, registrano notifiche per lei (0107). Nessuna deve restare.
    const incerti = clienti.slice(0, 24);
    query(`update private.secondo_fattore set obbligatorio = false;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, secret, created_at, updated_at)
select gen_random_uuid(), id, 'Telefono', 'totp', 'unverified', 'S', now(), now() from unnest(array[${incerti.map((p) => q(p.id)).join(',')}]::uuid[]) id;`);
    const via1b = alVia(q, tra(1200));
    const conferme = errori(
      await Promise.all([
        ...[0, 1, 2].map((s) =>
          psql(
            via1b +
              incerti.map((p) => come(p, 'aal1', telefono({ id: `${p.id}-${s}` }))).join('\n'),
          ),
        ),
        psql(
          via1b +
            incerti
              .map(
                (p) =>
                  `update auth.mfa_factors set status = 'verified' where user_id = ${q(p.id)};${pausa(0.01)}`,
              )
              .join('\n'),
        ),
      ]),
    );
    const [portate] = query(
      `select count(*) from public.dispositivi_notifiche where utente_id in (${incerti.map((p) => q(p.id)).join(',')})`,
    );
    verifica(
      conferme.length === 0 && portate === '0',
      'secondo fattore: chi conferma il primo telefono mentre altri registrano notifiche con la password non ne lascia nessuna',
      `rimaste ${portate} ${conferme.slice(0, 3).join(' | ')}`,
    );
    query(`delete from auth.mfa_factors where user_id in ${NOSTRI};\n${accendi}`);

    // 2. Account azzerati mentre registrano telefoni, collegano calendari, si eliminano.
    const staff = persone.slice(40);
    query(`insert into public.ruoli_utente (utente_id, ruolo) select id, 'barbiere' from unnest(array[${staff.map((p) => q(p.id)).join(',')}]::uuid[]) id;
insert into private.account_barbieri (barbiere_id, utente_id)
select b.id, u.id from (select id, row_number() over (order by nome) n from public.barbieri where nome like 'Fattore Stress%') b
join (select id, row_number() over () n from unnest(array[${staff.map((p) => q(p.id)).join(',')}]::uuid[]) id) u using (n);`);
    const via2 = alVia(q, tra(1200));
    const seconda = [0, 1, 2, 3].flatMap((s) => {
      const miei = staff.filter((_, i) => i % 4 === s);
      return [
        psql(
          via2 +
            miei
              .map(
                (p) =>
                  Array(3)
                    .fill(come(p, 'aal2', telefono(p)))
                    .join('\n') + pausa(0.02),
              )
              .join('\n'),
        ),
        psql(
          via2 +
            miei
              .map(
                (p, i) =>
                  come(
                    p,
                    'aal2',
                    `select public.collega_calendario('Mio', false, true) \\g /dev/null`,
                  ) +
                  pausa(0.02) +
                  (i === 0 ? come(p, 'aal2', 'select public.elimina_account() \\g /dev/null') : ''),
              )
              .join('\n'),
        ),
        psql(
          via2 +
            miei
              .map(
                (p) =>
                  `${pausa(0.03)}
select private.azzera_secondo_fattore_dal_server('${p.id}@fattore.stress.test') \\g /dev/null`,
              )
              .join('\n'),
        ),
      ];
    });
    // Chi si è già eliminato non c'è più: anche questo è giusto.
    const secondi = errori(await Promise.all(seconda)).filter(
      (r) => !/Nessun account con questa email|Solo il salone|Account non trovato/.test(r),
    );
    const [resto] = query(`select
      (select count(*) from public.dispositivi_notifiche where utente_id in ${NOSTRI}) || ' ' ||
      (select count(*) from private.calendari_collegati where persona_id in ${NOSTRI}) || ' ' ||
      (select count(*) from auth.sessions where user_id in (${staff.map((p) => q(p.id)).join(',')}))`);
    verifica(
      secondi.length === 0 && resto === '0 0 0',
      'secondo fattore azzerato mentre l’account si usa: nessuno stallo, non restano telefoni, calendari o sessioni',
      `telefoni, calendari, sessioni: ${resto} ${secondi.slice(0, 3).join(' | ')}`,
    );

    // 3. Chi esce dal salone mentre attiva il fattore: da cliente non deve restargli.
    const [capo, ...escono] = clienti;
    query(`update public.ruoli_utente set ruolo = 'proprietario' where utente_id = ${q(capo.id)};
update auth.sessions set aal = 'aal2' where id = ${q(capo.sessione)};`);
    const via3 = alVia(q, tra(1200));
    const terza = [0, 1, 2, 3].flatMap((s) => {
      const miei = escono.filter((_, i) => i % 4 === s);
      return [
        psql(
          via3 +
            miei
              .map(
                (
                  p,
                ) => `insert into auth.mfa_factors (id, user_id, factor_type, status, secret, created_at, updated_at)
values (gen_random_uuid(), ${q(p.id)}, 'totp', 'verified', 'S', now(), now());${pausa(0.03)}`,
              )
              .join('\n'),
        ),
        psql(
          via3 +
            miei
              .map(
                (p) =>
                  come(capo, 'aal2', `select public.togli_staff(${q(p.id)}) \\g /dev/null`) +
                  pausa(0.03),
              )
              .join('\n'),
        ),
      ];
    });
    const righe3 = errori(await Promise.all(terza));
    const terzi = righe3.filter((r) => !/solo per chi lavora nel salone/.test(r));
    const [orfani] = query(`select
      (select count(*) from auth.mfa_factors where user_id in (${escono.map((p) => q(p.id)).join(',')})) || ' ' ||
      (select count(*) from public.ruoli_utente where utente_id in (${escono.map((p) => q(p.id)).join(',')}))`);
    verifica(
      terzi.length === 0 && orfani === '0 0' && righe3.length < escono.length,
      'secondo fattore: chi esce dal salone mentre lo attiva non se lo tiene',
      `fattori e ruoli rimasti ${orfani}, attivazioni rifiutate ${righe3.length} su ${escono.length} ${terzi.slice(0, 3).join(' | ')}`,
    );
  });
}

module.exports = { secondoFattoreConAuth, secondoFattoreInCorsa, codiceTotp };
