const { needsFullCi, changesDependencies, jobsNeeded } = require('../ci-changes');

describe('needsFullCi', () => {
  it.each([
    [['docs/flusso-git.md']],
    [['docs/spec/tappa-1.md', 'README.md']],
    [['design/riferimenti/home.jpg', 'design/home.png', 'design/app.pen']],
    [['design/README.md', 'design/riferimenti/mappa-dei-font.jpg']],
    [['DESIGN.md', 'CONTEXT.md']],
    [['.claude/skills/expo/SKILL.md', '.claude/skills/expo/references/router.md']],
  ])('CI leggera per %j', (files) => {
    expect(needsFullCi(files)).toBe(false);
  });

  it.each([
    [['src/app/index.tsx']],
    [['docs/flusso-git.md', 'package.json']],
    [['assets/images/icon.png']],
    [['.github/workflows/ci.yml']],
    [['scripts/check-attribution.js']],
    [['.claude/hooks/block-dangerous-git.js']],
    [['.claude/settings.json']],
    [['docs/esempio.ts']],
    [['design/prototipo.ts']],
    [['design/script.js']],
    [['design/tokens.json']],
    [['design/logo/galluccio-oro-piatto.svg']],
    [['docs/guida/design-system.md', 'design/tokens.json']],
  ])('CI completa per %j', (files) => {
    expect(needsFullCi(files)).toBe(true);
  });

  it('CI completa se non riesce a leggere i file cambiati', () => {
    expect(needsFullCi([])).toBe(true);
  });
});

describe('changesDependencies', () => {
  it.each([[['package.json']], [['src/app/index.tsx', 'package-lock.json']]])(
    'dipendenze cambiate in %j',
    (files) => {
      expect(changesDependencies(files)).toBe(true);
    },
  );

  it.each([[[]], [['src/app/index.tsx']], [['scripts/package.json.md', 'docs/package.json']]])(
    'dipendenze invariate in %j',
    (files) => {
      expect(changesDependencies(files)).toBe(false);
    },
  );

  const lock = (version, expo = '58.0.0') =>
    JSON.stringify({
      version,
      packages: { '': { version }, 'node_modules/expo': { version: expo } },
    });
  const pacchetto = (version, expo = '~58.0.0') =>
    JSON.stringify({ version, dependencies: { expo } });
  const cambio = (coppie) => (file) => coppie[file] ?? null;

  test("solo il numero di versione dell'app: dipendenze invariate", () => {
    const leggi = cambio({
      'package.json': { prima: pacchetto('0.2.0'), dopo: pacchetto('0.3.0') },
      'package-lock.json': { prima: lock('0.2.0'), dopo: lock('0.3.0') },
    });
    expect(changesDependencies(['package.json', 'package-lock.json'], leggi)).toBe(false);
  });

  test.each([
    ['una dipendenza', { 'package.json': [pacchetto('0.2.0'), pacchetto('0.3.0', '~59.0.0')] }],
    ['solo il lockfile', { 'package-lock.json': [lock('0.2.0'), lock('0.2.0', '58.0.1')] }],
    ['un file illeggibile', { 'package.json': [pacchetto('0.2.0'), '{'] }],
  ])('%s: dipendenze cambiate', (_, file) => {
    const leggi = (nome) => ({ prima: file[nome][0], dopo: file[nome][1] });
    expect(changesDependencies(Object.keys(file), leggi)).toBe(true);
  });
});

describe('jobsNeeded', () => {
  const tutti = { schermate: true, database: true, postino: true };

  it.each([
    [['src/app/index.tsx'], { schermate: true, database: false, postino: false }],
    [
      ['src/components/Pulsante.tsx', 'assets/images/icon.png', 'design/tokens.json'],
      { schermate: true, database: false, postino: false },
    ],
    [
      ['scripts/schermate.js', 'docs/guida/home.md'],
      { schermate: true, database: false, postino: false },
    ],
    [['app.config.ts'], { schermate: true, database: false, postino: false }],
    [
      ['supabase/migrations/20261214000000_0047_x.sql'],
      { schermate: false, database: true, postino: true },
    ],
    [
      ['supabase/tests/database/0047_x.test.sql'],
      { schermate: false, database: true, postino: true },
    ],
    [['scripts/stress-agenda.js'], { schermate: false, database: true, postino: true }],
    [['servizi/postino/src/coda.ts'], { schermate: false, database: false, postino: true }],
    [['infra/compose.yml'], { schermate: false, database: true, postino: true }],
    // I tipi del database stanno in src/ ma il job Database li confronta con lo schema.
    [['src/lib/database.types.ts'], tutti],
    [['supabase/migrations/x.sql', 'src/lib/database.types.ts', 'src/app/index.tsx'], tutti],
  ])('%j → %j', (files, attesi) => {
    expect(jobsNeeded(files)).toEqual(attesi);
  });

  // Tutto ciò che non è con certezza solo dell'app o solo del backend fa girare ogni controllo.
  it.each([
    [['package.json']],
    [['package-lock.json']],
    [['.nvmrc']],
    [['.github/workflows/ci.yml']],
    [['scripts/riprova-infra.js']],
    [['scripts/ci-changes.js']],
    [['scripts/__tests__/ci-changes.test.js']],
    [['eslint.config.js']],
    [['tsconfig.json']],
    [['un-file-nuovo.yml']],
    [['scripts/stress.js']],
    [['src/../supabase/x.sql']],
  ])('tutto per %j', (files) => {
    expect(jobsNeeded(files)).toEqual(tutti);
  });

  it('tutto se non riesce a leggere i file cambiati', () => {
    expect(jobsNeeded([])).toEqual(tutti);
  });

  it('niente per i soli documenti', () => {
    expect(jobsNeeded(['docs/flusso-git.md', 'README.md'])).toEqual({
      schermate: false,
      database: false,
      postino: false,
    });
  });
});
