// Prova con Auth vero (HTTP) che una password scelta prima di confermare l'indirizzo non apre mai
// l'account di chi l'ha confermato (migrazione 0091, T5-13). Si appoggia a come si comporta Auth
// oggi: se un suo aggiornamento cambia la conferma o la registrazione ripetuta, si vede qui.
// La lancia scripts/stress-db.js; serve lo stack locale con Auth e la posta di prova.
'use strict';

const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { stackLocale } = require('./stress-salone');

/** La versione di Auth in produzione: la prova vale solo se in locale gira la stessa. */
function authInProduzione() {
  const compose = readFileSync(join(__dirname, '../infra/compose.yml'), 'utf8');
  return /supabase\/gotrue:(v[\d.]+)/.exec(compose)?.[1];
}

const DELL_ESTRANEO = 'Estraneo-2026!';
const DEL_TITOLARE = 'Titolare-2026!';

async function passwordMaiConfermata({ query, q, verifica }) {
  const stack = stackLocale();
  const posta = stack.MAILPIT_URL ?? stack.INBUCKET_URL ?? 'http://127.0.0.1:54324';
  const indirizzi = [];

  const chiama = async (metodo, percorso, corpo, token) => {
    const r = await fetch(`${stack.API_URL}${percorso}`, {
      method: metodo,
      headers: {
        apikey: stack.ANON_KEY,
        'content-type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(corpo),
    });
    return { stato: r.status, json: await r.json().catch(() => null) };
  };
  const nuovoIndirizzo = (caso) => {
    const email = `password-${caso}-${randomUUID().slice(0, 8)}@stress.test`;
    indirizzi.push(email);
    return email;
  };
  const registra = async (email, password, prova, spunta = false) => {
    // Il minuto tra due codici, passato.
    query(
      `update auth.users set confirmation_sent_at = now() - interval '2 minutes' where email = ${q(email)}`,
    );
    const r = await chiama('POST', '/auth/v1/signup', {
      email,
      password,
      data: {
        nome: 'Password',
        consenso_promozioni: spunta,
        testo_consenso: 1,
        ...(prova ? { prova_registrazione: prova } : {}),
      },
      // Come l'app (flowType 'pkce' in src/lib/supabase.ts).
      code_challenge: createHash('sha256').update(randomBytes(32)).digest('base64url'),
      code_challenge_method: 's256',
    });
    if (r.stato !== 200) throw new Error(`signup: ${r.stato} ${JSON.stringify(r.json)}`);
    return r.json;
  };
  const messaggi = async (email) => {
    const r = await fetch(`${posta}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    return (await r.json()).messages ?? [];
  };
  /** Il codice dell'ultimo messaggio, quando ne sono arrivati `quanti`. */
  const codice = async (email, quanti) => {
    for (let giro = 0; giro < 60; giro += 1) {
      const arrivati = await messaggi(email);
      if (arrivati.length >= quanti) {
        const m = await (await fetch(`${posta}/api/v1/message/${arrivati[0].ID}`)).json();
        const cifre = /\b\d{6}\b/.exec(`${m.Subject} ${m.Text}`);
        if (cifre) return cifre[0];
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`nessun codice per ${email}`);
  };
  const conferma = (email, token, type = 'email') =>
    chiama('POST', '/auth/v1/verify', { email, token, type });
  const entra = async (email, password) =>
    (await chiama('POST', '/auth/v1/token?grant_type=password', { email, password })).stato === 200;
  const completa = async (token, prova) =>
    (await chiama('POST', '/rest/v1/rpc/conferma_registrazione', { prova }, token)).json;

  const normale = async () => {
    const email = nuovoIndirizzo('normale');
    const prova = randomUUID();
    const iscritto = await registra(email, DEL_TITOLARE, prova);
    const [copie] = query(`select count(*) from (
        select raw_user_meta_data as dati from auth.users where email = ${q(email)}
        union all select identity_data from auth.identities where email = ${q(email)}) x
      where dati ? 'prova_registrazione'`);
    const token = (await conferma(email, await codice(email, 1))).json.access_token;
    const prima = await entra(email, DEL_TITOLARE);
    const rimessa = await completa(token, prova);
    const dopo = await entra(email, DEL_TITOLARE);
    const ripetuta = await completa(token, prova);
    // Risposta persa: l'app salva la stessa password, e Auth dice che è già quella.
    const uguale = await chiama('PUT', '/auth/v1/user', { password: DEL_TITOLARE }, token);
    const email_mandate = (await messaggi(email)).length;
    verifica(
      !!iscritto && copie === '0' && !prima && rimessa === true && dopo && ripetuta === false,
      'registrazione normale: la password torna con la sua prova, una volta sola',
      `copie ${copie}, prima ${prima}, rimessa ${rimessa}, dopo ${dopo}, ripetuta ${ripetuta}`,
    );
    verifica(
      uguale.json?.error_code === 'same_password' && email_mandate === 1,
      'e non parte nessuna email in più ("password cambiata")',
      `${JSON.stringify(uguale.json)}, email ${email_mandate}`,
    );
  };

  const estraneo = async () => {
    const email = nuovoIndirizzo('estraneo');
    await registra(email, DELL_ESTRANEO, randomUUID(), true);
    await codice(email, 1);
    const prova = randomUUID();
    await registra(email, DEL_TITOLARE, prova);
    const token = (await conferma(email, await codice(email, 2))).json.access_token;
    const subito = await entra(email, DELL_ESTRANEO);
    const rimessa = await completa(token, prova);
    const senzaApp = await entra(email, DELL_ESTRANEO);
    const salvata = await chiama('PUT', '/auth/v1/user', { password: DEL_TITOLARE }, token);
    const titolare = await entra(email, DEL_TITOLARE);
    const allaFine = await entra(email, DELL_ESTRANEO);
    verifica(
      !subito && rimessa === false && !senzaApp && !allaFine,
      'indirizzo registrato prima da un estraneo: la sua password non apre mai l’account',
      `subito ${subito}, rimessa ${rimessa}, poi ${senzaApp}, alla fine ${allaFine}`,
    );
    verifica(
      salvata.stato === 200 && titolare,
      'e il titolare entra con la password che ha scritto lui',
      `${salvata.stato} ${JSON.stringify(salvata.json)?.slice(0, 200)}`,
    );
  };

  const reteCaduta = async () => {
    const email = nuovoIndirizzo('rete');
    await registra(email, DELL_ESTRANEO, randomUUID());
    await conferma(email, await codice(email, 1));
    const aperto = await entra(email, DELL_ESTRANEO);
    // Si era persa la risposta della conferma: il codice è già usato e "Invia di nuovo" risponde
    // "fatto" senza mandare niente. L'app se ne accorge così e porta a "Password dimenticata".
    const cifre = await codice(email, 1);
    const ancora = await conferma(email, cifre);
    const rinvio = await chiama('POST', '/auth/v1/resend', { type: 'signup', email });
    await new Promise((r) => setTimeout(r, 1000));
    const arrivate = (await messaggi(email)).length;
    verifica(
      ancora.json?.error_code === 'otp_expired' && rinvio.stato === 200 && arrivate === 1,
      'risposta della conferma persa: codice già usato e nessun codice nuovo, come si aspetta l’app',
      `${JSON.stringify(ancora.json)}, rinvio ${rinvio.stato}, email ${arrivate}`,
    );
    await chiama('POST', '/auth/v1/recover', { email });
    const recupero = await conferma(email, await codice(email, 2), 'recovery');
    await chiama('PUT', '/auth/v1/user', { password: DEL_TITOLARE }, recupero.json.access_token);
    verifica(
      !aperto && (await entra(email, DEL_TITOLARE)),
      'rete caduta dopo il codice: account chiuso a chiunque, e "Password dimenticata" lo riapre',
      `aperto ${aperto}, recupero ${recupero.stato}`,
    );
  };

  const dimenticata = async () => {
    const email = nuovoIndirizzo('dimenticata');
    await registra(email, DELL_ESTRANEO, randomUUID());
    await codice(email, 1);
    await chiama('POST', '/auth/v1/recover', { email });
    const recupero = await conferma(email, await codice(email, 2), 'recovery');
    const aperto = await entra(email, DELL_ESTRANEO);
    const [righe] = query(
      `select count(*) from private.registrazioni_da_completare r join auth.users u on u.id = r.utente_id where u.email = ${q(email)}`,
    );
    verifica(
      recupero.stato === 200 && !aperto && righe === '0',
      '"Password dimenticata" su un indirizzo mai confermato: la password di prima non vale',
      `recupero ${recupero.stato}, aperto ${aperto}, righe ${righe}`,
    );
  };

  // Come l'app dopo il codice: conta la spunta che il titolare ha davanti, non quella dell'estraneo.
  const spuntaDellEstraneo = async () => {
    const email = nuovoIndirizzo('spunta');
    await registra(email, DELL_ESTRANEO, randomUUID(), true);
    await codice(email, 1);
    await registra(email, DEL_TITOLARE, randomUUID(), false);
    const token = (await conferma(email, await codice(email, 2))).json.access_token;
    await chiama(
      'POST',
      '/rest/v1/rpc/cambia_consenso',
      { quale: 'promozioni', valore: false, testo: 1 },
      token,
    );
    const [esito] = query(`select p.consenso_promozioni::text || ' ' || (
        select r.valore::text from private.registro_consensi r
        where r.profilo_id = p.id and r.consenso = 'promozioni' order by r.id desc limit 1)
      from public.profili p join auth.users u on u.id = p.id where u.email = ${q(email)}`);
    verifica(
      esito === 'false false',
      'indirizzo registrato da un altro con la spunta accesa: dopo il codice vale quella del titolare',
      `profilo e ultima riga della storia: ${esito}`,
    );
  };

  // L'estraneo arriva dopo: non cambia né la password né la prova del titolare, nemmeno se questi
  // si fa mandare un altro codice.
  const estraneoDopo = async () => {
    const email = nuovoIndirizzo('dopo');
    const prova = randomUUID();
    await registra(email, DEL_TITOLARE, prova);
    await codice(email, 1);
    await registra(email, DELL_ESTRANEO, randomUUID());
    await codice(email, 2);
    query(
      `update auth.users set confirmation_sent_at = now() - interval '2 minutes' where email = ${q(email)}`,
    );
    await chiama('POST', '/auth/v1/resend', { type: 'signup', email });
    const token = (await conferma(email, await codice(email, 3))).json.access_token;
    const rimessa = await completa(token, prova);
    const titolare = await entra(email, DEL_TITOLARE);
    const altro = await entra(email, DELL_ESTRANEO);
    verifica(
      rimessa === true && titolare && !altro,
      'estraneo che si registra dopo il titolare, e codice mandato di nuovo: vale la password del titolare',
      `rimessa ${rimessa}, titolare ${titolare}, estraneo ${altro}`,
    );
  };

  // Un telefono completa mentre un altro elimina l'account: stesso ordine dei blocchi, nessuno stallo.
  const conEliminazione = async () => {
    const giri = await Promise.all(
      Array.from({ length: 24 }, async (_, i) => {
        const email = nuovoIndirizzo(`elimina${i}`);
        const prova = randomUUID();
        await registra(email, DEL_TITOLARE, prova);
        const token = (await conferma(email, await codice(email, 1))).json.access_token;
        const dopo = (ms) => new Promise((r) => setTimeout(r, ms));
        return Promise.all([
          dopo(i % 2 ? 0 : i % 6).then(() =>
            chiama('POST', '/rest/v1/rpc/conferma_registrazione', { prova }, token),
          ),
          dopo(i % 2 ? i % 6 : 0).then(() =>
            chiama('POST', '/rest/v1/rpc/elimina_account', {}, token),
          ),
        ]);
      }),
    );
    const rotti = giri.flat().filter((r) => r.stato >= 400);
    verifica(
      rotti.length === 0,
      '24 account completati ed eliminati nello stesso istante: nessuno stallo, nessun errore',
      JSON.stringify(rotti.slice(0, 3)),
    );
  };

  const inParallelo = async () => {
    const email = nuovoIndirizzo('parallelo');
    const prova = randomUUID();
    await registra(email, DEL_TITOLARE, prova);
    const token = await codice(email, 1);
    const esiti = await Promise.all(Array.from({ length: 6 }, () => conferma(email, token)));
    const riuscita = esiti.find((e) => e.stato === 200);
    const prima = await entra(email, DEL_TITOLARE);
    const risposte = await Promise.all(
      Array.from({ length: 6 }, () => completa(riuscita?.json.access_token, prova)),
    );
    verifica(
      !!riuscita &&
        !prima &&
        risposte.filter((r) => r === true).length === 1 &&
        (await entra(email, DEL_TITOLARE)),
      'sei conferme e sei completamenti insieme: la password torna una volta sola',
      `conferme ${esiti.map((e) => e.stato)}, prima ${prima}, risposte ${risposte}`,
    );
  };

  const salute = await chiama('GET', '/auth/v1/health');
  verifica(
    salute.json?.version === authInProduzione(),
    'la prova gira sulla stessa versione di Auth della produzione (infra/compose.yml)',
    `qui ${salute.json?.version}, in produzione ${authInProduzione()}: vedi docs/guida/produzione.md, "Aggiornamenti"`,
  );

  try {
    // Si aspettano tutti anche se uno si rompe: gli altri non devono scrivere dopo la pulizia.
    const casi = [
      normale(),
      estraneo(),
      estraneoDopo(),
      spuntaDellEstraneo(),
      reteCaduta(),
      dimenticata(),
      inParallelo(),
      conEliminazione(),
    ];
    const rotto = (await Promise.allSettled(casi)).find((c) => c.status === 'rejected');
    if (rotto) throw rotto.reason;
  } finally {
    const elenco = indirizzi.map(q).join(',');
    query(`create temp table via as select id from auth.users where email in (${elenco});
delete from auth.users where id in (select id from via);
delete from private.account_eliminati where id in (select id from via);`);
  }
}

module.exports = { passwordMaiConfermata };
