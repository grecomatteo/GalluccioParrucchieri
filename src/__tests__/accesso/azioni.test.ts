import * as AppleAuthentication from 'expo-apple-authentication';

import {
  accedi,
  accediConAppleIos,
  confermaEmail,
  eliminaAccount,
  verificaCodiceRecupero,
  registrati,
} from '@/lib/accesso/azioni';
import { consumaUscitaVoluta } from '@/lib/accesso/uscita';
import type { ClientSupabase } from '@/lib/supabase';

jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  signInAsync: jest.fn(),
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  randomUUID: () => 'nonce-in-chiaro',
  digestStringAsync: jest.fn(async (_alg: string, testo: string) => `impronta-di-${testo}`),
}));

function clientFinto() {
  const update = jest.fn(() => ({ eq: jest.fn(async () => ({ error: null })) }));
  const auth = {
    signUp: jest.fn(async () => ({ data: { user: { identities: [{}] } }, error: null })),
    verifyOtp: jest.fn(async () => ({ error: null })),
    updateUser: jest.fn(async () => ({ error: null })),
    signOut: jest.fn(async () => ({ error: null })),
    signInWithPassword: jest.fn(async () => ({ error: null })),
    signInWithIdToken: jest.fn(async () => ({ data: { user: { id: 'utente-1' } }, error: null })),
  };
  const sb = {
    auth,
    rpc: jest.fn(async () => ({ error: null })),
    from: jest.fn(() => ({ update })),
  };
  return { sb: sb as unknown as ClientSupabase, auth, rpc: sb.rpc, from: sb.from, update };
}

describe('registrati', () => {
  it('passa al server i dati che il trigger copia nel profilo', async () => {
    const { sb, auth } = clientFinto();

    const esito = await registrati(
      {
        nome: 'Anna',
        cognome: 'Rossi',
        email: 'anna@example.com',
        password: 'forbici2026',
        dataNascita: '1990-05-12',
        consensoPromozioni: true,
      },
      sb,
    );

    expect(esito).toEqual({ ok: true });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'anna@example.com',
      password: 'forbici2026',
      options: {
        data: {
          nome: 'Anna',
          cognome: 'Rossi',
          data_nascita: '1990-05-12',
          consenso_promozioni: true,
        },
      },
    });
  });

  it('restituisce un messaggio in italiano se il server rifiuta', async () => {
    const { sb, auth } = clientFinto();
    auth.signUp.mockResolvedValueOnce({ error: { code: 'user_already_exists' } } as never);

    const esito = await registrati(
      {
        nome: 'Anna',
        cognome: 'Rossi',
        email: 'anna@example.com',
        password: 'forbici2026',
        dataNascita: '1990-05-12',
        consensoPromozioni: false,
      },
      sb,
    );

    expect(esito).toEqual({
      ok: false,
      messaggio: expect.stringMatching(/già registrata/),
      codice: 'user_already_exists',
    });
  });
});

it("riconosce un'email già registrata anche quando il server risponde ok", async () => {
  const { sb, auth } = clientFinto();
  auth.signUp.mockResolvedValueOnce({ data: { user: { identities: [] } }, error: null } as never);

  const esito = await registrati(
    {
      nome: 'Anna',
      cognome: 'Rossi',
      email: 'anna@example.com',
      password: 'forbici2026',
      dataNascita: '1990-05-12',
      consensoPromozioni: false,
    },
    sb,
  );

  expect(esito).toEqual({
    ok: false,
    messaggio: expect.stringMatching(/già registrata/),
    codice: 'user_already_exists',
  });
});

describe('codici via email', () => {
  it('conferma la registrazione con il codice a 6 cifre', async () => {
    const { sb, auth } = clientFinto();

    await confermaEmail(' Anna@Example.com ', ' 123456 ', sb);

    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'anna@example.com',
      token: '123456',
      type: 'email',
    });
  });

  it('controlla il codice per la nuova password con il tipo "recovery"', async () => {
    const { sb, auth } = clientFinto();
    auth.verifyOtp.mockResolvedValueOnce({ error: { code: 'otp_expired' } } as never);

    const esito = await verificaCodiceRecupero(' Anna@Example.com ', ' 000000 ', sb);

    expect(esito.ok).toBe(false);
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'anna@example.com',
      token: '000000',
      type: 'recovery',
    });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});

describe('accediConAppleIos', () => {
  it("manda ad Apple l'impronta del nonce e a Supabase il nonce in chiaro, poi salva il nome", async () => {
    const { sb, auth, update } = clientFinto();
    jest.mocked(AppleAuthentication.signInAsync).mockResolvedValueOnce({
      identityToken: 'token-apple',
      fullName: { givenName: 'Anna', familyName: 'Rossi' },
    } as never);

    const esito = await accediConAppleIos(sb);

    expect(esito).toEqual({ ok: true });
    expect(AppleAuthentication.signInAsync).toHaveBeenCalledWith(
      expect.objectContaining({ nonce: 'impronta-di-nonce-in-chiaro' }),
    );
    expect(auth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'apple',
      token: 'token-apple',
      nonce: 'nonce-in-chiaro',
    });
    expect(update).toHaveBeenCalledWith({ nome: 'Anna', cognome: 'Rossi' });
  });

  it('non mostra errori se il cliente chiude la finestra di Apple', async () => {
    const { sb } = clientFinto();
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });

    expect(await accediConAppleIos(sb)).toEqual({ ok: false, annullato: true, messaggio: '' });
  });
});

describe('eliminaAccount', () => {
  it('elimina i dati sul server e poi chiude la sessione sul dispositivo', async () => {
    const { sb, rpc, auth } = clientFinto();

    expect(await eliminaAccount(sb)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('elimina_account');
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    // La guardia della schermata porta alla Home, non all'accesso.
    expect(consumaUscitaVoluta()).toBe(true);
    expect(consumaUscitaVoluta()).toBe(false);
  });

  it("non chiude la sessione se il server non ha eliminato l'account", async () => {
    const { sb, rpc, auth } = clientFinto();
    rpc.mockResolvedValueOnce({ error: { code: 'P0001', hint: 'ultimo_proprietario' } } as never);

    const esito = await eliminaAccount(sb);

    expect(esito).toEqual({
      ok: false,
      messaggio: expect.stringMatching(/unico proprietario/),
      codice: 'P0001',
    });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(consumaUscitaVoluta()).toBe(false);
  });
});

describe('accedi', () => {
  it("passa il codice dell'errore, così la schermata sa che l'email non è confermata", async () => {
    const { sb, auth } = clientFinto();
    auth.signInWithPassword.mockResolvedValueOnce({
      error: { code: 'email_not_confirmed', message: 'Email not confirmed' },
    } as never);

    expect(await accedi(' Anna@Example.com ', 'forbici2026', sb)).toEqual({
      ok: false,
      messaggio: expect.stringMatching(/Conferma/),
      codice: 'email_not_confirmed',
    });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'anna@example.com',
      password: 'forbici2026',
    });
  });

  it('senza codice (rete assente) non ne inventa uno', async () => {
    const { sb, auth } = clientFinto();
    auth.signInWithPassword.mockRejectedValueOnce(new TypeError('Network request failed'));
    expect(await accedi('anna@example.com', 'forbici2026', sb)).toEqual({
      ok: false,
      messaggio: expect.stringMatching(/Connessione/),
    });
  });
});
