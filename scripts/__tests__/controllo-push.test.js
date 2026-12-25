const fs = require('node:fs');
const path = require('node:path');
const {
  commitDaControllare,
  branchRemoti,
  proveConDatabase,
  provaSuMisura,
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
