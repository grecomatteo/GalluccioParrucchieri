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
    expect(
      screen.getByText(/non confermi l’indirizzo, togliamo tutto dopo 30 giorni/),
    ).toBeTruthy();
  });

  // Tappa 3: lo staff lavora sull'agenda e riceve gli avvisi delle prenotazioni (T3-05, T3-11).
  it('dice chi vede i dati nel salone e che il nome passa nelle notifiche ai barbieri', async () => {
    await render(<Informativa />);
    expect(screen.getByRole('header', { name: 'Chi li vede nel salone' })).toBeTruthy();
    expect(screen.getByText(/solo per gli appuntamenti futuri o dell’ultimo mese/)).toBeTruthy();
    expect(screen.getByText(/contiene anche il tuo nome con l’iniziale del cognome/)).toBeTruthy();
  });

  it('dice cosa si tiene di chi non ha l’app e degli appuntamenti fissi (T3-06, T3-07)', async () => {
    await render(<Informativa />);
    expect(screen.getByText(/Se prenoti in salone o al telefono senza avere l’app/)).toBeTruthy();
    expect(
      screen.getByText(
        /fino a 24 mesi dopo l’ultimo appuntamento o l’ultima volta che hai usato la carta fedeltà, l’hai rifiutata o l’hai ripresa/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Se hai un appuntamento fisso/)).toBeTruthy();
  });

  it('dice che si tiene la storia delle scelte sulle offerte, e per quanto (T5-02)', async () => {
    await render(<Informativa />);
    expect(screen.getByText(/se le hai scelte o no, quando l’hai deciso e da dove/)).toBeTruthy();
    expect(screen.getByText(/La storia delle tue scelte .* quanto il tuo account/)).toBeTruthy();
  });

  it('spiega il secondo consenso, l’onomastico e come si smette (T5-01, T5-05)', async () => {
    await render(<Informativa />);
    expect(screen.getByText(/seconda spunta nel profilo, separata dalla prima/)).toBeTruthy();
    expect(screen.getByText(/negli ultimi 12 mesi/)).toBeTruthy();
    expect(
      screen.getByText(/solo per chi ha almeno 18 anni: lo dichiari quando li accendi/),
    ).toBeTruthy();
    expect(screen.getByText(/onomastico, che ricaviamo dal nome/)).toBeTruthy();
    expect(screen.getByText(/collegamento in fondo a ogni email di offerte/)).toBeTruthy();
  });

  it("tra i motivi c'è l'email di avviso prima dell'eliminazione", async () => {
    await render(<Informativa />);
    expect(screen.getByText(/l’email che ti avvisa prima di eliminare un account/)).toBeTruthy();
  });
});
