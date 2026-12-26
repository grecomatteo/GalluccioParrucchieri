// Prova di robustezza di lavori, prodotti e categorie (migrazioni 0081 e 0082): richieste ripetute
// insieme, riordini incrociati, categorie e barbieri che spariscono mentre si pubblica, un
// proprietario che elimina l'account; poi i file veri attraverso Storage e i tempi degli elenchi
// pieni. La lancia scripts/stress-db.js.
'use strict';

const { randomUUID } = require('node:crypto');
const { PNG, stackLocale, token } = require('./stress-salone');
const { copioneTempi, tempiDa, mediana, soglia, misuraEntro } = require('./stress-tempi');

// Le letture dirette di src/lib/salone: un test dell'app controlla che siano le stesse del codice. Il
// backend finto delle schermate accetta qualunque colonna: solo l'API vera dice se una colonna, o la
// chiave con cui unisce due tabelle, non si può leggere.
const letture = require('./letture-pubbliche.json');

const BUCKET = 'salone-pubblico';
const RICARICA = "L'elenco è cambiato: ricaricalo";
const VERSIONE = "Qualcuno l'ha cambiato nel frattempo: ricarica";

const PULIZIA = `
delete from public.lavori where file like 'lavori/stress-%';
delete from public.prodotti where foto like 'prodotti/stress-%';
delete from public.categorie where nome like 'Stress %';
select set_config('storage.allow_delete_query', 'true', false) \\g /dev/null
delete from storage.objects where bucket_id = '${BUCKET}' and name ~ '^(lavori|prodotti)/stress-finto-';`;

async function contenutiSottoCarico({ dati, psql, query, come, q, verifica, conta }) {
  const [barbiereA, barbiereB] = dati.barbieri;
  const primo = dati.proprietario;
  const via = () => {
    const istante = new Date(Date.now() + 1500).toISOString();
    return `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  };
  const insieme = async (copioni) => {
    const alVia = via();
    const esiti = await Promise.all(copioni.map((c) => psql(alVia + c, ['-tA'])));
    return {
      righe: esiti.flatMap((e) => e.out.split('\n').filter(Boolean)),
      errori: conta(esiti.map((e) => e.err).join('\n')),
    };
  };
  const soli = (errori, previsti) => Object.keys(errori).every((m) => previsti.includes(m));
  const testo = (errori) => JSON.stringify(errori);
  // La riga di un file già caricato, come la lascia Storage.
  const carica = (percorsi) =>
    query(
      `insert into storage.objects (bucket_id, name) values ${percorsi.map((p) => `('${BUCKET}', ${q(p)})`).join(',')}`,
    );
  const nuovi = (cartella, quanti) => {
    const percorsi = Array.from(
      { length: quanti },
      () => `${cartella}/stress-finto-${randomUUID()}.webp`,
    );
    carica(percorsi);
    return percorsi;
  };
  const pubblica = (file, categoria, { barbiere = null, richiesta = randomUUID() } = {}) =>
    `select public.salva_lavoro(null, ${q(file)}, 1080, 1440, ${q(categoria)}, ${barbiere ? q(barbiere) : 'null'}, 'consenso', true, ${q(richiesta)}) ->> 'id';`;
  const prodotto = (foto, reparto) =>
    `select public.salva_prodotto(null, ${q(foto)}, 900, 900, 'Stress cera', '', 1400, 100, 'ml', ${q(reparto)}, true, ${q(randomUUID())}) ->> 'id' \\g /dev/null`;
  const ordinaProdotti =
    "select public.ordina_prodotti(array(select x.id::uuid from jsonb_to_recordset(public.salone_vetrina() -> 'prodotti') x (id text) order by random())) \\g /dev/null";

  query(PULIZIA);
  const [secondo] = query(`
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proprietario-contenuti@stress.test', '{"nome": "Secondo"}', '{}', now(), now())
returning id;`);
  query(
    `insert into public.ruoli_utente (utente_id, ruolo) values (${q(secondo)}, 'proprietario');`,
  );
  const [tipo, reparto] = query(
    `insert into public.categorie (ambito, nome, ordine) values ('lavori', 'Stress tipo', 100), ('vetrina', 'Stress reparto', 100) returning id;`,
  );

  try {
    // 1. La stessa pubblicazione dieci volte insieme (rete lenta, doppi tocchi).
    const [foto] = nuovi('lavori', 1);
    const richiesta = randomUUID();
    const ripetuta = await insieme(
      Array.from({ length: 10 }, (_, i) =>
        come(i % 2 ? primo : secondo, pubblica(foto, tipo, { richiesta })),
      ),
    );
    verifica(
      soli(ripetuta.errori, []) &&
        ripetuta.righe.length === 10 &&
        new Set(ripetuta.righe).size === 1,
      'la stessa pubblicazione 10 volte insieme: un lavoro solo, dieci risposte uguali',
      testo(ripetuta.errori),
    );

    // 2. Due proprietari riordinano mentre arrivano e spariscono prodotti.
    query(
      come(
        primo,
        nuovi('prodotti', 20)
          .map((p) => prodotto(p, reparto))
          .join('\n'),
      ),
    );
    const riordini = await insieme([
      ...[primo, secondo, primo, secondo].map((chi) =>
        Array.from({ length: 15 }, () => come(chi, ordinaProdotti)).join(''),
      ),
      nuovi('prodotti', 10)
        .map((p) => come(primo, prodotto(p, reparto)))
        .join(''),
      Array.from({ length: 10 }, () =>
        come(
          secondo,
          `select public.togli_prodotto((select id from public.prodotti where foto like 'prodotti/stress-%' order by random() limit 1)) \\g /dev/null`,
        ),
      ).join(''),
    ]);
    query(come(primo, ordinaProdotti));
    const [ordine] = query(
      `select count(*) = count(distinct ordine) and min(ordine) = 1 and max(ordine) = count(*) from public.prodotti`,
    );
    verifica(
      soli(riordini.errori, [RICARICA]) && ordine === 't',
      'due proprietari riordinano mentre i prodotti arrivano e spariscono: nessuno stallo, ordine senza doppi',
      testo(riordini.errori),
    );

    // 3. Una categoria si elimina, e un barbiere pure, mentre si pubblica e si cambia.
    let sbagliati = 0;
    const visti = {};
    for (let giro = 0; giro < 6; giro += 1) {
      const [passeggera] = query(
        `insert into public.categorie (ambito, nome) values ('lavori', 'Stress giro ${giro}') returning id;`,
      );
      const [passeggero] = query(
        `insert into public.barbieri (nome) values ('Stress passa ${giro}') returning id;`,
      );
      const [cambiato] = query(
        `insert into public.lavori (file, larghezza, altezza, categoria_id, barbiere_id, persona, richiesta)
         values ('lavori/stress-finto-cambia-${randomUUID()}.webp', 1, 1, ${q(tipo)}, ${q(passeggero)}, 'nessuno', gen_random_uuid()) returning id;`,
      );
      const esito = await insieme([
        ...nuovi('lavori', 3).map((f) =>
          come(primo, pubblica(f, passeggera, { barbiere: passeggero })),
        ),
        come(
          secondo,
          `select public.salva_lavoro(${q(cambiato)}, null, null, null, ${q(passeggera)}, ${q(passeggero)}, 'nessuno', true, null, (l ->> 'versione')::timestamptz)
from jsonb_array_elements(public.salone_lavori() -> 'lavori') l where l ->> 'id' = ${q(cambiato)} \\g /dev/null`,
        ),
        come(secondo, `select public.togli_categoria(${q(passeggera)}) \\g /dev/null`),
        come(primo, `delete from public.barbieri where id = ${q(passeggero)};`),
      ]);
      for (const [m, n] of Object.entries(esito.errori)) visti[m] = (visti[m] ?? 0) + n;
      if (
        !soli(esito.errori, [
          "Scegli una categoria dell'elenco",
          'Scegli un barbiere che lavora in salone',
          'È usata: spegnila, o sposta prima quello che contiene',
          VERSIONE,
        ])
      )
        sbagliati += 1;
    }
    verifica(
      sbagliati === 0,
      'categoria e barbiere eliminati mentre si pubblica: solo rifiuti previsti, nessuno stallo',
      testo(visti),
    );

    // 4. Il secondo proprietario elimina l'account mentre pubblica e mentre il primo cambia i suoi lavori.
    const suoi = nuovi('lavori', 20);
    query(
      suoi
        .slice(0, 10)
        .map((f) => come(secondo, pubblica(f, tipo, { barbiere: barbiereA })))
        .join(''),
    );
    const uscita = await insieme([
      suoi
        .slice(10)
        .map((f) => come(secondo, pubblica(f, tipo)))
        .join(''),
      Array.from({ length: 10 }, () =>
        come(
          primo,
          `select public.salva_lavoro((l ->> 'id')::uuid, null, null, null, ${q(tipo)}, ${q(barbiereB)}, 'consenso', true, null, (l ->> 'versione')::timestamptz)
from jsonb_array_elements(public.salone_lavori() -> 'lavori') l where l ->> 'categoria' = 'Stress tipo' \\g /dev/null`,
        ),
      ).join(''),
      `select pg_sleep(0.03) \\g /dev/null\n${come(secondo, 'select public.elimina_account() \\g /dev/null')}`,
    ]);
    const [appesi] = query(
      `select (select count(*) from auth.users where id = ${q(secondo)}) + (select count(*) from public.lavori where consenso_da = ${q(secondo)} or (persona = 'consenso') <> (consenso_il is not null))`,
    );
    verifica(
      soli(uscita.errori, [
        'Solo il proprietario',
        'Solo il salone',
        VERSIONE,
        "Questo lavoro non c'è più",
      ]) && appesi === '0',
      'un proprietario elimina l’account mentre pubblica: nessuno stallo, i lavori restano senza il suo nome',
      testo(uscita.errori),
    );

    await fileVeri({ dati, query, q, verifica, tipo });
  } finally {
    query(PULIZIA);
  }
}

/** Pubblicare e togliere come fa l'app: prima il file, poi la riga; il contrario nel togliere. */
async function fileVeri({ dati, query, q, verifica, tipo }) {
  const stack = stackLocale();
  const intesta = (utente) => ({
    apikey: stack.ANON_KEY,
    Authorization: `Bearer ${utente ? token(stack.JWT_SECRET, utente) : stack.ANON_KEY}`,
  });
  const proprietario = intesta(dati.proprietario);
  const cliente = intesta(dati.clienti[0]);
  const carica = (chi, nome) =>
    fetch(`${stack.API_URL}/storage/v1/object/${BUCKET}/${nome}`, {
      method: 'POST',
      headers: { ...chi, 'content-type': 'image/png' },
      body: PNG,
    }).then((r) => r.ok);
  const cancella = (chi, nome) =>
    fetch(`${stack.API_URL}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { ...chi, 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: [nome] }),
    }).then(async (r) => (await r.json()).length === 1);
  const chiama = (chi, funzione, corpo) =>
    fetch(`${stack.API_URL}/rest/v1/rpc/${funzione}`, {
      method: 'POST',
      headers: { ...chi, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    }).then(async (r) => ({ stato: r.status, json: await r.json().catch(() => null) }));
  const nome = `lavori/stress-vero-${randomUUID()}.png`;

  try {
    const daCliente = await carica(cliente, nome);
    const daProprietario = await carica(proprietario, nome);
    const corpo = {
      lavoro: null,
      file: nome,
      larghezza: 1,
      altezza: 1,
      categoria: tipo,
      barbiere: null,
      persona: 'nessuno',
      visibile: false,
      richiesta: randomUUID(),
    };
    const rifiutato = await chiama(cliente, 'salva_lavoro', corpo);
    const salvato = await chiama(proprietario, 'salva_lavoro', corpo);
    query(`update public.lavori set visibile = true where file = ${q(nome)}`);
    const esitiLetture = await Promise.all(
      [null, dati.clienti[0]].flatMap((chi) =>
        letture.map(async ({ tabella, colonne }) => {
          const sua = tabella === 'lavori' ? `&id=eq.${salvato.json?.id}` : '';
          const r = await fetch(
            `${stack.API_URL}/rest/v1/${tabella}?select=${encodeURIComponent(colonne)}${sua}`,
            { headers: intesta(chi) },
          );
          const righe = await r.json();
          const bene = r.ok && (tabella !== 'lavori' || righe.length === 1);
          return bene ? [] : [`${chi ? 'cliente' : 'visitatore'} ${tabella} ${r.status}`];
        }),
      ),
    );
    const letturaRotta = esitiLetture.flat();
    verifica(
      letture.some((l) => l.tabella === 'lavori') && letturaRotta.length === 0,
      'API: visitatore e cliente leggono tutto quello che chiede l’app, anche una foto da sola',
      letturaRotta.join(', '),
    );
    const cancellatoInUso = await cancella(proprietario, nome);
    const tolto = await chiama(proprietario, 'togli_lavoro', { lavoro: salvato.json?.id });
    const cancellatoCliente = await cancella(cliente, nome);
    const cancellato = await cancella(proprietario, nome);
    verifica(
      !daCliente && daProprietario && rifiutato.stato === 403 && salvato.stato === 200,
      'Storage e API: carica e pubblica solo il proprietario',
      `cliente ${rifiutato.stato}, proprietario ${salvato.stato}`,
    );
    verifica(
      !cancellatoInUso && tolto.json?.file?.[0] === nome && !cancellatoCliente && cancellato,
      'Storage: il file di un lavoro nascosto non si cancella finché il lavoro c’è; tolto il lavoro, sì',
    );
    const elenco = await fetch(
      `${stack.API_URL}/rest/v1/lavori?select=id,persona,consenso_da&limit=1`,
      { headers: intesta(null) },
    );
    const pubblico = await chiama(intesta(null), 'elenco_lavori', {});
    verifica(
      elenco.status === 401 && pubblico.stato === 200 && Array.isArray(pubblico.json.lavori),
      'API senza account: l’elenco si legge, il permesso di chi compare no',
      `permesso ${elenco.status}, elenco ${pubblico.stato}`,
    );
  } finally {
    const [resta] = query(
      `select count(*) from storage.objects where bucket_id = '${BUCKET}' and name = ${q(nome)}`,
    );
    if (resta !== '0') {
      query(`delete from public.lavori where file = ${q(nome)}`);
      await cancella(
        { apikey: stack.SERVICE_ROLE_KEY, Authorization: `Bearer ${stack.SERVICE_ROLE_KEY}` },
        nome,
      );
    }
  }
}

/** 500 lavori e 100 prodotti: i tempi della specifica, letti da un visitatore. */
async function prestazioniContenuti({ dati, query, come, verifica }) {
  query(PULIZIA);
  try {
    const [tipoA] = query(`
insert into public.categorie (ambito, nome, ordine) values ('lavori', 'Stress uno', 101), ('lavori', 'Stress due', 102), ('vetrina', 'Stress tre', 101) returning id;`);
    query(`
insert into public.lavori (file, larghezza, altezza, categoria_id, barbiere_id, persona, creato_il, richiesta)
select 'lavori/stress-finto-' || i || '.webp', 1080, 1440,
       (select id from public.categorie where nome = case when i % 10 < 9 then 'Stress uno' else 'Stress due' end),
       (select id from public.barbieri where nome = 'Stress A'), 'nessuno', now() - i * interval '1 hour', gen_random_uuid()
from generate_series(1, 560) i;
insert into public.prodotti (foto, larghezza, altezza, nome, descrizione, prezzo_centesimi, quantita, unita, categoria_id, ordine, richiesta)
select 'prodotti/stress-finto-' || i || '.webp', 900, 900, 'Stress prodotto ' || i, repeat('x', 140), 1400, 100, 'ml',
       (select id from public.categorie where nome = 'Stress tre'), i, gen_random_uuid()
from generate_series(1, 100) i;
analyze public.lavori; analyze public.prodotti; analyze public.categorie;`);
    // La ventesima pagina del filtro "Stress uno": 19 pagine da 24 righe sono già state lette.
    const [segno] = query(`
select jsonb_build_object('creato_il', creato_il, 'id', id) from public.lavori
where categoria_id = '${tipoA}' order by creato_il desc, id desc offset 19 * 24 - 1 limit 1`);
    const visitatore = (corpo) => `begin;\nset local role anon;\n${corpo}\ncommit;\n`;
    const misura = (chi, sql) => mediana(tempiDa(query(chi(copioneTempi(sql)), ['-tA'])));
    const proprietario = (corpo) => come(dati.proprietario, corpo);
    const prove = [
      ['contenuti_home', visitatore, 'select public.contenuti_home()', 10],
      ['elenco_vetrina, 100 prodotti', visitatore, 'select public.elenco_vetrina()', 10],
      [
        'elenco_lavori, prima pagina con filtro',
        visitatore,
        `select public.elenco_lavori('${tipoA}')`,
        15,
      ],
      [
        'elenco_lavori, ventesima pagina con filtro',
        visitatore,
        `select public.elenco_lavori('${tipoA}', null, '${segno}')`,
        15,
      ],
      ['salone_lavori', proprietario, 'select public.salone_lavori()', 15],
      ['salone_vetrina', proprietario, 'select public.salone_vetrina()', 15],
    ];
    for (const [nome, chi, sql, limite] of prove) {
      const esito = misuraEntro(soglia(limite), () => misura(chi, sql));
      verifica(esito.ok, `contenuti: ${nome} sotto ${soglia(limite)} ms`, esito.dettaglio);
    }
  } finally {
    query(PULIZIA);
  }
}

module.exports = { contenutiSottoCarico, prestazioniContenuti };
