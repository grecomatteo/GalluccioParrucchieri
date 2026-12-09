#!/usr/bin/env node
// Blocca ogni attribuzione a strumenti di IA in commit, PR e nomi dei branch.
// Regola permanente del progetto: vedi docs/flusso-git.md, sezione "Attribuzione".
//
// Uso:
//   node scripts/check-attribution.js commit-msg <file>   (hook commit-msg di husky)
//   node scripts/check-attribution.js ci                   (CI: usa BASE_SHA, HEAD_SHA, BRANCH, PR_TITLE, PR_BODY)
'use strict';

const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');

// Riferimenti legittimi a file e cartelle dello strumento (es. .claude/skills, CLAUDE.md).
const ALLOWED_TOKENS = [/(^|[\s(`'"])\.claude\/[^\s)`'"]*/gi, /\bCLAUDE\.md\b/gi];

const RULES = [
  { label: 'Co-Authored-By', pattern: /co-authored-by\s*:/i },
  { label: 'Claude-Session', pattern: /claude-session/i },
  { label: 'claude.ai / claude.com', pattern: /claude\.(ai|com)/i },
  { label: 'Generated with', pattern: /generated\s+(with|by)\s/i },
  { label: 'Anthropic', pattern: /anthropic/i },
  { label: 'Claude', pattern: /\bclaude\b/i },
];

function findAttributionProblems(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'));
  const problems = [];
  lines.forEach((line, index) => {
    let cleaned = line;
    for (const token of ALLOWED_TOKENS) cleaned = cleaned.replace(token, '$1');
    for (const rule of RULES) {
      if (rule.pattern.test(cleaned)) {
        problems.push(`riga ${index + 1}: contiene "${rule.label}" -> ${line.trim()}`);
        break;
      }
    }
  });
  return problems;
}

function findBranchProblems(branch) {
  return /^claude\//i.test(branch)
    ? [`il nome del branch "${branch}" usa il prefisso claude/`]
    : [];
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function checkCi(env) {
  const problems = [];
  if (env.BRANCH) problems.push(...findBranchProblems(env.BRANCH).map((p) => `branch: ${p}`));
  if (env.PR_TITLE)
    problems.push(...findAttributionProblems(env.PR_TITLE).map((p) => `titolo PR, ${p}`));
  if (env.PR_BODY)
    problems.push(...findAttributionProblems(env.PR_BODY).map((p) => `descrizione PR, ${p}`));
  if (env.BASE_SHA && env.HEAD_SHA) {
    const log = git([
      'log',
      '--format=%H%x1f%an <%ae>%x1f%cn <%ce>%x1f%B%x1e',
      `${env.BASE_SHA}..${env.HEAD_SHA}`,
    ]);
    for (const entry of log.split('\x1e')) {
      if (!entry.trim()) continue;
      const [sha, author, committer, body] = entry.trim().split('\x1f');
      const short = sha.slice(0, 7);
      const people = `${author}\n${committer}`;
      problems.push(
        ...findAttributionProblems(people).map((p) => `commit ${short} autore/committer, ${p}`),
      );
      problems.push(...findAttributionProblems(body).map((p) => `commit ${short} messaggio, ${p}`));
    }
  }
  return problems;
}

function main(argv, env) {
  const [mode, file] = argv;
  let problems;
  if (mode === 'commit-msg' && file) problems = findAttributionProblems(readFileSync(file, 'utf8'));
  else if (mode === 'ci') problems = checkCi(env);
  else {
    console.error('Uso: check-attribution.js commit-msg <file> | ci');
    return 2;
  }
  if (problems.length === 0) return 0;
  console.error('Attribuzione non ammessa (vedi docs/flusso-git.md):');
  for (const problem of problems) console.error(`  - ${problem}`);
  return 1;
}

if (require.main === module) process.exit(main(process.argv.slice(2), process.env));

module.exports = { findAttributionProblems, findBranchProblems };
