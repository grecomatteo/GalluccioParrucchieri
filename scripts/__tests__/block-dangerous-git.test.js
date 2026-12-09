const { findDangerousGit } = require('../../.claude/hooks/block-dangerous-git');

describe('findDangerousGit', () => {
  it('blocca se il JSON in ingresso non si legge', () => {
    const { decide } = require('../../.claude/hooks/block-dangerous-git');
    expect(decide('non json')).not.toBeNull();
    expect(decide(JSON.stringify({ tool_input: { command: 'git status' } }))).toBeNull();
  });

  it.each([
    'git status',
    'git push -u origin feat/prenotazioni',
    'git commit -m "feat: x"',
    'git checkout -b fix/login',
    'git restore src/app/index.tsx',
    'git branch -d feat/vecchio',
    'npm run verify',
    'git fetch origin main && git merge --no-edit FETCH_HEAD',
    'git restore --staged .',
    'git push -u origin feat/main-menu',
    'git checkout feat/x',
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
    'git push -uf origin feat/x',
    'git push origin HEAD:refs/heads/main',
    'git push origin :main',
    'git push --mirror',
    'git branch --delete --force feat/x',
    'git checkout -- ./',
    'git restore ./',
    'git restore --staged --worktree .',
    'git checkout -f',
    'git switch -f main',
    'git switch --discard-changes main',
    'HUSKY=0 git commit -m x',
    'git -c core.hooksPath=/dev/null commit -m x',
    'git update-ref -d refs/heads/main',
  ])('blocca: %s', (command) => {
    expect(findDangerousGit(command)).not.toBeNull();
  });
});
