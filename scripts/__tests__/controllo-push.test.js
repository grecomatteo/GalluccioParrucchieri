const { commitDaControllare } = require('../controllo-push');

describe('commitDaControllare', () => {
  const sha = 'a'.repeat(40);
  const zeri = '0'.repeat(40);

  it('prende i commit in uscita', () => {
    expect(commitDaControllare(`refs/heads/feat/x ${sha} refs/heads/feat/x ${zeri}\n`)).toEqual([
      sha,
    ]);
  });

  it('ignora la cancellazione di un branch remoto', () => {
    expect(commitDaControllare(`(delete) ${zeri} refs/heads/feat/x ${sha}\n`)).toEqual([]);
  });

  it('senza righe non c’è niente da controllare', () => {
    expect(commitDaControllare('')).toEqual([]);
  });
});
