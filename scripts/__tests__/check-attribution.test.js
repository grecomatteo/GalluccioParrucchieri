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
    ['feat: x\n\n## Generated with Claude Code', 'Generated with'],
    ['feat: x\n\nAI-Session: abc', 'Session'],
    ['feat: x\n\nGenerated with: tool', 'Generated with'],
    ['feat: x, by claude_code', 'Claude'],
    ['feat: x, by ClaudeCode', 'Claude'],
    ['feat: x, by Cl\u200baude', 'Claude'],
    ['feat: x\n\nhttps://chatgpt.com/c/123', 'ChatGPT'],
    ['Copilot <175728472+Copilot@users.noreply.github.com>', 'Copilot'],
    ['feat: scritto con OpenAI Codex', 'OpenAI'],
    ['feat: Made with Cursor', 'Cursor'],
    ['chore: aggiunge .claude/by-Claude', 'Claude'],
  ])('rifiuta %j', (text, expected) => {
    const problems = findAttributionProblems(text);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join(' ')).toContain(expected);
  });

  it('accetta parole comuni simili ai nomi vietati', () => {
    expect(findAttributionProblems('feat: paginazione con cursor e cursore')).toEqual([]);
  });

  it('di base controlla anche le righe che iniziano con #', () => {
    expect(findAttributionProblems('## Generated with Claude Code')).not.toEqual([]);
  });
});

describe('commitMessageBody', () => {
  const { commitMessageBody } = require('../check-attribution');

  it('toglie le righe di commento di git', () => {
    expect(commitMessageBody('feat: x\n# Co-Authored-By: Claude')).toBe('feat: x');
  });

  it('toglie il diff dopo la riga delle forbici di git commit -v', () => {
    const msg = 'feat: x\n# ------------------------ >8 ------------------------\n+ claude';
    expect(commitMessageBody(msg)).toBe('feat: x');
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
