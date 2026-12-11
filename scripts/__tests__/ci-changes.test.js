const { needsFullCi, changesDependencies } = require('../ci-changes');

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
});
