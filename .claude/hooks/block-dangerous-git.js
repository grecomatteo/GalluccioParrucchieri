#!/usr/bin/env node
// Hook PreToolUse per gli agenti: blocca i comandi git distruttivi o che aggirano i controlli.
// Riceve su stdin il JSON dello strumento; esce con codice 2 per bloccare.
'use strict';

const git = (sub) => new RegExp(`\\bgit(?:\\s+-[cC]\\s+\\S+)*\\s+${sub}\\b`);

const RULES = [
  {
    reason: 'push forzato',
    test: (s) => git('push').test(s) && /\s(--force(-with-lease)?|-f)(?=\s|=|$)/.test(s),
  },
  { reason: 'push forzato con refspec +', test: (s) => git('push').test(s) && /\s\+\S+/.test(s) },
  {
    reason: 'push diretto su main/master',
    test: (s) => git('push').test(s) && /\s(?:\S+:)?(main|master)(?=\s|$)/.test(s),
  },
  { reason: 'reset --hard', test: (s) => git('reset').test(s) && /\s--hard\b/.test(s) },
  {
    reason: 'clean forzato',
    test: (s) => git('clean').test(s) && /\s(-[a-zA-Z]*f|--force)/.test(s),
  },
  {
    reason: 'cancellazione forzata di un branch',
    test: (s) => git('branch').test(s) && /\s(-D|-[a-zA-Z]*D[a-zA-Z]*)(?=\s|$)/.test(s),
  },
  {
    reason: 'scarta tutte le modifiche',
    test: (s) => git('checkout').test(s) && /\s(--\s+)?\.(?=\s|$)/.test(s),
  },
  {
    reason: 'scarta tutte le modifiche',
    test: (s) => git('restore').test(s) && /\s\.(?=\s|$)/.test(s),
  },
  {
    reason: 'salta gli hook (--no-verify)',
    test: (s) => /\bgit\b/.test(s) && /\s--no-verify\b/.test(s),
  },
  {
    reason: 'salta gli hook (commit -n)',
    test: (s) => git('commit').test(s) && /\s-[a-zA-Z]*n[a-zA-Z]*(?=\s|$)/.test(s),
  },
  {
    reason: 'riscrittura della storia',
    test: (s) => git('filter-branch').test(s) || git('filter-repo').test(s),
  },
];

function findDangerousGit(command) {
  const segments = String(command).split(/&&|\|\||;|\||\n/);
  for (const segment of segments) {
    const s = ` ${segment.trim()} `;
    const rule = RULES.find((r) => r.test(s));
    if (rule) return `${rule.reason}: "${segment.trim()}"`;
  }
  return null;
}

function main() {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (input += chunk));
  process.stdin.on('end', () => {
    let command = '';
    try {
      command = JSON.parse(input)?.tool_input?.command ?? '';
    } catch {
      process.exit(0);
    }
    const problem = findDangerousGit(command);
    if (problem) {
      console.error(
        `BLOCCATO (${problem}). Questo comando è vietato in questa repo: vedi docs/flusso-git.md.`,
      );
      process.exit(2);
    }
    process.exit(0);
  });
}

if (require.main === module) main();

module.exports = { findDangerousGit };
