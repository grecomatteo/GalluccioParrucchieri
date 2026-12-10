import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Codice from '@/app/accesso/codice';
import PasswordDimenticata from '@/app/accesso/password';
import Registrazione from '@/app/accesso/registrazione';
import Profilo from '@/app/(cliente)/profilo';
import {
  cambiaPassword,
  eliminaAccount,
  esci,
  recuperaPassword,
  registrati,
  verificaCodiceRecupero,
} from '@/lib/accesso/azioni';
import { emailRicordata, ricordaEmail } from '@/lib/accesso/email-in-attesa';

jest.mock('@/lib/accesso/azioni', () => ({
  registrati: jest.fn(async () => ({ ok: true })),
  eliminaAccount: jest.fn(async () => ({ ok: true })),
  esci: jest.fn(async () => ({ ok: true })),
  recuperaPassword: jest.fn(async () => ({ ok: true })),
  verificaCodiceRecupero: jest.fn(async () => ({ ok: true })),
  cambiaPassword: jest.fn(async () => ({ ok: true })),
  confermaEmail: jest.fn(async () => ({ ok: true })),
  reinviaCodice: jest.fn(async () => ({ ok: true })),
}));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { email: 'anna@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    dismissAll: jest.fn(),
    canDismiss: () => true,
  },
  Redirect: () => null,
  useIsFocused: () => true,
  useRouter: () => jest.requireMock('expo-router').router,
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
    await fireEvent.press(
      screen.getByRole('switch', { name: "Ho letto e accetto l'informativa privacy e i termini" }),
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
    // L'email passa alla schermata del codice in memoria, non nell'indirizzo.
    expect(emailRicordata()).toBe('anna@example.com');
  });
});

describe('Codice (segnaposto)', () => {
  it("senza l'email in memoria chiede di ripartire dall'accesso", async () => {
    ricordaEmail('');
    await render(<Codice />);

    expect(screen.getByRole('button', { name: "Vai all'accesso" })).toBeOnTheScreen();
  });
});

describe('Password dimenticata (segnaposto)', () => {
  beforeEach(() => jest.clearAllMocks());

  it("blocca l'email dopo l'invio del codice", async () => {
    await render(<PasswordDimenticata />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Inviami il codice' }));

    expect(await screen.findByLabelText('Codice ricevuto per email')).toBeOnTheScreen();
    expect(recuperaPassword).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Email')).toHaveProp('editable', false);
  });

  it('se il salvataggio fallisce, riprova senza riusare il codice', async () => {
    jest
      .mocked(cambiaPassword)
      .mockResolvedValueOnce({ ok: false, messaggio: 'Riprova tra poco.' });
    await render(<PasswordDimenticata />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Inviami il codice' }));
    await fireEvent.changeText(await screen.findByLabelText('Codice ricevuto per email'), '123456');
    await fireEvent.changeText(screen.getByLabelText('Nuova password'), 'nuova2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));
    expect(await screen.findByText('Riprova tra poco.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));
    await waitFor(() => expect(cambiaPassword).toHaveBeenCalledTimes(2));
    expect(verificaCodiceRecupero).toHaveBeenCalledTimes(1);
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

  it("dice al cliente se l'uscita non riesce", async () => {
    jest
      .mocked(esci)
      .mockResolvedValueOnce({ ok: false, messaggio: 'Controlla la connessione e riprova.' });
    await render(<Profilo />);

    await fireEvent.press(screen.getByRole('button', { name: 'Esci' }));

    expect(await screen.findByText('Controlla la connessione e riprova.')).toBeOnTheScreen();
  });
});
