const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  commitDaControllare,
  branchRemoti,
  proveConDatabase,
  provaSuMisura,
  hookMancante,
  ASPETTO,
  EXPO_DOCTOR,
} = require('../controllo-push');

describe('commitDaControllare', () => {
  const sha = 'a'.repeat(40);
  const zeri = '0'.repeat(40);

  it('prende i commit in uscita', () => {
    expect(commitDaControllare(`refs/heads/feat/x ${sha} refs/heads/feat/x ${zeri}\n`)).toEqual([
      sha,
    ]);
  });

  it('ignora la cancellazione di un branch remoto', () => {
    expect(commitDaControllare(`(delete) ${zeri} refs/heads/feat/x ${sha}\n`)).toEqual([]);
  });

  it('senza righe non c’è niente da controllare', () => {
    expect(commitDaControllare('')).toEqual([]);
  });
});

describe('proveConDatabase', () => {
  it.each([
    [['supabase/migrations/20261224000000_0001_x.sql'], true, true],
    [['scripts/stress-fedelta.js'], true, false],
    [['servizi/postino/src/coda.ts'], false, true],
    [['src/app/index.tsx', 'docs/spec/x.md'], false, false],
    [['src/lib/database.types.ts'], true, false],
    [['(tutto)'], true, true],
  ])('%j', (file, database, postino) => {
    expect(proveConDatabase(file)).toEqual({ database, postino });
  });
});

it('ogni prova di robustezza conta per il database, qualunque nome abbia', () => {
  const prove = fs
    .readdirSync(path.join(__dirname, '..'))
    .filter((file) => file.startsWith('stress-'));
  expect(prove.length).toBeGreaterThan(25);
  expect(prove.filter((file) => !proveConDatabase([`scripts/${file}`]).database)).toEqual([]);
});

it.each([
  [{ PATH: '/bin' }, false],
  [{ CI: 'true' }, true],
  [{ DB_CONTAINER: 'altro' }, true],
  [{ STRESS_SOLO: 'fedelta' }, true],
])('con %j la prova è su misura: %s', (env, atteso) => {
  expect(provaSuMisura(env)).toBe(atteso);
});

it('aspetto ed expo-doctor sono gli stessi comandi della CI', () => {
  const ci = fs.readFileSync(path.join(__dirname, '../../.github/workflows/ci.yml'), 'utf8');
  expect(ci.match(/expo-doctor@[\d.]+/g)).toEqual([EXPO_DOCTOR]);
  expect(ci).toContain(`run: ${ASPETTO}\n`);
});

it('branchRemoti guarda il nome con cui il branch arriva su GitHub', () => {
  const sha = 'a'.repeat(40);
  expect(branchRemoti(`HEAD ${sha} refs/heads/claude/x ${'0'.repeat(40)}\n`)).toEqual(['claude/x']);
});

describe('hookMancante', () => {
  const cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-'));
  const hook = path.join(cartella, 'pre-push');
  afterAll(() => fs.rmSync(cartella, { recursive: true, force: true }));

  it('manca in una cartella di lavoro nuova, ma non conta in CI', () => {
    expect(hookMancante(hook, {})).toBe(true);
    expect(hookMancante(hook, { CI: 'true' })).toBe(false);
  });

  // Windows non ha il permesso di esecuzione: lì git esegue l'hook comunque.
  const suPosix = process.platform === 'win32' ? it.skip : it;
  suPosix('c’è solo se git può eseguirlo', () => {
    fs.writeFileSync(hook, '#!/bin/sh\n', { mode: 0o644 });
    expect(hookMancante(hook, {})).toBe(true);
    fs.chmodSync(hook, 0o755);
    expect(hookMancante(hook, {})).toBe(false);
  });
});

it('verify controlla gli hook per prima cosa', () => {
  const { scripts } = require('../../package.json');
  expect(scripts.verify).toMatch(/^node scripts\/controllo-push\.js hook-installati && /);
});
