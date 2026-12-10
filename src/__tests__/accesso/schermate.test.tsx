import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Profilo from '@/app/profilo';
import Registrazione from '@/app/accesso/registrazione';
import { eliminaAccount, registrati } from '@/lib/accesso/azioni';

jest.mock('@/lib/accesso/azioni', () => ({
  registrati: jest.fn(async () => ({ ok: true })),
  eliminaAccount: jest.fn(async () => ({ ok: true })),
  esci: jest.fn(async () => ({ ok: true })),
}));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { email: 'anna@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  Redirect: () => null,
}));

describe('Registrazione (segnaposto)', () => {
  it('mostra gli errori dei campi e non chiama il server', async () => {
    await render(<Registrazione />);

    await fireEvent.press(screen.getByRole('button', { name: 'Registrati' }));

    expect(await screen.findByText('Scrivi il tuo nome.')).toBeOnTheScreen();
    expect(screen.getByText(/accettare l'informativa/)).toBeOnTheScreen();
    expect(registrati).not.toHaveBeenCalled();
  });

  it('invia i dati puliti quando il modulo è completo', async () => {
    await render(<Registrazione />);

    await fireEvent.changeText(screen.getByLabelText('Nome'), 'Anna');
    await fireEvent.changeText(screen.getByLabelText('Cognome'), 'Rossi');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'Anna@Example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'forbici2026');
    await fireEvent.changeText(screen.getByLabelText('Data di nascita (GG/MM/AAAA)'), '12/05/1990');
    await fireEvent(
      screen.getByLabelText("Ho letto e accetto l'informativa privacy e i termini"),
      'valueChange',
      true,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Registrati' }));

    await waitFor(() =>
      expect(registrati).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'anna@example.com',
          dataNascita: '1990-05-12',
          consensoPromozioni: false,
        }),
      ),
    );
  });
});

describe('Profilo (segnaposto)', () => {
  it("chiede una conferma prima di eliminare l'account", async () => {
    await render(<Profilo />);

    await fireEvent.press(screen.getByRole('button', { name: 'Elimina account' }));
    expect(eliminaAccount).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Sì, elimina il mio account' }));
    await waitFor(() => expect(eliminaAccount).toHaveBeenCalledTimes(1));
  });
});
