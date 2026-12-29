// 0.3.0-P26: dopo l'accesso lo staff va dritto all'agenda, con un solo cambio di schermata.
import { act, renderHook } from '@testing-library/react-native';

import { router } from 'expo-router';

import { clientDati } from '@/lib/dati/client';
import { secondiRuolo, useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';

const mockRpc = jest.fn();
const mockSessione = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: () => ({ rpc: mockRpc, auth: { getSession: mockSessione } }),
}));
jest.mock('@/lib/ritorno', () => ({ vaiDopoAccesso: jest.fn(), dimenticaRitorno: jest.fn() }));
const mockNavigazione = { isFocused: jest.fn(), setOptions: jest.fn() };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useNavigation: () => mockNavigazione,
  router: { canDismiss: jest.fn(() => true), dismissAll: jest.fn(), replace: jest.fn() },
}));

const ruolo = (proprietario: boolean, barbiere_id: string | null = null) => ({
  data: [{ proprietario, barbiere_id }],
  error: null,
});

beforeEach(() => {
  jest.clearAllMocks();
  clientDati.clear();
  mockNavigazione.isFocused.mockReturnValue(true);
  mockSessione.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
});

async function esci() {
  const { result } = await renderHook(() => useEsciDallAccesso());
  await act(() => result.current());
}

it.each([
  ['proprietario', ruolo(true)],
  ['barbiere', ruolo(false, 'b1')],
])('%s: all’agenda, togliendo prima l’animazione', async (_chi, risposta) => {
  mockRpc.mockResolvedValue(risposta);
  await esci();
  expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  expect(vaiDopoAccesso).toHaveBeenCalledWith('/agenda');
  expect(mockNavigazione.setOptions).toHaveBeenCalledWith({ animation: 'none' });
  expect(mockNavigazione.setOptions.mock.invocationCallOrder[0]).toBeLessThan(
    jest.mocked(vaiDopoAccesso).mock.invocationCallOrder[0]!,
  );
});

it.each([
  [
    'telefono collegato, senza chiedere al server',
    { data: null, error: new Error('rete') },
    [{ id: 'f1', status: 'verified', factor_type: 'totp', created_at: '2027-01-03' }],
  ],
  [
    'obbligatorio e nessun telefono',
    {
      data: [{ proprietario: false, barbiere_id: null, manca_secondo_fattore: true }],
      error: null,
    },
    undefined,
  ],
])('staff senza codice (%s): prima lo scrive', async (_nome, risposta, factors) => {
  mockRpc.mockResolvedValue(risposta);
  mockSessione.mockResolvedValue({
    data: { session: { access_token: 'x', user: { id: 'u1', factors } } },
  });
  await esci();
  expect(router.dismissAll).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith('/accesso/verifica');
  expect(vaiDopoAccesso).not.toHaveBeenCalled();
});

it('codice appena scritto: il ruolo letto un attimo prima, che lo chiedeva, si rilegge', async () => {
  const access_token = `t.${Buffer.from('{"aal":"aal2"}').toString('base64url')}.f`;
  mockSessione.mockResolvedValue({ data: { session: { access_token, user: { id: 'u1' } } } });
  clientDati.setQueryData(['ruolo', 'u1'], {
    proprietario: false,
    barbiereId: null,
    mancaCodice: true,
  });
  mockRpc.mockResolvedValue(ruolo(true));
  await esci();
  expect(vaiDopoAccesso).toHaveBeenCalledWith('/agenda');
  expect(router.replace).not.toHaveBeenCalled();
});

it('cliente: torna alla scheda di prima, con la sua animazione', async () => {
  mockRpc.mockResolvedValue(ruolo(false));
  await esci();
  expect(vaiDopoAccesso).toHaveBeenCalledWith();
  expect(mockNavigazione.setOptions).not.toHaveBeenCalled();
});

it('ruolo che non si legge, o nessuna sessione: avanti come un cliente', async () => {
  mockRpc.mockResolvedValue({ data: null, error: new Error('rete') });
  await esci();
  mockSessione.mockResolvedValue({ data: { session: null } });
  await esci();
  expect(jest.mocked(vaiDopoAccesso).mock.calls).toEqual([[], []]);
});

it('con la rete ferma non aspetta oltre il tempo massimo', async () => {
  jest.useFakeTimers();
  try {
    mockRpc.mockReturnValue(new Promise(() => {}));
    const { result } = await renderHook(() => useEsciDallAccesso());
    const uscita = result.current();
    await act(() => jest.advanceTimersByTimeAsync(secondiRuolo * 1000 - 100));
    expect(vaiDopoAccesso).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTimeAsync(200));
    await uscita;
    expect(vaiDopoAccesso).toHaveBeenCalledWith();
  } finally {
    jest.useRealTimers();
  }
});

it('tornato indietro nell’attesa: non lo si sposta', async () => {
  mockRpc.mockResolvedValue(ruolo(true));
  mockNavigazione.isFocused.mockReturnValue(false);
  await esci();
  expect(vaiDopoAccesso).not.toHaveBeenCalled();
  expect(dimenticaRitorno).toHaveBeenCalled();
});
