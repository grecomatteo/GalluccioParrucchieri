// Prova di robustezza dei dati del salone (migrazione 0013): contatti aggiornati da più sessioni
// insieme e foto dei barbieri caricate e cancellate in parallelo attraverso il servizio Storage
// vero (HTTP), che è l'unico a controllare tipo e misura dei file. La lancia scripts/stress-db.js.
'use strict';

const { createHmac, randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { Buffer } = require('node:buffer');

const BUCKET = 'salone-pubblico';
const MB = 1024 * 1024;

/** Indirizzo dell'API e chiavi dello stack locale (mai di produzione). */
function stackLocale() {
  const uscita = execFileSync('node', ['scripts/supabase.js', 'status', '-o', 'json'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const stato = JSON.parse(String(uscita));
  for (const chiave of ['API_URL', 'ANON_KEY', 'SERVICE_ROLE_KEY', 'JWT_SECRET'])
    if (!stato[chiave]) throw new Error(`Stack locale senza ${chiave}: avvialo con Storage`);
  return stato;
}

/** Token di accesso di un utente firmato con il segreto locale, come lo darebbe Auth. */
function token(segreto, utente) {
  const parte = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const testa = parte({ alg: 'HS256', typ: 'JWT' });
  const corpo = parte({
    sub: utente,
    role: 'authenticated',
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const firma = createHmac('sha256', segreto).update(`${testa}.${corpo}`).digest('base64url');
  return `${testa}.${corpo}.${firma}`;
}

// PNG valido di 1 × 1 pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function contattiConcorrenti({ dati, psql, query, come, q, verifica, conta }) {
  // Il proprietario aggiorna i contatti da 8 sessioni insieme, con valori validi e non validi;
  // intanto 4 clienti provano a scriverli. Solo rifiuti dei controlli, nessun valore dei clienti.
  const COLONNE = 'indirizzo, citta, telefono, whatsapp, instagram, latitudine, longitudine';
  const prima = query(`select row_to_json(i) from public.impostazioni_salone i`)[0];
  const validi = [
    `telefono = '+390212345678'`,
    `whatsapp = '+393331234567'`,
    `instagram = 'galluccio.stress'`,
    `latitudine = 41.9, longitudine = 12.5`,
    `latitudine = null, longitudine = null`,
    `indirizzo = 'Via Stress 1', citta = 'Roma'`,
    `telefono = '  +390298765432  '`,
    `instagram = ''`,
  ];
  const sbagliati = [
    `telefono = '02 1234'`,
    `whatsapp = '+39📞1234567'`,
    `instagram = '@stress'`,
    `latitudine = 91, longitudine = 12`,
    `latitudine = 41.9, longitudine = null`,
    `indirizzo = 'riga' || chr(10) || 'due'`,
    `citta = repeat('x', 81)`,
    `latitudine = 'NaN', longitudine = 0`,
  ];
  const via = new Date(Date.now() + 2000).toISOString();
  const alVia = `select pg_sleep(greatest(0, extract(epoch from (${q(via)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
  const sessioni = [];
  for (let s = 0; s < 8; s += 1) {
    let sql = alVia;
    for (let i = 0; i < 60; i += 1) {
      const lista = Math.random() < 0.5 ? validi : sbagliati;
      const scelta = lista[Math.floor(Math.random() * lista.length)];
      sql += come(dati.proprietario, `update public.impostazioni_salone set ${scelta};`);
    }
    sessioni.push(psql(sql));
  }
  for (let s = 0; s < 4; s += 1) {
    let sql = alVia;
    for (let i = 0; i < 30; i += 1)
      sql += come(
        dati.clienti[s],
        `update public.impostazioni_salone set telefono = '+399999999999', instagram = 'cliente.furbo';`,
      );
    sessioni.push(psql(sql));
  }
  const esiti = await Promise.all(sessioni);
  const errori = conta(esiti.map((e) => e.err).join('\n'));
  const inattesi = Object.keys(errori).filter((m) => !/violates check constraint/.test(m));
  verifica(
    inattesi.length === 0,
    'contatti aggiornati da 8 sessioni del proprietario: solo i rifiuti dei controlli',
    inattesi.join(' | '),
  );
  const riga = query(`select coalesce(telefono, ''), coalesce(instagram, ''),
  (latitudine is null) = (longitudine is null), coalesce(indirizzo, '') !~ '[[:cntrl:]]'
from public.impostazioni_salone`)[0].split('|');
  verifica(
    riga[0] !== '+399999999999' &&
      riga[1] !== 'cliente.furbo' &&
      riga[2] === 't' &&
      riga[3] === 't',
    'contatti: nessun valore scritto dai clienti, coordinate insieme, indirizzo su una riga',
    riga.join(' | '),
  );
  // Rimette i contatti di prima (seed locale), così la prova non lascia tracce.
  query(`update public.impostazioni_salone set (${COLONNE}) =
  (select ${COLONNE} from json_populate_record(null::public.impostazioni_salone, ${q(prima)}))`);
}

async function salvataggiConVersione({ dati, psql, query, come, q, verifica, conta }) {
  // I moduli Contatti e Regole (PR 21 della tappa 3) leggono la riga e poi scrivono solo le colonne
  // cambiate con un update filtrato su aggiornato_il, la versione letta. Due prove, con letture e
  // scritture in transazioni diverse come fa l'app: 12 sessioni del proprietario con la stessa
  // versione nello stesso istante (ne passa una sola); poi 8 sessioni che leggono e riscrivono un
  // contatore 40 volte ciascuna (nessun aggiornamento perso: il valore cresce di quante scritture
  // sono passate), mentre un cliente fa lo stesso e non scrive mai.
  const prima = query(`select minuti_promemoria_prima from public.impostazioni_salone`)[0];
  try {
    query(`update public.impostazioni_salone set minuti_promemoria_prima = 15`);
    const versione = query(`select aggiornato_il from public.impostazioni_salone`)[0];
    const alVia = (istante) =>
      `select pg_sleep(greatest(0, extract(epoch from (${q(istante)}::timestamptz - clock_timestamp())))) \\g /dev/null\n`;
    const scritte = (esiti) =>
      esiti.reduce((n, e) => n + (e.out.match(/SCRITTO/g)?.length ?? 0), 0);

    const via = new Date(Date.now() + 2000).toISOString();
    const gara = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        psql(
          alVia(via) +
            come(
              dati.proprietario,
              `update public.impostazioni_salone set minuti_promemoria_prima = ${16 + i}
               where aggiornato_il = ${q(versione)} returning 'SCRITTO';`,
            ),
        ),
      ),
    );
    verifica(
      scritte(gara) === 1,
      'impostazioni: 12 salvataggi insieme con la stessa versione, ne passa uno',
      `${scritte(gara)} scritti`,
    );

    const inizio = Number(
      query(`select minuti_promemoria_prima from public.impostazioni_salone`)[0],
    );
    const giro = (utente) => {
      let sql = '';
      for (let i = 0; i < 40; i += 1) {
        sql += come(
          utente,
          `select minuti_promemoria_prima as m, aggiornato_il as v from public.impostazioni_salone \\gset`,
        );
        sql += `select pg_sleep(random() * 0.005) \\g /dev/null\n`;
        sql += come(
          utente,
          `update public.impostazioni_salone set minuti_promemoria_prima = :m + 1
           where aggiornato_il = :'v' returning 'SCRITTO';`,
        );
      }
      return sql;
    };
    const via2 = new Date(Date.now() + 2000).toISOString();
    const [proprietario, cliente] = await Promise.all([
      Promise.all(Array.from({ length: 8 }, () => psql(alVia(via2) + giro(dati.proprietario)))),
      Promise.all([psql(alVia(via2) + giro(dati.clienti[0]))]),
    ]);
    const passate = scritte(proprietario);
    const fine = Number(query(`select minuti_promemoria_prima from public.impostazioni_salone`)[0]);
    const errori = conta([...proprietario, ...cliente].map((e) => e.err).join('\n'));
    verifica(
      passate > 0 && fine - inizio === passate,
      'impostazioni: 8 sessioni leggono e riscrivono con la versione, nessun aggiornamento perso',
      `${passate} scritture, valore cresciuto di ${fine - inizio}`,
    );
    verifica(
      scritte(cliente) === 0 && Object.keys(errori).length === 0,
      'impostazioni: il cliente con la versione giusta non scrive, e nessun errore inatteso',
      [`${scritte(cliente)} scritte dal cliente`, ...Object.keys(errori)].join(' | '),
    );
  } finally {
    query(`update public.impostazioni_salone set minuti_promemoria_prima = ${Number(prima)}`);
  }
}

async function fotoInParallelo({ dati, query, verifica }) {
  const stack = stackLocale();
  const api = `${stack.API_URL}/storage/v1`;
  const proprietario = {
    apikey: stack.ANON_KEY,
    Authorization: `Bearer ${token(stack.JWT_SECRET, dati.proprietario)}`,
  };
  const cliente = {
    apikey: stack.ANON_KEY,
    Authorization: `Bearer ${token(stack.JWT_SECRET, dati.clienti[0])}`,
  };
  const servizio = {
    apikey: stack.SERVICE_ROLE_KEY,
    Authorization: `Bearer ${stack.SERVICE_ROLE_KEY}`,
  };
  const carica = (intestazioni, nome, corpo, tipo = 'image/png', extra = {}) =>
    fetch(`${api}/object/${BUCKET}/${nome}`, {
      method: 'POST',
      headers: { ...intestazioni, 'content-type': tipo, ...extra },
      body: corpo,
    });
  const cancella = (intestazioni, nomi) =>
    fetch(`${api}/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { ...intestazioni, 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: nomi }),
    });
  const pubblica = (nome) => fetch(`${api}/object/public/${BUCKET}/${nome}`);
  // Storage risponde 400 a ogni rifiuto e mette il motivo vero in statusCode (403, 409, 413, 415).
  const motivo = async (risposta) =>
    risposta.ok
      ? '200'
      : String((await risposta.json().catch(() => ({}))).statusCode ?? risposta.status);
  const prefisso = `barbieri/stress-${randomUUID().slice(0, 8)}`;

  // Il bucket ha i limiti della migrazione (config.jsonc lo ricrea in locale: non deve divergere).
  const bucket = query(
    `select public, file_size_limit, array_to_string(allowed_mime_types, ',') from storage.buckets where id = '${BUCKET}'`,
  )[0];
  verifica(
    bucket === 't|5242880|image/jpeg,image/png,image/webp',
    'bucket salone-pubblico: pubblico, 5 MB, JPEG/PNG/WebP (migrazione e config.jsonc uguali)',
    bucket,
  );

  try {
    // 10 caricamenti dello stesso file nello stesso istante: uno solo crea il file.
    const stesso = `${prefisso}-uguale.png`;
    const gara = await Promise.all(
      Array.from({ length: 10 }, () => carica(proprietario, stesso, PNG)),
    );
    const stati = await Promise.all(gara.map(motivo));
    verifica(
      stati.filter((s) => s === '200').length === 1 &&
        stati.filter((s) => s === '409').length === 9,
      '10 caricamenti dello stesso file insieme: uno passa, gli altri ricevono 409 (esiste già)',
      stati.join(','),
    );
    const sovrascrivi = await motivo(
      await carica(proprietario, stesso, PNG, 'image/png', { 'x-upsert': 'true' }),
    );
    verifica(
      sovrascrivi === '403',
      'una foto esistente non si sovrascrive nemmeno con upsert (ogni foto nuova ha un nome nuovo)',
      `motivo ${sovrascrivi}`,
    );

    // Cancellazioni e caricamenti della stessa foto mescolati: alla fine database e file
    // pubblico raccontano la stessa cosa, e nessuna risposta è un errore del server.
    let incoerenze = 0;
    let erroriServer = 0;
    for (let giro = 0; giro < 15; giro += 1) {
      const nome = `${prefisso}-giro${giro}.png`;
      await carica(proprietario, nome, PNG);
      const corsa = await Promise.all([
        ...Array.from({ length: 4 }, () => cancella(proprietario, [nome])),
        ...Array.from({ length: 4 }, () => carica(proprietario, nome, PNG)),
      ]);
      erroriServer += corsa.filter((r) => r.status >= 500).length;
      const nelDatabase = Number(
        query(
          `select count(*) from storage.objects where bucket_id = '${BUCKET}' and name = '${nome}'`,
        )[0],
      );
      const visibile = (await pubblica(nome)).ok;
      if (nelDatabase > 1 || (nelDatabase === 1) !== visibile) incoerenze += 1;
    }
    verifica(
      incoerenze === 0 && erroriServer === 0,
      'cancellazioni e caricamenti in parallelo della stessa foto: database e file sempre coerenti',
      `incoerenze ${incoerenze}, errori del server ${erroriServer}`,
    );

    // Limiti controllati dal servizio Storage.
    const limiti = {
      testo: await motivo(await carica(proprietario, `${prefisso}-testo.png`, 'x', 'text/plain')),
      svg: await motivo(
        await carica(proprietario, `${prefisso}-svg.png`, '<svg/>', 'image/svg+xml'),
      ),
      gif: await motivo(await carica(proprietario, `${prefisso}-gif.png`, PNG, 'image/gif')),
      oltre5MB: await motivo(
        await carica(proprietario, `${prefisso}-grande.png`, Buffer.alloc(5 * MB + 1)),
      ),
      esatti5MB: await motivo(
        await carica(proprietario, `${prefisso}-limite.png`, Buffer.alloc(5 * MB)),
      ),
    };
    verifica(
      limiti.testo === '415' &&
        limiti.svg === '415' &&
        limiti.gif === '415' &&
        limiti.oltre5MB === '413' &&
        limiti.esatti5MB === '200',
      'Storage rifiuta testo, SVG, GIF (415) e file oltre 5 MB (413); accetta 5 MB esatti',
      JSON.stringify(limiti),
    );

    // Permessi via API: cartella, estensione, ruoli.
    const fuori = await motivo(await carica(proprietario, `altro/stress-${randomUUID()}.png`, PNG));
    const estensione = await motivo(await carica(proprietario, `${prefisso}-x.gif`, PNG));
    const daCliente = await motivo(await carica(cliente, `${prefisso}-cliente.png`, PNG));
    const daVisitatore = await motivo(
      await carica({ apikey: stack.ANON_KEY }, `${prefisso}-anonimo.png`, PNG),
    );
    const elencoVisitatore = await fetch(`${api}/object/list/${BUCKET}`, {
      method: 'POST',
      headers: { apikey: stack.ANON_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ prefix: 'barbieri/' }),
    }).then((r) => r.json());
    const cancellaCliente = await cancella(cliente, [stesso]).then((r) => r.json());
    const ancoraLi = (await pubblica(stesso)).ok;
    verifica(
      [fuori, estensione, daCliente, daVisitatore].every((m) => m === '403') &&
        Array.isArray(elencoVisitatore) &&
        elencoVisitatore.length === 0 &&
        Array.isArray(cancellaCliente) &&
        cancellaCliente.length === 0 &&
        ancoraLi,
      'via API: niente fuori da barbieri/, niente estensioni strane, clienti e visitatori non caricano, non elencano, non cancellano',
      `fuori ${fuori}, gif ${estensione}, cliente ${daCliente}, visitatore ${daVisitatore}`,
    );
    const misura = await fetch(`${api}/render/image/public/${BUCKET}/${stesso}?width=64&height=64`);
    verifica(
      misura.ok,
      'la foto in misura ridotta (/render/image/) risponde',
      `stato ${misura.status}`,
    );
  } finally {
    // Pulizia con la chiave di servizio (solo locale): i file di questa prova.
    const nomi = query(
      `select name from storage.objects where bucket_id = '${BUCKET}' and (name like '${prefisso}%' or name like 'altro/stress-%')`,
    );
    if (nomi.length) await cancella(servizio, nomi);
  }
}

module.exports = {
  contattiConcorrenti,
  salvataggiConVersione,
  fotoInParallelo,
  stackLocale,
  token,
  PNG,
};
