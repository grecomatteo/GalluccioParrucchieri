const { needsFullCi } = require('../ci-changes');

describe('needsFullCi', () => {
  it.each([
    [['docs/flusso-git.md']],
    [['docs/spec/tappa-1.md', 'README.md']],
    [['design/logo.svg', 'design/home.png', 'design/app.pen']],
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
  ])('CI completa per %j', (files) => {
    expect(needsFullCi(files)).toBe(true);
  });

  it('CI completa se non riesce a leggere i file cambiati', () => {
    expect(needsFullCi([])).toBe(true);
  });
});
