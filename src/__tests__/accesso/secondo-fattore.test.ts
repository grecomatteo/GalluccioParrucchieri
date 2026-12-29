import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import {
  leggiTelefoni,
  preparaTelefono,
  rinnovaSessione,
  serveCodice,
  superaCodice,
  telefoniDaChiedere,
  telefoniDi,
  togliTelefono,
} from '@/lib/accesso/secondo-fattore';
import { accessoDopoLaFine } from '@/lib/accesso/uscita';
import { registraTelefono } from '@/lib/notifiche/telefono';

jest.mock('@/lib/notifiche/telefono', () => ({
  registraTelefono: jest.fn(async () => 'registrato'),
}));

const gettone = (aal: unknown) =>
  `testa.${Buffer.from(JSON.stringify({ aal, nome: 'Niccolò' })).toString('base64url')}.firma`;
const fattore = (id: string, nome: string, status = 'verified', created_at = '2027-01-03') => ({
  id,
  friendly_name: nome,
  factor_type: 'totp',
  status,
  created_at,
  updated_at: created_at,
});
const sessione = (aal: unknown, factors?: unknown[]) =>
  ({ access_token: gettone(aal), user: { id: 'u1', factors } }) as never;
const uno = fattore('f1', 'Telefono principale');

/** Auth finto: ogni azione risponde con l'esito scelto dal test. */
function finto(risposte: Record<string, unknown> = {}) {
  const ok = { data: {}, error: null };
  const mfa = {
    listFactors: jest.fn(async () => risposte.elenco ?? { data: { all: [] }, error: null }),
    enroll: jest.fn(
      async () =>
        risposte.nuovo ?? {
          data: { id: 'f9', totp: { secret: 'SEGRETO', uri: 'otpauth://totp/x' } },
          error: null,
        },
    ),
    unenroll: jest.fn(async () => risposte.togli ?? ok),
    challengeAndVerify: jest.fn(
      async () => risposte.verifica ?? { data: { access_token: 'nuovo' }, error: null },
    ),
  };
  const auth = {
    mfa,
    signOut: jest.fn(async () => ({ error: null })),
    refreshSession: jest.fn(async () => ok),
  };
  const realtime = { setAuth: jest.fn(async () => undefined) };
  return { sb: { auth, realtime } as never, auth, mfa, realtime };
}
const errore = (code: string | undefined, name = 'AuthApiError') => ({
  data: null,
  error: { code, name, message: 'x' },
});

describe('quando serve il codice', () => {
  it.each([
    ['cliente, nessun telefono', sessione('aal1'), false],
    ['telefono collegato, solo password', sessione('aal1', [uno]), true],
    ['telefono collegato, codice già scritto', sessione('aal2', [uno]), false],
    [
      'collegamento lasciato a metà',
      sessione('aal1', [fattore('f1', 'Telefono principale', 'unverified')]),
      false,
    ],
    ['gettone che non si legge', { access_token: '??', user: { factors: [uno] } } as never, true],
    ['nessuna sessione', null, false],
  ])('%s', (_nome, s, atteso) => expect(serveCodice(s)).toBe(atteso));

  it('il gettone si legge anche con un decodificatore che vuole gli "=" finali', () => {
    const vero = globalThis.atob;
    const severo = jest.spyOn(globalThis, 'atob').mockImplementation((testo) => {
      if (testo.length % 4 !== 0) throw new Error('lunghezza');
      return vero(testo);
    });
    for (const nome of ['', 'a', 'ab', 'abc']) {
      const testo = Buffer.from(JSON.stringify({ aal: 'aal2', nome })).toString('base64url');
      const entrato = { access_token: `t.${testo}.f`, user: { id: 'u1', factors: [uno] } };
      expect(serveCodice(entrato as never)).toBe(false);
    }
    severo.mockRestore();
  });

  it('i telefoni sono solo quelli confermati, dal più vecchio', () => {
    const due = fattore('f2', 'Secondo telefono', 'verified', '2027-02-01');
    const meta = fattore('f3', 'Terzo telefono', 'unverified');
    expect(telefoniDi(sessione('aal2', [due, meta, uno]))).toEqual([
      { id: 'f1', nome: 'Telefono principale', dal: '2027-01-03' },
      { id: 'f2', nome: 'Secondo telefono', dal: '2027-02-01' },
    ]);
  });
});

it('prima di cambiare la password: i telefoni a cui chiedere, o nessuno se la sessione non si legge', async () => {
  const con = (getSession: () => Promise<unknown>) => ({ auth: { getSession } }) as never;
  const legge = (s: unknown) => con(async () => ({ data: { session: s } }));
  await expect(telefoniDaChiedere(legge(sessione('aal1', [uno])))).resolves.toHaveLength(1);
  await expect(telefoniDaChiedere(legge(sessione('aal2', [uno])))).resolves.toEqual([]);
  await expect(telefoniDaChiedere(legge(null))).resolves.toEqual([]);
  const ferma = con(() => Promise.reject(new Error('rete')));
  await expect(telefoniDaChiedere(ferma)).resolves.toEqual([]);
});

describe('superare il codice', () => {
  it('giusto: il tempo reale passa subito al gettone nuovo', async () => {
    const { sb, mfa, realtime } = finto();
    await expect(superaCodice('f1', '123456', sb)).resolves.toEqual({ ok: true });
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
    // Senza, l'agenda in tempo reale resta con il gettone di prima e il database la rifiuta.
    expect(realtime.setAuth).toHaveBeenCalledWith('nuovo');
    // Al primo telefono collegato il database ha tolto le notifiche: questo dispositivo si rimette.
    expect(registraTelefono).toHaveBeenCalledWith(sb);
  });

  it('sbagliato: si resta qui e si riprova', async () => {
    jest.mocked(registraTelefono).mockClear();
    const { sb, auth } = finto({ verifica: errore('mfa_verification_failed') });
    const esito = await superaCodice('f1', '000000', sb);
    expect(esito).toMatchObject({ ok: false, codice: 'mfa_verification_failed' });
    expect(esito).not.toHaveProperty('uscito');
    expect(registraTelefono).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('troppi sbagliati: Auth ha chiuso tutto, si esce e l’accesso dice perché', async () => {
    const { sb, auth } = finto({ verifica: errore('mfa_verification_rejected') });
    await expect(superaCodice('f1', '000000', sb)).resolves.toMatchObject({ uscito: true });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(accessoDopoLaFine()).toMatchObject({ params: { motivo: 'codici' } });
    expect(accessoDopoLaFine()).toMatchObject({ params: { motivo: 'sessione' } });
  });

  it.each([
    ['chiusa altrove', errore(undefined, 'AuthSessionMissingError')],
    ['non trovata', errore('session_not_found')],
  ])('sessione %s: si esce', async (_nome, verifica) => {
    const { sb, auth } = finto({ verifica });
    await expect(superaCodice('f1', '123456', sb)).resolves.toMatchObject({ uscito: true });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(accessoDopoLaFine()).toMatchObject({ params: { motivo: 'sessione' } });
  });

  it('telefono tolto da un altro dispositivo: rinnova la sessione, senza uscire', async () => {
    const { sb, auth } = finto({ verifica: errore('mfa_factor_not_found') });
    await expect(superaCodice('f1', '123456', sb)).resolves.not.toHaveProperty('uscito');
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('senza rete lo dice e non esce', async () => {
    const { sb, auth } = finto({ verifica: errore(undefined, 'AuthRetryableFetchError') });
    await expect(superaCodice('f1', '123456', sb)).resolves.toMatchObject({
      ok: false,
      rete: true,
    });
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});

describe('rinnovare la sessione', () => {
  it.each([
    ['rifiutata dal server', new AuthApiError('x', 400, 'refresh_token_not_found'), 1],
    ['troppe richieste', new AuthApiError('x', 429, 'over_request_rate_limit'), 0],
    ['senza rete', new AuthRetryableFetchError('x', 0), 0],
    ['riuscita', null, 0],
  ])('%s', async (_nome, error, uscite) => {
    const { sb, auth } = finto();
    auth.refreshSession.mockResolvedValue({ data: {}, error } as never);
    await rinnovaSessione(sb);
    expect(auth.signOut).toHaveBeenCalledTimes(uscite);
  });

  it('se si interrompe non rilancia', async () => {
    const { sb, auth } = finto();
    auth.refreshSession.mockRejectedValue(new Error('x'));
    await expect(rinnovaSessione(sb)).resolves.toBeUndefined();
  });
});

describe('collegare un telefono', () => {
  it('toglie quelli lasciati a metà e prende il primo nome libero', async () => {
    const { sb, mfa } = finto({
      elenco: {
        data: { all: [uno, fattore('f2', 'Secondo telefono', 'unverified')] },
        error: null,
      },
    });
    await expect(preparaTelefono(sb)).resolves.toEqual({
      ok: true,
      id: 'f9',
      segreto: 'SEGRETO',
      indirizzo: 'otpauth://totp/x',
    });
    expect(mfa.unenroll.mock.calls).toEqual([[{ factorId: 'f2' }]]);
    expect(mfa.enroll).toHaveBeenCalledWith({
      factorType: 'totp',
      // Senza, Auth risponde 500.
      issuer: 'Galluccio Parrucchieri',
      friendlyName: 'Secondo telefono',
    });
  });

  it('collegato intanto da un altro dispositivo: rinnova la sessione, che chiederà il codice', async () => {
    const { sb, auth } = finto({ nuovo: errore('insufficient_aal') });
    await expect(preparaTelefono(sb)).resolves.toMatchObject({ ok: false });
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('un errore nella lettura si dice, senza creare niente', async () => {
    const { sb, mfa } = finto({ elenco: errore(undefined, 'AuthRetryableFetchError') });
    await expect(preparaTelefono(sb)).resolves.toMatchObject({ ok: false, rete: true });
    expect(mfa.enroll).not.toHaveBeenCalled();
  });
});

it('togliere un telefono rinnova la sessione: se era quello usato per entrare serve l’altro', async () => {
  const { sb, auth, mfa } = finto();
  await expect(togliTelefono('f1', sb)).resolves.toEqual({ ok: true });
  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'f1' });
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);
});

it('l’elenco si legge dal server; un errore si rilancia', async () => {
  const { sb } = finto({ elenco: { data: { all: [uno] }, error: null } });
  await expect(leggiTelefoni(sb)).resolves.toHaveLength(1);
  const rotto = finto({ elenco: errore('x') });
  await expect(leggiTelefoni(rotto.sb)).rejects.toMatchObject({ code: 'x' });
});
