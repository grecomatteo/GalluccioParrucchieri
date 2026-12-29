#!/usr/bin/env node
// Dà un ruolo dello staff a un account del database LOCALE, per provare il gestionale.
// Uso: npm run db:staff -- <email> <ruolo> [scheda]
//   ruolo: proprietario | barbiere | nessuno (toglie ruoli e collegamento: torna cliente)
//   scheda: il nome del barbiere da collegare all'account; obbligatorio per "barbiere",
//           facoltativo per "proprietario" (il proprietario che è anche barbiere, come Luigi).
// L'account deve esistere (registrato dall'app). In prova e in produzione si usa l'SQL della guida
// del backend o, dalla PR 21 della tappa 3, "Chi può entrare" nel gestionale.
// Lavora solo sul container del Supabase locale (DB_CONTAINER per cambiarlo).
'use strict';

const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const RUOLI = ['proprietario', 'barbiere', 'nessuno'];

/** Il testo SQL per un valore, sempre tra apici (mai concatenato a mano). */
const testo = (valore) => `'${String(valore).replace(/'/g, "''")}'`;

/**
 * Il copione SQL che assegna il ruolo, in una transazione. Fallisce (e non cambia niente) se
 * l'account o la scheda non esistono, o se la scheda è già collegata a un altro account.
 */
function copione(email, ruolo, scheda) {
  if (!email || !RUOLI.includes(ruolo)) throw new Error('uso');
  if (ruolo === 'barbiere' && !scheda) throw new Error('Per il ruolo "barbiere" serve la scheda');
  if (ruolo === 'nessuno' && scheda) throw new Error('Con "nessuno" la scheda non serve');
  // I valori finiscono anche dentro blocchi do $$ … $$ e il copione passa da psql: niente $, \ e
  // caratteri di controllo, che uscirebbero dagli apici (email e nomi veri non li hanno).
  for (const valore of [email, scheda]) {
    if (valore && /[$\\\u0000-\u001f\u007f]/.test(valore)) {
      throw new Error('Email o scheda con caratteri non ammessi ($, \\ o a capo)');
    }
  }
  const utente = `(select id from auth.users where lower(email) = lower(btrim(${testo(email)})))`;
  const righe = [
    'begin;',
    `do $$ begin
  if ${utente} is null then raise exception 'Nessun account con questa email: registralo prima dall''app'; end if;
end $$;`,
    `delete from public.ruoli_utente where utente_id = ${utente};`,
    `delete from private.account_barbieri where utente_id = ${utente};`,
  ];
  if (ruolo !== 'nessuno') {
    righe.push(
      `insert into public.ruoli_utente (utente_id, ruolo) values (${utente}, ${testo(ruolo)});`,
    );
  }
  if (scheda) {
    righe.push(`do $$ begin
  if (select count(*) from public.barbieri where nome = ${testo(scheda)}) <> 1 then
    raise exception 'Scheda del barbiere non trovata (o più schede con lo stesso nome)';
  end if;
end $$;`);
    righe.push(`insert into private.account_barbieri (barbiere_id, utente_id)
select id, ${utente} from public.barbieri where nome = ${testo(scheda)};`);
  }
  righe.push(`select coalesce(string_agg(r.ruolo::text, ', '), 'cliente') || coalesce(' · scheda ' ||
  (select b.nome from private.account_barbieri ab join public.barbieri b on b.id = ab.barbiere_id
   where ab.utente_id = ${utente}), '')
from public.ruoli_utente r where r.utente_id = ${utente};`);
  righe.push('commit;');
  return righe.join('\n');
}

function container() {
  if (process.env.DB_CONTAINER) return process.env.DB_CONTAINER;
  const config = readFileSync(path.join(process.cwd(), 'supabase', 'config.jsonc'), 'utf8');
  const id = /"project_id"\s*:\s*"([^"]+)"/.exec(config)?.[1];
  if (!id) throw new Error('project_id non trovato in supabase/config.jsonc');
  return `supabase_db_${id}`;
}

function main([email, ruolo, scheda]) {
  let sql;
  try {
    sql = copione(email, ruolo, scheda);
  } catch (errore) {
    if (errore.message !== 'uso') console.error(errore.message);
    console.error('Uso: npm run db:staff -- <email> <proprietario|barbiere|nessuno> [scheda]');
    return 2;
  }
  const esito = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      container(),
      'psql',
      '-U',
      'postgres',
      '-X',
      '-q',
      '-tA',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: sql, encoding: 'utf8' },
  );
  if (esito.status !== 0) {
    console.error((esito.stderr || esito.error?.message || '').trim());
    return 1;
  }
  console.log(`${email.trim()}: ${esito.stdout.trim()}`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { container, copione, testo };
