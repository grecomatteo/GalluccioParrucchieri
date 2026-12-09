const { findDangerousGit } = require('../../.claude/hooks/block-dangerous-git');

describe('findDangerousGit', () => {
  it.each([
    'git status',
    'git push -u origin feat/prenotazioni',
    'git commit -m "feat: x"',
    'git checkout -b fix/login',
    'git restore src/app/index.tsx',
    'git branch -d feat/vecchio',
    'npm run verify',
    'git fetch origin main && git merge --no-edit FETCH_HEAD',
  ])('lascia passare: %s', (command) => {
    expect(findDangerousGit(command)).toBeNull();
  });

  it.each([
    'git push --force origin feat/x',
    'git push -f origin feat/x',
    'git push --force-with-lease',
    'git push origin +feat/x',
    'git push origin main',
    'git push origin HEAD:main',
    'git push -u origin master',
    'git reset --hard HEAD~1',
    'git clean -fd',
    'git clean -xfd',
    'git clean --force',
    'git branch -D feat/x',
    'git checkout .',
    'git checkout -- .',
    'git restore .',
    'git commit --no-verify -m x',
    'git commit -n -m x',
    'git push --no-verify',
    'cd repo && git reset --hard',
    'git filter-branch --tree-filter x',
  ])('blocca: %s', (command) => {
    expect(findDangerousGit(command)).not.toBeNull();
  });
});
