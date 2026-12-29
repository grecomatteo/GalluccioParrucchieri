// Prova di robustezza dei consensi (migrazione 0080, T5-01, T5-02, T5-05): tanti cambi insieme sullo
// stesso profilo, il cliente contro il salone e contro il collegamento dell'email, l'account che si
// elimina durante un cambio; poi la strada vera, con Auth e API. La lancia scripts/stress-db.js.
'use strict';

const { randomUUID } = require('node:crypto');
const { stackLocale } = require('./stress-salone');

const PASSWORD = 'Prova-Stress-2026!';

// La storia, riga dopo riga: ogni riga cambia valore rispetto alla precedente dello stesso consenso,
// le date non tornano indietro, l'ultima è il valore del profilo e il secondo consenso non è mai
// acceso da solo. Restituisce le violazioni, 0 se è tutto giusto.
const violazioni = (elenco) => `
with righe as (
  select r.*, lag(valore) over w as prima, lag(quando) over w as quando_prima,
         row_number() over (partition by profilo_id, consenso order by id desc) as dal_fondo
  from private.registro_consensi r where profilo_id in (${elenco})
  window w as (partition by profilo_id, consenso order by id)
)
select (select count(*) from righe where valore = prima)
     + (select count(*) from righe where quando < quando_prima)
     + (select count(*) from righe r join public.profili p on p.id = r.profilo_id
        where r.dal_fondo = 1
          and r.valore <> case r.consenso when 'promozioni' then p.consenso_promozioni else p.consenso_abitudini end)
     + (select count(*) from public.profili where id in (${elenco}) and consenso_abitudini and not consenso_promozioni)`;

async function consensiSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  // Clienti 172–175: solo di questo scenario.
  const [indeciso, conteso, ...inUscita] = dati.clienti.slice(172, 176);
  const [gettone] = query(
    `insert into private.disiscrizioni (cliente_id) values (${q(conteso)}) returning gettone`,
  );
  const via = () => {
    const istante = new Date(Date.now() + 1500).toISOString();
    return `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  };
  const cambia = (utente, quale, valore, testo) =>
    come(
      utente,
      `select public.cambia_consenso(${q(quale)}, ${valore}, ${testo}::smallint) \\g /dev/null`,
    );

  // 1. Venti cambi insieme sullo stesso profilo, tutti e due i consensi.
  let alVia = via();
  const cambi = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      psql(
        alVia +
          cambia(indeciso, i % 4 === 3 ? 'abitudini' : 'promozioni', i % 2 === 1, (i % 2) + 1),
      ),
    ),
  );
  // Il secondo consenso si può trovare senza il primo: è un rifiuto previsto.
  const erroriCambi = Object.keys(conta(cambi.map((e) => e.err).join('\n'))).filter(
    (m) => m !== 'Prima serve il consenso a offerte e sorprese',
  );
  verifica(
    erroriCambi.length === 0 && Number(query(violazioni(q(indeciso)))[0]) === 0,
    'venti cambi di consenso insieme: la storia è continua e finisce con il valore del profilo',
    `${query(`select count(*) from private.registro_consensi where profilo_id = ${q(indeciso)}`)[0]} righe; ${erroriCambi.join(' | ')}`,
  );

  // 2. Il cliente accende, il salone toglie, il collegamento dell'email toglie: nessuno stallo.
  alVia = via();
  const contesa = await Promise.all([
    ...Array.from({ length: 4 }, () =>
      psql(
        alVia +
          Array.from({ length: 15 }, (_, i) =>
            cambia(conteso, i % 3 === 2 ? 'abitudini' : 'promozioni', true, 1),
          ).join(''),
      ),
    ),
    psql(
      alVia +
        Array.from({ length: 15 }, () =>
          come(
            dati.proprietario,
            `update public.profili set consenso_promozioni = false where id = ${q(conteso)};`,
          ),
        ).join(''),
    ),
    psql(
      `${alVia}set role anon;\n${Array.from({ length: 15 }, () => `select public.disiscrivi(${q(gettone)}) \\g /dev/null`).join('\n')}`,
    ),
  ]);
  const erroriContesa = Object.keys(conta(contesa.map((e) => e.err).join('\n'))).filter(
    (m) => m !== 'Prima serve il consenso a offerte e sorprese',
  );
  const origini = query(
    `select count(*) from private.registro_consensi where profilo_id = ${q(conteso)} and valore and origine <> 'app'`,
  )[0];
  verifica(
    erroriContesa.length === 0 &&
      Number(query(violazioni(q(conteso)))[0]) === 0 &&
      Number(origini) === 0,
    'cliente, salone e collegamento dell’email insieme: storia continua, e acceso solo dal cliente',
    erroriContesa.join(' | '),
  );
  query(`select public.disiscrivi(${q(gettone)})`);
  verifica(
    query(
      `select consenso_promozioni or consenso_abitudini from public.profili where id = ${q(conteso)}`,
    )[0] === 'f',
    'dopo la disiscrizione tutti e due i consensi sono spenti',
  );

  // 2 bis. La data di nascita cambia (minorenne, maggiorenne, tolta) mentre si accende il secondo
  // consenso (0104). Un testimone salva ogni combinazione sbagliata, anche se dura un istante.
  // Si parte da spento: i venti cambi di prima possono lasciarlo acceso con un testo senza dichiarazione.
  query(
    come(
      indeciso,
      `select public.cambia_consenso('abitudini', false);
select public.cambia_consenso('promozioni', true, 2::smallint);`,
    ),
  );
  alVia = via();
  const nascite = [`date '${new Date().getFullYear() - 15}-01-01'`, 'null', `date '1990-01-01'`];
  const contraddizioni = `select count(*) from public.profili p where p.id = ${q(indeciso)} and p.consenso_abitudini
    and (p.data_nascita > current_date - interval '17 years' or (p.data_nascita is null
         and not exists (select 1 from private.maggiorenni_dichiarati m where m.cliente_id = p.id)))`;
  const eta = await Promise.all([
    ...Array.from({ length: 4 }, (_, s) =>
      psql(
        alVia +
          Array.from({ length: 20 }, (_, i) =>
            come(
              indeciso,
              `update public.profili set data_nascita = ${nascite[(i + s) % 3]} where id = ${q(indeciso)};`,
            ),
          ).join(''),
      ),
    ),
    ...Array.from({ length: 4 }, (_, s) =>
      psql(
        alVia +
          Array.from({ length: 20 }, (_, i) =>
            cambia(indeciso, 'abitudini', (i + s) % 4 !== 0, 3),
          ).join(''),
      ),
    ),
    psql(alVia + `${contraddizioni};\nselect pg_sleep(0.005) \\g /dev/null\n`.repeat(60), ['-tA']),
  ]);
  const erroriEta = Object.keys(conta(eta.map((e) => e.err).join('\n'))).filter(
    (m) => m !== 'Questi avvisi sono per chi ha almeno 18 anni',
  );
  const viste = (eta.at(-1).out.match(/^[1-9]\d*$/gm) ?? []).length;
  verifica(
    erroriEta.length === 0 &&
      viste === 0 &&
      Number(query(contraddizioni)[0]) === 0 &&
      Number(query(violazioni(q(indeciso)))[0]) === 0,
    'data di nascita e secondo consenso insieme: mai acceso con una data da minorenne o senza dichiarazione',
    `${viste} viste; ${erroriEta.join(' | ')}`,
  );

  // 3. L'account si elimina mentre i consensi cambiano.
  alVia = via();
  const uscita = await Promise.all(
    inUscita.flatMap((c) => [
      psql(
        alVia +
          Array.from({ length: 20 }, (_, i) => cambia(c, 'promozioni', i % 2 === 0, 1)).join(''),
      ),
      psql(
        `${alVia}select pg_sleep(0.02) \\g /dev/null\n${come(c, 'select public.elimina_account() \\g /dev/null')}`,
      ),
    ]),
  );
  const erroriUscita = Object.keys(conta(uscita.map((e) => e.err).join('\n'))).filter(
    (m) => m !== 'Account non trovato',
  );
  const lista = inUscita.map(q).join(',');
  verifica(
    erroriUscita.length === 0 &&
      query(`select (select count(*) from auth.users where id in (${lista}))
        + (select count(*) from private.registro_consensi where profilo_id in (${lista}))`)[0] ===
        '0',
    'account eliminato durante un cambio di consenso: nessuno stallo, nessuna riga rimasta',
    erroriUscita.join(' | '),
  );

  await consensiConApi({ query, q, verifica });
}

/** La strada vera: registrazione con Auth, poi le funzioni attraverso l'API. */
async function consensiConApi({ query, q, verifica }) {
  const stack = stackLocale();
  const creati = [];
  const chiama = async (percorso, { token = stack.ANON_KEY, corpo, metodo = 'POST' }) => {
    const r = await fetch(`${stack.API_URL}${percorso}`, {
      method: metodo,
      headers: {
        apikey: stack.ANON_KEY,
        Authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    return { stato: r.status, json: await r.json().catch(() => null) };
  };
  const entra = async (metadati) => {
    const email = `consensi-${randomUUID().slice(0, 8)}@stress.test`;
    const nuovo = await chiama('/auth/v1/admin/users', {
      token: stack.SERVICE_ROLE_KEY,
      corpo: { email, password: PASSWORD, email_confirm: true, user_metadata: metadati },
    });
    if (nuovo.stato !== 200) throw new Error(`Auth: ${nuovo.stato} ${JSON.stringify(nuovo.json)}`);
    creati.push(nuovo.json.id);
    const sessione = await chiama('/auth/v1/token?grant_type=password', {
      corpo: { email, password: PASSWORD },
    });
    return { id: nuovo.json.id, token: sessione.json.access_token };
  };
  const storia = (id) =>
    query(
      `select string_agg(concat_ws(' ', consenso, valore, origine, coalesce(testo::text, '-')), ', ' order by id) from private.registro_consensi where profilo_id = ${q(id)}`,
    )[0];

  try {
    const cliente = await entra({ nome: 'Consensi', consenso_promozioni: true, testo_consenso: 2 });
    const altro = await entra({ given_name: 'Altro' });
    verifica(
      storia(cliente.id) === 'promozioni t registrazione 2, promozioni f registrazione -' &&
        storia(altro.id) === 'promozioni f registrazione -',
      'Auth vero: la registrazione con la versione del testo se c’è, e la spunta che si spegne alla conferma',
      `${storia(cliente.id)}; ${storia(altro.id)}`,
    );

    // La registrazione dell'app (/signup) copia i metadati anche nell'identità: /admin/users no.
    const iscritto = await chiama('/auth/v1/signup', {
      corpo: {
        email: `consensi-${randomUUID().slice(0, 8)}@stress.test`,
        password: PASSWORD,
        data: {
          nome: 'Iscritto',
          cognome: 'Stress',
          data_nascita: '1991-02-03',
          consenso_promozioni: true,
          testo_consenso: 2,
        },
      },
    });
    if (iscritto.stato !== 200)
      throw new Error(
        `Registrazione: ${iscritto.stato} ${JSON.stringify(iscritto.json)}. ` +
          'Se non parte l’email di conferma, Supabase è acceso senza mailpit: va riavviato con.',
      );
    const nuovo = iscritto.json.user?.id ?? iscritto.json.id;
    creati.push(nuovo);
    const [rimasti] = query(`select count(*) from (
        select raw_user_meta_data as dati from auth.users where id = ${q(nuovo)}
        union all select identity_data from auth.identities where user_id = ${q(nuovo)}) x
      where dati ?| array['nome', 'cognome', 'data_nascita', 'consenso_promozioni', 'testo_consenso']`);
    verifica(
      rimasti === '0' && storia(nuovo) === 'promozioni t registrazione 2',
      'registrazione vera: i dati vanno nel profilo e non restano nell’account né nella sua identità',
      `copie rimaste ${rimasti}; ${storia(nuovo)}`,
    );

    // Chi registra l'indirizzo di un altro con la spunta: il titolare lo conferma con il codice o con
    // "Password dimenticata", e in tutti e due i casi il consenso riparte da spento.
    const conferme = [];
    for (const tipo of ['signup', 'recovery']) {
      const email = `consensi-${randomUUID().slice(0, 8)}@stress.test`;
      const registrato = await chiama('/auth/v1/signup', {
        corpo: {
          email,
          password: PASSWORD,
          data: { consenso_promozioni: true, testo_consenso: 2 },
        },
      });
      const id = registrato.json.user?.id ?? registrato.json.id;
      creati.push(id);
      const prima = storia(id);
      const codice = await chiama('/auth/v1/admin/generate_link', {
        token: stack.SERVICE_ROLE_KEY,
        corpo: { type: tipo, email, password: PASSWORD },
      });
      const verificato = await chiama('/auth/v1/verify', {
        corpo: { type: tipo, email, token: codice.json.email_otp },
      });
      // La stessa conferma toglie anche la password scelta prima (0091): i due trigger insieme.
      const [senzaPassword] = query(
        `select coalesce(encrypted_password, '') = '' from auth.users where id = ${q(id)}`,
      );
      const riacceso = await chiama('/rest/v1/rpc/cambia_consenso', {
        token: verificato.json.access_token,
        corpo: { quale: 'promozioni', valore: true, testo: 2 },
      });
      conferme.push({ tipo, prima, senzaPassword, stato: riacceso.stato, dopo: storia(id) });
    }
    verifica(
      conferme.every(
        (c) =>
          c.prima === 'promozioni t registrazione 2' &&
          c.senzaPassword === 't' &&
          c.stato === 200 &&
          c.dopo ===
            'promozioni t registrazione 2, promozioni f registrazione -, promozioni t app 2',
      ),
      'Auth vero: la conferma con il codice o con “Password dimenticata” spegne la spunta e toglie la password, l’app riaccende la spunta',
      JSON.stringify(conferme),
    );

    await chiama('/rest/v1/rpc/cambia_consenso', {
      token: cliente.token,
      corpo: { quale: 'promozioni', valore: true, testo: 2 },
    });
    const acceso = await chiama('/rest/v1/rpc/cambia_consenso', {
      token: cliente.token,
      corpo: { quale: 'abitudini', valore: true, testo: 2 },
    });
    // Una versione del testo mai uscita (0093): accendere si rifiuta e non lascia righe.
    const primaDi = storia(cliente.id);
    const inventata = await chiama('/rest/v1/rpc/cambia_consenso', {
      token: cliente.token,
      corpo: { quale: 'promozioni', valore: true, testo: 999 },
    });
    verifica(
      inventata.stato === 400 && storia(cliente.id) === primaDi,
      'API: una versione del testo inventata non entra nella storia dei consensi',
      `${inventata.stato}; ${storia(cliente.id)}`,
    );
    // Spegnere invece passa con qualunque numero (0094), e la versione resta non dichiarata.
    const spenta = await chiama('/rest/v1/rpc/cambia_consenso', {
      token: cliente.token,
      corpo: { quale: 'promozioni', valore: false, testo: -1 },
    });
    verifica(
      spenta.stato === 200 && spenta.json.promozioni === false,
      'API: spegnere un consenso passa anche con una versione assurda',
      `${spenta.stato}; ${storia(cliente.id)}`,
    );
    await chiama('/rest/v1/rpc/cambia_consenso', {
      token: cliente.token,
      corpo: { quale: 'promozioni', valore: true, testo: 2 },
    });
    await chiama('/rest/v1/rpc/cambia_consenso', {
      token: cliente.token,
      corpo: { quale: 'abitudini', valore: true, testo: 2 },
    });
    const [gettone] = query(
      `insert into private.disiscrizioni (cliente_id) values (${q(cliente.id)}) returning gettone`,
    );
    // Aprire l'indirizzo (GET) non deve fare niente: lo fanno i filtri antispam da soli.
    const aperto = await chiama(`/rest/v1/rpc/disiscrivi?gettone=${gettone}`, { metodo: 'GET' });
    const ancora = query(
      `select consenso_abitudini from public.profili where id = ${q(cliente.id)}`,
    )[0];
    const daAltro = await chiama('/rest/v1/rpc/disiscrivi', {
      token: altro.token,
      corpo: { gettone },
    });
    const daNessuno = await chiama('/rest/v1/rpc/disiscrivi', { corpo: { gettone: randomUUID() } });
    verifica(
      acceso.stato === 200 &&
        acceso.json.abitudini === true &&
        aperto.stato >= 400 &&
        ancora === 't',
      'API: il cliente accende il secondo consenso; una GET sul collegamento non toglie niente',
      `cambia ${acceso.stato}, GET ${aperto.stato}`,
    );
    verifica(
      daAltro.stato === 200 &&
        JSON.stringify(daAltro.json) === JSON.stringify(daNessuno.json) &&
        storia(cliente.id).endsWith('promozioni f link_email -, abitudini f link_email -') &&
        storia(altro.id) === 'promozioni f registrazione -',
      'API: si smette anche con l’accesso aperto di un altro account, e la risposta è sempre la stessa',
      `${daAltro.stato} ${JSON.stringify(daAltro.json)}; ${storia(cliente.id)}`,
    );
  } finally {
    if (creati.length) {
      const elenco = creati.map(q).join(',');
      query(`delete from auth.users where id in (${elenco});
delete from private.account_eliminati where id in (${elenco});`);
    }
  }
}

module.exports = { consensiSottoCarico };
