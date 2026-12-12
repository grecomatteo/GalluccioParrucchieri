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
      screen.getByText(
        /Se non usi l’app e non hai appuntamenti per 24 mesi, ti scriviamo un’email/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/almeno 30 giorni dopo/)).toBeTruthy();
  });
});
