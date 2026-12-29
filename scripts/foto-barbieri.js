#!/usr/bin/env node
// Mette le foto dei barbieri nel Supabase LOCALE, dove l'app le legge: file nello Storage, percorso
// nella scheda. Uso: npm run db:foto -- <cartella>
// Nella cartella c'è un file per barbiere, con il nome mostrato nell'app: "Luigi G." → luigi-g.webp.
// Le foto sono ritratti di persone vere e non entrano mai nella repo (docs/guida/backend.md, "Foto
// dei barbieri"). In produzione le carica il proprietario dal gestionale.
'use strict';

const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { existsSync, readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');

const { container, testo } = require('./db-staff');
const { stackLocale } = require('./stress-salone');

const TIPI = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };

/** "Luigi G." → "luigi-g", "Niccolò D’A." → "niccolo-d-a": il nome del file di un barbiere. */
const nomeFile = (nome) =>
  nome
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Il file della foto di un barbiere, o null se nella cartella non c'è. */
function fotoDi(cartella, nome) {
  const file = Object.keys(TIPI).map((tipo) => path.join(cartella, nomeFile(nome) + tipo));
  return file.find((f) => existsSync(f)) ?? null;
}

/** Tutte le schede insieme o nessuna. La foto di prima, rimasta sola, la toglie il gestionale. */
const copione = (foto) =>
  [
    'begin;',
    ...foto.map(
      (f) =>
        `update public.barbieri set foto_percorso = ${testo(f.percorso)} where id = ${testo(f.id)};`,
    ),
    'commit;',
  ].join('\n');

function psql(sql) {
  const comando = `exec -i ${container()} psql -U postgres -X -q -tA -v ON_ERROR_STOP=1`;
  const esito = spawnSync('docker', comando.split(' '), { input: sql, encoding: 'utf8' });
  if (esito.status !== 0) throw new Error((esito.stderr || esito.error?.message || '').trim());
  return esito.stdout.trim();
}

async function main([cartella]) {
  if (!cartella || !existsSync(cartella)) {
    console.error('Uso: npm run db:foto -- <cartella con luigi-g.webp, vincenzo-v.webp…>');
    return 2;
  }
  const barbieri = JSON.parse(
    psql(`select coalesce(json_agg(json_build_object('id', id, 'nome', nome)), '[]')
from public.barbieri;`),
  );
  const { API_URL, SERVICE_ROLE_KEY } = stackLocale();
  const caricate = [];
  for (const { id, nome } of barbieri) {
    const file = fotoDi(cartella, nome);
    if (!file) {
      console.log(`${nome}: nessuna foto, restano le iniziali`);
      continue;
    }
    // Nome sempre nuovo: la cache delle foto non si svuota da sola.
    const percorso = `barbieri/${randomUUID()}${path.extname(file)}`;
    const risposta = await fetch(`${API_URL}/storage/v1/object/salone-pubblico/${percorso}`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        'Content-Type': TIPI[path.extname(file)],
      },
      body: readFileSync(file),
    });
    if (!risposta.ok) throw new Error(`${nome}: ${risposta.status} ${await risposta.text()}`);
    caricate.push({ id, percorso });
    console.log(`${nome}: ${path.basename(file)}`);
  }
  if (caricate.length === 0) {
    console.error(`Nessuna foto riconosciuta tra: ${readdirSync(cartella).join(', ')}`);
    return 1;
  }
  psql(copione(caricate));
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (esito) => process.exit(esito),
    (errore) => {
      console.error(errore.message);
      process.exit(1);
    },
  );
}

module.exports = { copione, fotoDi, nomeFile };
