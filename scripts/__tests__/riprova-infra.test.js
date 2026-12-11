const { problemaDiInfrastruttura, leggiArgomenti } = require('../riprova-infra');

describe('problemaDiInfrastruttura', () => {
  // Uscite vere delle esecuzioni fallite su GitHub (10-11/12/2026).
  it.each([
    'failed to bind host port 0.0.0.0:54322/tcp: address already in use',
    'Error response from daemon: error from registry: Rate exceeded',
    'npm error code ECONNRESET\nnpm error network aborted',
    'npm error code EAI_AGAIN getaddrinfo EAI_AGAIN registry.npmjs.org',
    'Get "https://public.ecr.aws/v2/": net/http: TLS handshake timeout',
    'toomanyrequests: You have reached your pull rate limit',
    'failed to do request: Get "https://x.cloudfront.net/v2/": dial tcp: lookup x.cloudfront.net: no such host',
  ])('rilancia per %j', (uscita) => {
    expect(problemaDiInfrastruttura(uscita)).toBe(true);
  });

  it.each([
    'ERROR: syntax error at or near "array" (SQLSTATE 42601)',
    '# Failed test 106: "il postino non legge né scrive nessuna tabella direttamente"',
    'FAIL src/__tests__/accesso/provider.test.ts',
    'NO   30 clienti leggono e prenotano insieme',
    'found 2 high severity vulnerabilities',
    '',
  ])('non rilancia un errore vero: %j', (uscita) => {
    expect(problemaDiInfrastruttura(uscita)).toBe(false);
  });

  it('un errore vero vince anche se c’è un avviso del registro nella stessa uscita', () => {
    const uscita =
      'error from registry: Rate exceeded\nERROR: syntax error at or near "array" (SQLSTATE 42601)';
    expect(problemaDiInfrastruttura(uscita)).toBe(false);
  });
});

describe('leggiArgomenti', () => {
  it('legge tentativi, pulizia e comando', () => {
    expect(leggiArgomenti(['--tentativi', '2', '--pulizia', 'echo ok', '--', 'npm', 'ci'])).toEqual(
      { tentativi: 2, pulizia: 'echo ok', comando: ['npm', 'ci'] },
    );
  });

  it('di base fa tre tentativi', () => {
    expect(leggiArgomenti(['--', 'npm', 'ci'])).toEqual({
      tentativi: 3,
      pulizia: null,
      comando: ['npm', 'ci'],
    });
  });

  it.each([
    [[]],
    [['npm', 'ci']],
    [['--']],
    [['--tentativi', '9', '--', 'x']],
    [['--boh', '--', 'x']],
  ])('rifiuta %j', (argv) => {
    expect(leggiArgomenti(argv)).toBeNull();
  });
});
