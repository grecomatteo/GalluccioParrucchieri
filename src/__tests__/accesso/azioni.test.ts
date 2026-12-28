import * as AppleAuthentication from 'expo-apple-authentication';

import {
  accedi,
  accediConAppleIos,
  completaRegistrazione,
  confermaEmail,
  eliminaAccount,
  verificaCodiceRecupero,
  registrati,
} from '@/lib/accesso/azioni';
import { testoApple } from '@/lib/accesso/revoca-apple';
import { consumaUscitaVoluta } from '@/lib/accesso/uscita';
import {
  chiudiAvvisoHome,
  leggiAvvisoHome,
  mostraAvvisoHome,
  testoAccountEliminato,
} from '@/lib/profilo/avviso-home';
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
          testo_consenso: 1,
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

describe('completaRegistrazione (T5-13)', () => {
  const scritto = {
    password: 'forbici2026',
    prova: 'prova-1',
    profilo: { nome: 'Anna', cognome: 'Rossi', dataNascita: null, consensoPromozioni: true },
  };
  function conEsiti(rimessa: unknown, password: unknown = null, profilo: unknown = null) {
    const eq = jest.fn(async () => ({ error: profilo }));
    const update = jest.fn(() => ({ eq }));
    const updateUser = jest.fn(async () => ({ error: password }));
    const consenso = jest.fn(async (): Promise<unknown> => ({
      data: { promozioni: true, promozioni_il: null, abitudini: false, abitudini_il: null },
      error: null,
    }));
    const rpc = jest.fn(async (nome: string, argomenti: unknown) =>
      nome === 'cambia_consenso' ? (consenso as jest.Mock)(argomenti) : rimessa,
    );
    const sb = {
      rpc,
      from: jest.fn(() => ({ update })),
      auth: {
        updateUser,
        getSession: jest.fn(async () => ({ data: { session: { user: { id: 'u1' } } } })),
      },
    } as unknown as ClientSupabase;
    return { sb, rpc, consenso, updateUser, update, eq };
  }

  it('con la prova giusta la password torna da sola: niente altro da salvare', async () => {
    const f = conEsiti({ data: true, error: null });
    expect(await completaRegistrazione(scritto, f.sb)).toEqual({ ok: true });
    expect(f.rpc).toHaveBeenCalledWith('conferma_registrazione', { prova: 'prova-1' });
    expect(f.updateUser).not.toHaveBeenCalled();
    expect(f.update).not.toHaveBeenCalled();
  });

  it('indirizzo registrato prima da un altro: salva password e dati appena scritti', async () => {
    const f = conEsiti({ data: false, error: null });
    expect(await completaRegistrazione(scritto, f.sb)).toEqual({ ok: true });
    expect(f.updateUser).toHaveBeenCalledWith({ password: 'forbici2026' });
    expect(f.update).toHaveBeenCalledWith({ nome: 'Anna', cognome: 'Rossi', data_nascita: null });
    expect(f.eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('se la password è già quella (risposta persa prima) va avanti', async () => {
    const f = conEsiti({ data: false, error: null }, { code: 'same_password' });
    expect(await completaRegistrazione(scritto, f.sb)).toEqual({ ok: true });
    expect(f.update).toHaveBeenCalledTimes(1);
  });

  it('se non passa il profilo la password non è ancora salvata: "Manca la password." è vero', async () => {
    const f = conEsiti({ data: false, error: null }, null, { message: 'Failed to fetch' });
    expect((await completaRegistrazione(scritto, f.sb)).ok).toBe(false);
    expect(f.updateUser).not.toHaveBeenCalled();
  });

  it('dopo un accesso con l’email da confermare salva solo la password', async () => {
    const f = conEsiti({ data: false, error: null });
    await completaRegistrazione({ password: 'forbici2026', prova: null, profilo: null }, f.sb);
    expect(f.rpc).toHaveBeenCalledWith('conferma_registrazione', {});
    expect(f.updateUser).toHaveBeenCalledTimes(1);
    expect(f.update).not.toHaveBeenCalled();
  });

  it('salva la spunta che la persona ha appena visto, non quella di chi c’era prima (T5-01)', async () => {
    const accesa = conEsiti({ data: true, error: null });
    await completaRegistrazione(scritto, accesa.sb);
    expect(accesa.consenso).toHaveBeenCalledWith({ quale: 'promozioni', valore: true, testo: 1 });

    const spenta = conEsiti({ data: false, error: null });
    const profilo = { ...scritto.profilo, consensoPromozioni: false };
    await completaRegistrazione({ ...scritto, profilo }, spenta.sb);
    expect(spenta.consenso).toHaveBeenCalledWith(expect.objectContaining({ valore: false }));

    // Rientrato da "Accedi": la casella non l'ha vista, quindi non ha scelto.
    const rientrato = conEsiti({ data: false, error: null });
    await completaRegistrazione({ ...scritto, prova: null, profilo: null }, rientrato.sb);
    expect(rientrato.consenso).toHaveBeenCalledWith({ quale: 'promozioni', valore: false });
  });

  it('se il consenso non si salva riprova una volta, poi si entra lo stesso', async () => {
    const f = conEsiti({ data: true, error: null });
    f.consenso.mockRejectedValue(new TypeError('Network request failed'));
    expect(await completaRegistrazione(scritto, f.sb)).toEqual({ ok: true });
    expect(f.consenso).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['la funzione', { data: null, error: { message: 'Network request failed' } }, null, null],
    ['la password', { data: false, error: null }, { name: 'AuthRetryableFetchError' }, null],
    ['il profilo', { data: false, error: null }, null, { message: 'TypeError: Failed to fetch' }],
  ])('se non passa %s lo dice, e non finge', async (_passo, rimessa, password, profilo) => {
    const f = conEsiti(rimessa, password, profilo);
    expect(await completaRegistrazione(scritto, f.sb)).toEqual({
      ok: false,
      rete: true,
      messaggio: expect.stringMatching(/Connessione assente/),
    });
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

  it('consegna il codice di Apple senza far aspettare l’accesso, e solo se si è entrati', async () => {
    const credenziale = {
      identityToken: 'token-apple',
      authorizationCode: 'c.123',
      fullName: null,
    };
    const { sb, auth, rpc } = clientFinto();
    rpc.mockReturnValueOnce(new Promise(() => {}) as never);
    jest.mocked(AppleAuthentication.signInAsync).mockResolvedValueOnce(credenziale as never);
    expect(await accediConAppleIos(sb)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('consegna_accesso_apple', {
      origine: 'iphone',
      valore: 'c.123',
    });

    rpc.mockClear();
    auth.signInWithIdToken.mockResolvedValueOnce({ data: {}, error: { code: 'x' } } as never);
    jest.mocked(AppleAuthentication.signInAsync).mockResolvedValueOnce(credenziale as never);
    expect((await accediConAppleIos(sb)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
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

  it('se manca la chiave per revocare Apple, la Home spiega come fare a mano', async () => {
    const { sb, rpc, auth } = clientFinto();
    rpc.mockResolvedValueOnce({ data: 'apple_a_mano', error: null } as never);
    mostraAvvisoHome(testoAccountEliminato);
    auth.signOut.mockImplementationOnce(async () => {
      // La guardia porta alla Home appena la sessione si chiude: la frase deve già esserci.
      expect(leggiAvvisoHome()).toBe(`${testoAccountEliminato}\n\n${testoApple}`);
      return { error: null };
    });

    expect(await eliminaAccount(sb)).toEqual({ ok: true });
    expect(auth.signOut).toHaveBeenCalled();

    mostraAvvisoHome(testoAccountEliminato);
    rpc.mockResolvedValueOnce({ data: 'eliminato', error: null } as never);
    await eliminaAccount(sb);
    expect(leggiAvvisoHome()).toBe(testoAccountEliminato);
    chiudiAvvisoHome();
    consumaUscitaVoluta();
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
      rete: true,
      messaggio: expect.stringMatching(/Connessione/),
    });
  });
});
