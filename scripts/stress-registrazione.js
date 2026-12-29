// Prova con Auth vero (HTTP) che i dati della registrazione non restano nei metadati
// dell'account (migrazione 0024, T1-18): creazione dell'account da Auth, accesso con password,
// metadati riscritti dal cliente (updateUser) e dall'admin, dieci registrazioni insieme.
// La lancia scripts/stress-db.js; serve lo stack locale con Auth (npm run db:avvia).
'use strict';

const { randomUUID } = require('node:crypto');
const { Buffer } = require('node:buffer');
const { stackLocale } = require('./stress-salone');

const CHIAVI = ['nome', 'cognome', 'data_nascita', 'consenso_promozioni'];
const PASSWORD = 'Prova-Stress-2026!';

async function registrazioneConAuth({ query, q, verifica }) {
  const stack = stackLocale();
  const auth = `${stack.API_URL}/auth/v1`;
  const admin = {
    apikey: stack.SERVICE_ROLE_KEY,
    Authorization: `Bearer ${stack.SERVICE_ROLE_KEY}`,
    'content-type': 'application/json',
  };
  const chiama = async (metodo, percorso, intestazioni, corpo) => {
    const r = await fetch(`${auth}${percorso}`, {
      method: metodo,
      headers: intestazioni,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Auth ${metodo} ${percorso}: ${r.status} ${JSON.stringify(json)}`);
    return json;
  };
  const metadati = (id) =>
    JSON.parse(query(`select raw_user_meta_data from auth.users where id = ${q(id)}`)[0] ?? 'null');
  const senzaRegistrazione = (m) => !!m && CHIAVI.every((k) => !(k in m));
  const creati = [];

  try {
    // 1. Un account creato da Auth con i dati della registrazione.
    const email = `registrazione-${randomUUID().slice(0, 8)}@stress.test`;
    const utente = await chiama('POST', '/admin/users', admin, {
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: {
        nome: 'Reg',
        cognome: 'Stress',
        data_nascita: '1991-02-03',
        consenso_promozioni: true,
      },
    });
    creati.push(utente.id);
    const profilo = query(
      `select nome || '|' || cognome || '|' || data_nascita || '|' || consenso_promozioni from public.profili where id = ${q(utente.id)}`,
    )[0];
    verifica(
      profilo === 'Reg|Stress|1991-02-03|false' && senzaRegistrazione(metadati(utente.id)),
      'Auth vero: i dati della registrazione vanno nel profilo, non restano nell’account, e la conferma spegne il consenso',
      `profilo ${profilo}, metadati ${JSON.stringify(metadati(utente.id))}`,
    );

    // 2. Accesso con password: il token non porta i dati della registrazione.
    const sessione = await chiama(
      'POST',
      '/token?grant_type=password',
      { apikey: stack.ANON_KEY, 'content-type': 'application/json' },
      { email, password: PASSWORD },
    );
    const carico = JSON.parse(
      Buffer.from(sessione.access_token.split('.')[1], 'base64url').toString(),
    );
    verifica(
      senzaRegistrazione(carico.user_metadata ?? {}),
      'il token di accesso non porta nome, cognome, data di nascita né consenso',
      JSON.stringify(carico.user_metadata),
    );

    // 3. Il cliente riscrive i metadati (updateUser) e l'admin pure: le chiavi non tornano.
    await chiama(
      'PUT',
      '/user',
      {
        apikey: stack.ANON_KEY,
        Authorization: `Bearer ${sessione.access_token}`,
        'content-type': 'application/json',
      },
      { data: { nome: 'Altro', data_nascita: '1970-01-01', lingua: 'it' } },
    );
    const dopoCliente = metadati(utente.id);
    await chiama('PUT', `/admin/users/${utente.id}`, admin, {
      user_metadata: { cognome: 'Admin', consenso_promozioni: false },
    });
    const dopoAdmin = metadati(utente.id);
    const nome = query(`select nome from public.profili where id = ${q(utente.id)}`)[0];
    verifica(
      senzaRegistrazione(dopoCliente) &&
        dopoCliente.lingua === 'it' &&
        senzaRegistrazione(dopoAdmin) &&
        nome === 'Reg',
      'metadati riscritti dal cliente o dall’admin: le chiavi della registrazione non tornano, il resto sì',
      `dopo il cliente ${JSON.stringify(dopoCliente)}, dopo l’admin ${JSON.stringify(dopoAdmin)}`,
    );

    // 4. Dieci registrazioni insieme.
    const insieme = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        chiama('POST', '/admin/users', admin, {
          email: `registrazione-${i}-${randomUUID().slice(0, 8)}@stress.test`,
          password: PASSWORD,
          email_confirm: true,
          user_metadata: {
            nome: `Insieme${i}`,
            cognome: 'Stress',
            consenso_promozioni: i % 2 === 0,
          },
        }),
      ),
    );
    creati.push(...insieme.map((u) => u.id));
    const sbagliati = insieme.filter((u) => {
      const p = query(`select nome from public.profili where id = ${q(u.id)}`)[0];
      return !senzaRegistrazione(metadati(u.id)) || !p?.startsWith('Insieme');
    }).length;
    verifica(
      sbagliati === 0,
      'dieci registrazioni insieme da Auth: tutte con il profilo e senza dati nell’account',
      `sbagliate ${sbagliati}`,
    );

    // 5. Sotto i 14 anni Auth non crea l'account, neanche con tante richieste insieme (0105).
    const anno = new Date().getFullYear() - 10;
    const bambini = Array.from(
      { length: 5 },
      () => `bimbo-${randomUUID().slice(0, 8)}@stress.test`,
    );
    const esiti = await Promise.allSettled(
      bambini.map((email) =>
        chiama('POST', '/admin/users', admin, {
          email,
          password: PASSWORD,
          email_confirm: true,
          user_metadata: { nome: 'Bimbo', data_nascita: `${anno}-01-01` },
        }).then((u) => creati.push(u.id)),
      ),
    );
    const rimasti = query(
      `select count(*) from auth.users where email in (${bambini.map(q).join(',')})`,
    )[0];
    verifica(
      esiti.every((e) => e.status === 'rejected') && rimasti === '0',
      'sotto i 14 anni Auth non crea l’account e non resta niente',
      `creati ${rimasti}, esiti ${esiti.map((e) => e.status).join(', ')}`,
    );

    // 6. La foto che manda Google non resta nell'account (0105). Il gettone si prova con la password:
    // quello di un accesso appena fatto con Google ha ancora la foto, fino al primo rinnovo.
    const conFoto = `foto-${randomUUID().slice(0, 8)}@stress.test`;
    const google = await chiama('POST', '/admin/users', admin, {
      email: conFoto,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: {
        given_name: 'Foto',
        full_name: 'Foto Stress',
        picture: 'https://example.com/a.png',
        avatar_url: 'https://example.com/a.png',
      },
    });
    creati.push(google.id);
    const dentro = await chiama(
      'POST',
      '/token?grant_type=password',
      { apikey: stack.ANON_KEY, 'content-type': 'application/json' },
      { email: conFoto, password: PASSWORD },
    );
    const nelToken =
      JSON.parse(Buffer.from(dentro.access_token.split('.')[1], 'base64url').toString())
        .user_metadata ?? {};
    const senzaFoto = (m) => !!m && !('picture' in m) && !('avatar_url' in m);
    const identita = JSON.parse(
      query(
        `select coalesce(jsonb_agg(identity_data), '[]') from auth.identities where user_id = ${q(google.id)}`,
      )[0],
    );
    verifica(
      senzaFoto(metadati(google.id)) &&
        metadati(google.id).full_name === 'Foto Stress' &&
        senzaFoto(nelToken) &&
        identita.every(senzaFoto),
      'la foto del profilo non resta nell’account né nell’identità, e i gettoni dopo non la hanno; il nome sì',
      `account ${JSON.stringify(metadati(google.id))}, token ${JSON.stringify(nelToken)}, identità ${JSON.stringify(identita)}`,
    );
  } finally {
    if (creati.length) {
      const elenco = creati.map(q).join(',');
      query(`delete from auth.users where id in (${elenco});
delete from private.account_eliminati where id in (${elenco});`);
    }
  }
}

module.exports = { registrazioneConAuth };
