#!/usr/bin/env node
// Hook PreToolUse per gli agenti: blocca i comandi git distruttivi o che aggirano i controlli.
// Riceve su stdin il JSON dello strumento; esce con codice 2 per bloccare.
'use strict';

// `git` seguito da eventuali opzioni globali (-C dir, -c chiave=valore) e dal sottocomando.
const git = (sub) => new RegExp(`\\bgit(?:\\s+-[cC]\\s+\\S+)*\\s+${sub}\\b`);
const PROTECTED = '(?:refs\\/heads\\/)?(?:main|master)';

const RULES = [
  {
    reason: 'push forzato',
    test: (s) =>
      git('push').test(s) &&
      /\s(--force(-with-lease|-if-includes)?|-[a-zA-Z]*f[a-zA-Z]*)(?=\s|=|$)/.test(s),
  },
  { reason: 'push forzato con refspec +', test: (s) => git('push').test(s) && /\s\+\S+/.test(s) },
  {
    reason: 'push --mirror o --delete',
    test: (s) => git('push').test(s) && /\s(--mirror|--delete|-d)(?=\s|$)/.test(s),
  },
  {
    reason: 'push diretto o cancellazione su main/master',
    test: (s) => git('push').test(s) && new RegExp(`\\s(?:\\S*:)?${PROTECTED}(?=\\s|$)`).test(s),
  },
  { reason: 'reset --hard', test: (s) => git('reset').test(s) && /\s--hard\b/.test(s) },
  {
    reason: 'clean forzato',
    test: (s) => git('clean').test(s) && /\s(-[a-zA-Z]*f|--force)/.test(s),
  },
  {
    reason: 'cancellazione forzata di un branch',
    test: (s) =>
      git('branch').test(s) &&
      (/\s-[a-zA-Z]*D[a-zA-Z]*(?=\s|$)/.test(s) ||
        (/\s(--delete|-d)(?=\s|$)/.test(s) && /\s(--force|-f)(?=\s|$)/.test(s))),
  },
  {
    reason: 'scarta tutte le modifiche',
    test: (s) => git('checkout').test(s) && /\s(--\s+)?\.\/?(?=\s|$)/.test(s),
  },
  {
    reason: 'scarta le modifiche (checkout/switch forzato)',
    test: (s) =>
      (git('checkout').test(s) || git('switch').test(s)) &&
      /\s(-f|--force|--discard-changes)(?=\s|$)/.test(s),
  },
  {
    reason: 'scarta tutte le modifiche',
    test: (s) =>
      git('restore').test(s) &&
      /\s\.\/?(?=\s|$)/.test(s) &&
      (!/\s(--staged|-S)(?=\s|$)/.test(s) || /\s(--worktree|-W)(?=\s|$)/.test(s)),
  },
  {
    reason: 'salta gli hook (--no-verify)',
    test: (s) => /\bgit\b/.test(s) && /\s--no-verify\b/.test(s),
  },
  {
    reason: 'salta gli hook (commit -n)',
    test: (s) => git('commit').test(s) && /\s-[a-zA-Z]*n[a-zA-Z]*(?=\s|$)/.test(s),
  },
  { reason: 'salta gli hook (HUSKY=0)', test: (s) => /\bHUSKY=0\b/.test(s) },
  {
    reason: 'salta gli hook (core.hooksPath)',
    test: (s) => /\bgit\b/.test(s) && /core\.hooksPath/i.test(s),
  },
  {
    reason: 'riscrittura della storia',
    test: (s) => git('filter-branch').test(s) || git('filter-repo').test(s),
  },
  {
    reason: 'cancellazione di un riferimento',
    test: (s) => git('update-ref').test(s) && /\s-d(?=\s|$)/.test(s),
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

// Restituisce il motivo del blocco, o null se il comando può passare.
// Se l'ingresso non si legge, blocca: meglio un falso allarme che un comando non controllato.
function decide(input) {
  let command;
  try {
    command = JSON.parse(input)?.tool_input?.command;
  } catch {
    return 'ingresso del hook non leggibile';
  }
  if (typeof command !== 'string') return null;
  return findDangerousGit(command);
}

function main() {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (input += chunk));
  process.stdin.on('end', () => {
    const problem = decide(input);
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

module.exports = { findDangerousGit, decide };
