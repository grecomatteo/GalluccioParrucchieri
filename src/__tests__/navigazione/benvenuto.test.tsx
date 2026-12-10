// Il benvenuto è anche la pagina a cui tornano Google e Apple: deve navigare una volta sola.
import { render } from '@testing-library/react-native';

import Accesso from '@/app/accesso';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';

const mockInVista = jest.fn(() => true);
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useIsFocused: () => mockInVista(),
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => false }));
jest.mock('@/lib/accesso/azioni', () => ({}));
jest.mock('@/lib/ritorno', () => ({ vaiDopoAccesso: jest.fn(), dimenticaRitorno: jest.fn() }));
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));

function sessione(id: string | null) {
  jest.mocked(useSessione).mockReturnValue({
    // Ogni evento di Supabase porta un oggetto nuovo, anche per lo stesso account.
    sessione: id ? ({ user: { id } } as never) : null,
    caricamento: false,
    configurato: true,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockInVista.mockReturnValue(true);
});

it('con più eventi per lo stesso accesso torna alla scheda una volta sola', async () => {
  sessione(null);
  const vista = await render(<Accesso />);

  sessione('anna');
  await vista.rerender(<Accesso />);
  sessione('anna');
  await vista.rerender(<Accesso />);

  expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
});

it('non naviga quando non è la schermata in vista', async () => {
  mockInVista.mockReturnValue(false);
  sessione(null);
  const vista = await render(<Accesso />);

  sessione('anna');
  await vista.rerender(<Accesso />);

  expect(vaiDopoAccesso).not.toHaveBeenCalled();
});

it('chiuso senza entrare dimentica la scheda da ricordare', async () => {
  sessione(null);
  const vista = await render(<Accesso />);

  await vista.unmount();

  expect(dimenticaRitorno).toHaveBeenCalled();
});

it('chiuso dopo un accesso non tocca il ritorno', async () => {
  sessione('anna');
  const vista = await render(<Accesso />);

  await vista.unmount();

  expect(dimenticaRitorno).not.toHaveBeenCalled();
});
