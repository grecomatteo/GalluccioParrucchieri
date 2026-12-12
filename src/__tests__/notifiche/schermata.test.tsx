import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import Notifiche from '@/app/notifiche';
import { chiediPermesso, registraTelefono, statoPermesso } from '@/lib/notifiche/telefono';
import { vaiDopoAccesso } from '@/lib/ritorno';

jest.mock('@/lib/notifiche/telefono', () => ({
  statoPermesso: jest.fn(),
  chiediPermesso: jest.fn(),
  registraTelefono: jest.fn(() => Promise.resolve('registrato')),
}));
const vista = { valore: false };
jest.mock('@/lib/notifiche/memoria', () => ({
  memoriaNotifiche: {
    ricordaSpiegazioneVista: () => {
      vista.valore = true;
    },
  },
}));
jest.mock('@/lib/ritorno', () => ({ vaiDopoAccesso: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn(() => ({})) }));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

beforeEach(() => {
  jest.clearAllMocks();
  vista.valore = false;
  jest.mocked(statoPermesso).mockResolvedValue('da_chiedere');
});

async function apri() {
  await render(<Notifiche />);
  return screen.findByRole('button', { name: 'Attiva le notifiche' });
}

describe('Ti avvisiamo noi', () => {
  it('spiega cosa arriva e chiede il permesso solo con "Attiva le notifiche"', async () => {
    jest.mocked(chiediPermesso).mockResolvedValue('concesso');
    const attiva = await apri();
    expect(screen.getByText('Promemoria')).toBeTruthy();
    expect(screen.getByText('Conferme e cambi')).toBeTruthy();
    expect(chiediPermesso).not.toHaveBeenCalled();

    await fireEvent.press(attiva);
    expect(chiediPermesso).toHaveBeenCalledTimes(1);
    expect(registraTelefono).toHaveBeenCalledTimes(1);
    expect(vista.valore).toBe(true);
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });

  it('permesso negato dal sistema: si va avanti senza registrare', async () => {
    jest.mocked(chiediPermesso).mockResolvedValue('negato');
    await fireEvent.press(await apri());
    expect(registraTelefono).not.toHaveBeenCalled();
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });

  it('"Non ora" va avanti senza chiedere nulla, una volta sola', async () => {
    await apri();
    const nonOra = screen.getByRole('button', { name: 'Non ora' });
    await fireEvent.press(nonOra);
    await fireEvent.press(nonOra);
    expect(chiediPermesso).not.toHaveBeenCalled();
    expect(vista.valore).toBe(true);
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });

  it('doppio tocco su "Attiva": una sola richiesta', async () => {
    let concedi: (s: 'concesso') => void = () => undefined;
    jest.mocked(chiediPermesso).mockReturnValue(
      new Promise((r) => {
        concedi = r;
      }),
    );
    const attiva = await apri();
    await fireEvent.press(attiva);
    await fireEvent.press(attiva);
    await act(async () => concedi('concesso'));
    expect(chiediPermesso).toHaveBeenCalledTimes(1);
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });

  it('il tasto indietro di Android vale "Non ora"', async () => {
    const aggiungi = jest.spyOn(BackHandler, 'addEventListener');
    await apri();
    const gestore = aggiungi.mock.calls.at(-1)?.[1] as () => boolean;
    let fermato = false;
    await act(async () => {
      fermato = gestore();
    });
    expect(fermato).toBe(true);
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });

  it('se il sistema ha già deciso non mostra nulla e va avanti (registra se concesso)', async () => {
    jest.mocked(statoPermesso).mockResolvedValue('concesso');
    await render(<Notifiche />);
    await act(async () => undefined);
    expect(screen.queryByRole('button', { name: 'Attiva le notifiche' })).toBeNull();
    expect(registraTelefono).toHaveBeenCalledTimes(1);
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    jest.mocked(statoPermesso).mockResolvedValue('negato');
    await render(<Notifiche />);
    await act(async () => undefined);
    expect(registraTelefono).not.toHaveBeenCalled();
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });
});
