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

// Riferimenti legittimi a file e cartelle dello strumento (es. .claude/skills, CLAUDE.md),
// purché il resto del percorso non contenga a sua volta un nome vietato.
const ALLOWED_PATH = /(^|[\s(`'"])\.claude((?:\/[\w.-]+)*\/?)/gi;
const ALLOWED_FILE = /\bCLAUDE\.md\b/gi;

const RULES = [
  { label: 'Co-Authored-By', pattern: /co-authored-by\s*:/i },
  { label: 'trailer *-Session', pattern: /^[\w-]+-session\s*:/im },
  { label: 'claude.ai / claude.com', pattern: /claude\.(ai|com)/i },
  { label: 'Generated with', pattern: /generated\s+(with|by)\b/i },
  { label: 'Anthropic', pattern: /anthropic/i },
  { label: 'Claude', pattern: /claude/i },
  { label: 'OpenAI', pattern: /openai/i },
  { label: 'ChatGPT', pattern: /chatgpt/i },
  { label: 'Copilot', pattern: /copilot/i },
  { label: 'Gemini', pattern: /\bgemini\b/i },
  { label: 'Codex', pattern: /\bcodex\b/i },
  { label: 'Cursor', pattern: /(made|written|built)\s+(with|by|in)\s+cursor\b|cursor\.(com|sh)/i },
];

// Toglie caratteri invisibili e uniforma le varianti Unicode, per non farsi aggirare.
function normalize(text) {
  return String(text)
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060-\u2064\ufeff\u00ad]/g, '');
}

function stripAllowed(line) {
  return line
    .replace(ALLOWED_PATH, (match, prefix, rest) => (/claude/i.test(rest) ? match : prefix))
    .replace(ALLOWED_FILE, '');
}

function findAttributionProblems(text) {
  const problems = [];
  normalize(text)
    .split(/\r?\n/)
    .forEach((line, index) => {
      const cleaned = stripAllowed(line);
      const rule = RULES.find((r) => r.pattern.test(cleaned));
      if (rule) problems.push(`riga ${index + 1}: contiene "${rule.label}" -> ${line.trim()}`);
    });
  return problems;
}

// Messaggio di commit come lo salva git: senza commenti e senza il diff di `git commit -v`.
function commitMessageBody(raw) {
  const lines = String(raw).split(/\r?\n/);
  const scissors = lines.findIndex((line) => /^# -+ >8 -+$/.test(line));
  return (scissors === -1 ? lines : lines.slice(0, scissors))
    .filter((line) => !line.startsWith('#'))
    .join('\n')
    .trimEnd();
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
  if (mode === 'commit-msg' && file)
    problems = findAttributionProblems(commitMessageBody(readFileSync(file, 'utf8')));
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

module.exports = { findAttributionProblems, findBranchProblems, commitMessageBody };
