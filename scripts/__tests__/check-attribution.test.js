const { findAttributionProblems } = require('../check-attribution');

describe('findAttributionProblems', () => {
  it.each([
    'feat: aggiunge il calendario',
    'chore: aggiorna .claude/skills/expo alla versione fissata',
    'docs: aggiorna CLAUDE.md',
    'fix(auth): gestisce il codice scaduto\n\nRefs: #12',
  ])('accetta un testo pulito: %s', (text) => {
    expect(findAttributionProblems(text)).toEqual([]);
  });

  it.each([
    ['feat: x\n\nCo-Authored-By: Claude <noreply@anthropic.com>', 'Co-Authored-By'],
    ['feat: x\n\nClaude-Session: https://example.com/abc', 'Claude-Session'],
    ['feat: x\n\nhttps://claude.ai/code/session_123', 'claude.ai'],
    ['🤖 Generated with [Claude Code](https://claude.com/claude-code)', 'Generated with'],
    ['feat: scritto da Claude', 'Claude'],
    ['feat: idea di Anthropic', 'Anthropic'],
  ])('rifiuta %j', (text, expected) => {
    const problems = findAttributionProblems(text);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join(' ')).toContain(expected);
  });

  it('ignora le righe di commento di git', () => {
    expect(findAttributionProblems('feat: x\n# Co-Authored-By: Claude')).toEqual([]);
  });
});

describe('branch name', () => {
  const { findBranchProblems } = require('../check-attribution');

  it('accetta i prefissi del flusso git', () => {
    expect(findBranchProblems('feat/prenotazioni')).toEqual([]);
    expect(findBranchProblems('renovate/expo-58.x')).toEqual([]);
  });

  it('rifiuta il prefisso claude/', () => {
    expect(findBranchProblems('claude/project-thread-abc')).not.toEqual([]);
  });
});
