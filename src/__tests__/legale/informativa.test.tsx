import { render, screen } from '@testing-library/react-native';

import Informativa from '@/app/informativa';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useCanGoBack: () => true,
  useIsFocused: () => true,
  useRouter: () => jest.requireMock('expo-router').router,
  Stack: { Screen: () => null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

describe('informativa privacy', () => {
  it('dice per quanto tempo restano gli account inattivi (T2-13)', async () => {
    await render(<Informativa />);
    expect(
      screen.getByText(/Se per 24 mesi non usi l’app e non hai appuntamenti, l’account si elimina/),
    ).toBeTruthy();
    expect(screen.getByText(/se rientri entro quel giorno, l’account resta/)).toBeTruthy();
    expect(screen.getByText(/non è mai stato confermato o non esiste più/)).toBeTruthy();
  });

  it("tra i motivi c'è l'email di avviso prima dell'eliminazione", async () => {
    await render(<Informativa />);
    expect(screen.getByText(/l’email che ti avvisa prima di eliminare un account/)).toBeTruthy();
  });
});
