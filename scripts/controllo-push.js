#!/usr/bin/env node
// Controllo prima del push (hook pre-push di Husky): fa sul computer gli stessi controlli della CI,
// così un push rotto non parte e non arriva l'email di CI fallita.
//
//   node scripts/controllo-push.js hook    dall'hook .husky/pre-push (riceve i ref su stdin)
//   node scripts/controllo-push.js hook-installati   all'inizio di `npm run verify`
//   node scripts/controllo-push.js segna   in fondo a `npm run verify`: annota il commit verificato
//   node scripts/controllo-push.js database   mentre si lavora: le prove con il database del punto 5
//
// Cosa fa l'hook, con la stessa regola della CI (scripts/ci-changes.js):
//   1. formato: se Prettier trova file non formattati li formatta e ferma il push (resta da fare
//      il commit dei file sistemati);
//   2. se la PR tocca codice o configurazione: `npm run verify`, saltato se è appena passato sullo
//      stesso commit con la cartella pulita;
//   3. nome del branch, autori e messaggi dei commit, ordine delle migrazioni rispetto a main;
//   4. con codice o configurazione: detector dell'aspetto e `npm audit` del postino; se cambiano le
//      dipendenze anche `npm audit` dell'app ed `expo-doctor`, che in CI fermano solo quelle PR;
//   5. se tocca il database, le sue prove o il postino e il Supabase locale è acceso: test pgTAP,
//      controlli, prova di robustezza, tipi TypeScript aggiornati, integrazione del postino. Le
//      prove lunghe già passate con gli stessi file e lo stesso database non si ripetono
//      (scripts/segni-database.js). Se Supabase è spento lo dice e lascia fare alla CI.
// Resta solo alla CI la prova delle schermate su tutti i dispositivi, troppo lunga: l'hook lo ricorda.
'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {
  needsFullCi,
  changesDependencies,
  lettore,
  jobsNeeded,
  isSoloBackend,
  TIPI_DATABASE,
} = require('./ci-changes');
const { findBranchProblems } = require('./check-attribution');
const { impronta, segni, unaVoltaSola } = require('./segni-database');

const ZERI = /^0+$/;
// Gli stessi comandi della CI (lo controlla scripts/__tests__/controllo-push.test.js).
const ASPETTO = 'node .claude/skills/unslop-anything/scripts/detect.js --fail-on noticeable src/';
const EXPO_DOCTOR = 'expo-doctor@1.21.9';

function git(args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

/** Nomi dei branch con cui arrivano su GitHub (terzo campo): possono non essere quello locale. */
function branchRemoti(stdin) {
  return stdin
    .split('\n')
    .map((riga) => riga.trim().split(/\s+/))
    .filter((campi) => campi.length === 4 && !ZERI.test(campi[1]))
    .map((campi) => campi[2])
    .filter((ref) => ref.startsWith('refs/heads/'))
    .map((ref) => ref.slice('refs/heads/'.length));
}

function prova(args) {
  try {
    return git(args);
  } catch {
    return null;
  }
}

function esegui(comando, ambiente = {}) {
  console.log(`\n> ${comando}`);
  const env = { ...process.env, ...ambiente };
  return spawnSync(comando, { shell: true, stdio: 'inherit', env }).status === 0;
}

function fileSegno() {
  return path.join(git(['rev-parse', '--git-dir']), 'verify-ok');
}

const cartellaPulita = () => git(['status', '--porcelain']) === '';

/** Commit in uscita, dalle righe "<ref locale> <sha locale> <ref remoto> <sha remoto>" di git. */
function commitDaControllare(stdin) {
  return stdin
    .split('\n')
    .map((riga) => riga.trim().split(/\s+/))
    .filter((campi) => campi.length === 4 && !ZERI.test(campi[1]))
    .map((campi) => campi[1]);
}

/** File cambiati rispetto a main, come li vede la CI della PR. */
function fileCambiati(sha) {
  const base = prova(['merge-base', sha, 'origin/main']);
  if (!base) return null; // senza origin/main non si sa: si controlla tutto
  const elenco = git(['diff', '--name-only', '--no-renames', `${base}...${sha}`]);
  return elenco.split('\n').filter(Boolean);
}

/**
 * Quali controlli con il database servono: file del backend, comprese le prove di robustezza
 * (scripts/stress-*.js), e tipi generati. Per gli altri file (dipendenze, CI) li fa la CI. "(tutto)" vuol dire che i file non si conoscono.
 */
function proveConDatabase(cambiati) {
  const delPostino = (file) => file.startsWith('servizi/postino/');
  const tutto = cambiati.includes('(tutto)');
  return {
    database:
      tutto ||
      cambiati.some((file) => file === TIPI_DATABASE || (isSoloBackend(file) && !delPostino(file))),
    postino: tutto || cambiati.some((file) => file.startsWith('supabase/') || delPostino(file)),
  };
}

/** Controlli della CI che non stanno in `npm run verify` e non vogliono il database. */
function controllaComeInCi(sha, cambiati, completa) {
  const base = prova(['rev-parse', 'origin/main']);
  if (!base || !cambiati) {
    console.warn(
      '\nAttenzione: non trovo il punto di partenza da origin/main (manca, o la copia è parziale). ' +
        'I controlli sulle differenze li farà la CI.',
    );
    return true;
  }
  const ambiente = { BASE_SHA: base, HEAD_SHA: sha };
  if (!esegui('node scripts/check-attribution.js ci', ambiente)) return false;
  if (!esegui(`node scripts/ordine-migrazioni.js ${base} ${sha}`)) return false;
  if (!completa) return true;
  if (!esegui(ASPETTO)) return false;
  const riprova = 'node scripts/riprova-infra.js --';
  if (!esegui(`${riprova} npm audit --prefix servizi/postino --omit=dev --audit-level=high`))
    return false;
  // Come in CI: avvisi di sicurezza e versioni dell'SDK fermano solo chi cambia le dipendenze.
  if (!changesDependencies(cambiati, lettore(base, sha))) return true;
  return (
    esegui(`${riprova} npm audit --omit=dev --audit-level=high`) &&
    esegui(`${riprova} npx --yes ${EXPO_DOCTOR}`)
  );
}

function supabaseAcceso() {
  return (
    spawnSync(process.execPath, [path.join(__dirname, 'supabase.js'), 'status'], {
      stdio: 'ignore',
    }).status === 0
  );
}

/**
 * Il database locale di adesso: il contenitore, quando è partito (configurazione, immagini e dati
 * nuovi entrano con un riavvio o un db:reset) e le migrazioni applicate, testo compreso.
 * null se non si legge.
 */
function databaseLocale() {
  const config = fs.readFileSync(path.join('supabase', 'config.jsonc'), 'utf8');
  const progetto = /"project_id"\s*:\s*"([^"]+)"/.exec(config)?.[1];
  const contenitore = `supabase_db_${progetto}`;
  const sql = `select md5(string_agg(version || ':' || coalesce(array_to_string(statements, ';'), ''), '|' order by version))
from supabase_migrations.schema_migrations`;
  const docker = (...argomenti) => {
    const { status, stdout } = spawnSync('docker', argomenti, { encoding: 'utf8' });
    return status === 0 ? stdout.trim() : '';
  };
  const avvio = docker('inspect', '-f', '{{.Id}} {{.State.StartedAt}}', contenitore);
  const migrazioni = docker('exec', contenitore, 'psql', '-U', 'postgres', '-XtA', '-c', sql);
  return avvio && migrazioni ? `${avvio} ${migrazioni}` : null;
}

/** Variabili che cambiano le prove: soglie doppie (CI), un altro database, giri in più o in meno. */
const provaSuMisura = (env) =>
  Object.keys(env).some(
    (nome) => nome === 'CI' || nome === 'DB_CONTAINER' || nome.startsWith('STRESS_'),
  );

/** Lancia una prova lunga, se non è già passata su questi file e questo database. */
function provaLunga(prova) {
  if (provaSuMisura(process.env)) return esegui(`npm run ${prova}`);
  const elenco = () =>
    git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
      .split('\0')
      .filter(Boolean);
  const leggi = (file) => (fs.existsSync(file) ? fs.readFileSync(file) : null);
  return unaVoltaSola({
    prova,
    calcola: () =>
      impronta({
        file: elenco(),
        riguarda: (file) => proveConDatabase([file]).database,
        leggi,
        database: databaseLocale(),
      }),
    registro: segni(path.join(git(['rev-parse', '--git-dir']), 'prove-database-ok.json')),
    lancia: (nome) => esegui(`npm run ${nome}`),
  });
}

/** `fermaSeTipiVecchi`: false mentre si lavora, quando i tipi nuovi non sono ancora in un commit. */
function controllaDatabase({ database, postino, fermaSeTipiVecchi = true }) {
  if (!supabaseAcceso()) {
    console.warn(
      '\nAttenzione: la PR tocca il backend ma il Supabase locale è spento. Test pgTAP, controlli e ' +
        'prova di robustezza li farà la CI; per farli ora: npm run db:avvia, poi ripeti il push.',
    );
    return true;
  }
  // Prima le prove di pochi secondi, poi le lunghe: un errore semplice non aspetta dieci minuti, e i
  // tipi rigenerati (che contano nell'impronta) sono già a posto quando le lunghe cominciano.
  if (postino && !esegui('npm run postino:integrazione')) return false;
  if (!database) return true;
  if (!esegui('npm run db:controlli') || !esegui('npm run db:tipi')) return false;
  if (fermaSeTipiVecchi && !esegui('git diff --exit-code --stat src/lib/database.types.ts')) {
    console.error(
      '\nI tipi del database erano vecchi: li ho rigenerati in src/lib/database.types.ts. ' +
        'Fai il commit e ripeti il push.',
    );
    return false;
  }
  return provaLunga('db:test') && provaLunga('db:stress');
}

function hook(stdin) {
  const commit = commitDaControllare(stdin);
  if (commit.length === 0) return 0; // solo cancellazioni di branch
  // Migrazioni e differenze si confrontano con il main di adesso, come fa la CI.
  prova(['fetch', '--quiet', 'origin', 'main']);
  const head = git(['rev-parse', 'HEAD']);
  const pulita = cartellaPulita();
  if (!pulita)
    console.warn(
      'Attenzione: ci sono modifiche non salvate in un commit. I controlli guardano la cartella ' +
        'com’è adesso, non solo i commit che stai inviando.',
    );

  const cambiati = commit.flatMap((sha) => fileCambiati(sha) ?? ['(tutto)']);
  const completa = needsFullCi([...new Set(cambiati)]);

  if (!esegui('npx prettier --check . --log-level warn')) {
    esegui('npx prettier --write . --log-level warn');
    console.error(
      '\nPush fermato: alcuni file non erano formattati e li ho appena sistemati. ' +
        'Controlla con git status, fai il commit e ripeti il push.',
    );
    return 1;
  }

  if (branchRemoti(stdin).some((nome) => findBranchProblems(nome).length > 0)) {
    console.error('\nPush fermato: il nome del branch non è ammesso (docs/flusso-git.md).');
    return 1;
  }
  for (const sha of commit) {
    if (!controllaComeInCi(sha, fileCambiati(sha), completa)) {
      console.error('\nPush fermato: un controllo che gira anche in CI non è passato (sopra).');
      return 1;
    }
  }

  if (completa) {
    let segno = null;
    try {
      segno = fs.readFileSync(fileSegno(), 'utf8').trim();
    } catch {
      // nessun verify registrato
    }
    if (pulita && segno === head && commit.every((sha) => sha === head)) {
      console.log('npm run verify è già passato su questo commit: non lo ripeto.');
    } else if (!esegui('npm run verify')) {
      console.error('\nPush fermato: npm run verify non è passato (dettagli sopra).');
      return 1;
    }
  }

  const prove = proveConDatabase(cambiati);
  if ((prove.database || prove.postino) && !controllaDatabase(prove)) {
    console.error('\nPush fermato: i controlli del backend non sono passati.');
    return 1;
  }

  if (completa && jobsNeeded(cambiati).schermate) {
    console.warn(
      '\nLe schermate su tutti i dispositivi le prova la CI (qui durano troppo). Se hai cambiato la ' +
        'UI, prima della PR prova le schermate toccate: npm run schermate -- --nomi <inizio del nome>',
    );
  }
  return 0;
}

/**
 * Git salta in silenzio un hook che non c'è. Succede in una cartella di `git worktree`: la
 * configurazione è condivisa, ma .husky/_ è fuori da git e lì non nasce da sola.
 * In CI gli hook non servono: i controlli li fanno i job.
 */
function hookMancante(percorso, env) {
  if (env.CI) return false;
  try {
    fs.accessSync(percorso, fs.constants.X_OK);
    return false;
  } catch {
    return true;
  }
}

function controllaHook() {
  if (!hookMancante(git(['rev-parse', '--git-path', 'hooks/pre-push']), process.env)) return 0;
  console.error(
    'In questa cartella mancano gli hook di git: commit e push partirebbero senza controlli. ' +
      'Installali con: npx husky',
  );
  return 1;
}

function segna() {
  // Solo con la cartella pulita il verify ha provato esattamente il commit.
  if (cartellaPulita()) fs.writeFileSync(fileSegno(), `${git(['rev-parse', 'HEAD'])}\n`);
  return 0;
}

function main([modo]) {
  if (modo === 'hook-installati') return controllaHook();
  if (modo === 'segna') return segna();
  if (modo === 'database') {
    if (!supabaseAcceso()) {
      console.error('Il Supabase locale è spento: npm run db:avvia, poi ripeti.');
      return 1;
    }
    return controllaDatabase({ database: true, postino: true, fermaSeTipiVecchi: false }) ? 0 : 1;
  }
  if (modo === 'hook') {
    let stdin = '';
    try {
      stdin = fs.readFileSync(0, 'utf8');
    } catch {
      // nessun ingresso: niente da inviare
    }
    return hook(stdin);
  }
  console.error('Uso: controllo-push.js hook | hook-installati | segna | database');
  return 2;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = {
  commitDaControllare,
  branchRemoti,
  proveConDatabase,
  provaSuMisura,
  hookMancante,
  ASPETTO,
  EXPO_DOCTOR,
};
