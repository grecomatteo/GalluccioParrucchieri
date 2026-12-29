const { leggiArgomenti, MOMENTI } = require('../prova-date');

describe('prova con le date che rompono i test', () => {
  it('senza date usa tutto l’elenco, e ogni voce è una data vera', () => {
    expect(leggiArgomenti(['--', 'npx', 'jest'])).toEqual({
      momenti: MOMENTI,
      comando: ['npx', 'jest'],
    });
    for (const momento of MOMENTI) expect(Date.parse(momento)).not.toBeNaN();
  });

  it('con --data prova solo quelle', () => {
    const { momenti } = leggiArgomenti(['--data', '2030-01-01 10:00 UTC', '--', 'true']);
    expect(momenti).toEqual(['2030-01-01 10:00 UTC']);
  });

  it.each([
    [['npx', 'jest']],
    [['--']],
    [['--data', '--', 'x']],
    [['--data', 'domani', '--', 'x']],
  ])('argomenti sbagliati: %j', (argv) => expect(leggiArgomenti(argv)).toBeNull());
});
