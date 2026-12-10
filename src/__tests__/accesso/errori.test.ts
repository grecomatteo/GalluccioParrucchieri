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
      'Qualcosa non ha funzionato. Riprova tra poco.',
    );
    expect(messaggioErrore(new Error('Network request failed'))).toMatch(/Connessione/);
    expect(messaggioErrore(undefined)).toBe('Qualcosa non ha funzionato. Riprova tra poco.');
  });
});
