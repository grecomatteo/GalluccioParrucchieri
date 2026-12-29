import { messaggioErrore } from '@/lib/accesso/errori';

describe('messaggioErrore', () => {
  it('traduce gli errori di accesso più comuni', () => {
    expect(messaggioErrore({ code: 'invalid_credentials' })).toMatch(/Email o password/);
    expect(messaggioErrore({ code: 'email_not_confirmed' })).toMatch(/codice/);
    expect(messaggioErrore({ code: 'user_already_exists' })).toMatch(/già registrata/);
    expect(messaggioErrore({ code: 'otp_expired' })).toMatch(/scaduto/);
    expect(messaggioErrore({ code: 'over_email_send_rate_limit' })).toMatch(/Aspetta/);
  });

  it("traduce gli errori della prenotazione dal codice nell'hint", () => {
    expect(messaggioErrore({ code: 'P0001', hint: 'oltre_limite' })).toMatch(/chiama/);
    expect(messaggioErrore({ code: 'P0001', hint: 'chiuso' })).toMatch(/chiuso/);
  });

  it("riconosce l'orario appena preso da un altro cliente", () => {
    expect(messaggioErrore({ code: '23P01' })).toMatch(/appena stato preso/);
  });

  it('dà un messaggio generico per tutto il resto, senza dettagli tecnici', () => {
    expect(messaggioErrore({ code: 'boh', message: 'relation "x" does not exist' })).toBe(
      'Il problema è nostro. Riprova, o chiama il salone.',
    );
    expect(messaggioErrore(new Error('Network request failed'))).toMatch(/Connessione/);
    expect(messaggioErrore(undefined)).toBe('Il problema è nostro. Riprova, o chiama il salone.');
  });
});

describe('problemi di rete', () => {
  it('riconosce la rete assente da Auth, dal database e dal tempo massimo', () => {
    const rete = /Connessione assente o lenta/;
    // Auth: errore della libreria, anche con il server che risponde 502 da Cloudflare.
    expect(messaggioErrore({ name: 'AuthRetryableFetchError', message: 'HTTP 502' })).toMatch(rete);
    // Database: oggetto semplice, non un Error.
    expect(messaggioErrore({ code: '', message: 'TypeError: Network request failed' })).toMatch(
      rete,
    );
    expect(
      messaggioErrore({
        code: '',
        message: 'TempoScaduto: Tempo massimo della richiesta superato',
      }),
    ).toMatch(rete);
    expect(messaggioErrore(new TypeError('Failed to fetch'))).toMatch(rete);
  });

  it('non scambia per rete un errore del server con un codice noto', () => {
    expect(messaggioErrore({ code: 'invalid_credentials', message: 'fetch' })).toMatch(
      /Email o password/,
    );
  });
});
