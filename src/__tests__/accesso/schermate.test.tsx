import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import Codice from '@/app/accesso/codice';
import AccessoEmail from '@/app/accesso/email';
import PasswordDimenticata from '@/app/accesso/password';
import Registrazione from '@/app/accesso/registrazione';
import {
  accedi,
  cambiaPassword,
  completaRegistrazione,
  confermaEmail,
  recuperaPassword,
  registrati,
  reinviaCodice,
  verificaCodiceRecupero,
} from '@/lib/accesso/azioni';
import { messaggioErrore } from '@/lib/accesso/errori';
import { superaCodice, telefoniDaChiedere } from '@/lib/accesso/secondo-fattore';
import { vaiDopoAccesso } from '@/lib/ritorno';
import {
  emailRicordata,
  registrazioneRicordata,
  ricordaEmail,
} from '@/lib/accesso/email-in-attesa';

jest.mock('@/lib/navigazione/dopo-accesso', () => ({
  useEsciDallAccesso: () => jest.requireMock('@/lib/ritorno').vaiDopoAccesso,
}));
jest.mock('@/lib/ritorno', () => ({
  ...jest.requireActual('@/lib/ritorno'),
  vaiDopoAccesso: jest.fn(),
}));
jest.mock('@/lib/accesso/azioni', () => ({
  accedi: jest.fn(async () => ({ ok: true })),
  registrati: jest.fn(async () => ({ ok: true })),
  recuperaPassword: jest.fn(async () => ({ ok: true })),
  verificaCodiceRecupero: jest.fn(async () => ({ ok: true })),
  cambiaPassword: jest.fn(async () => ({ ok: true })),
  confermaEmail: jest.fn(async () => ({ ok: true })),
  completaRegistrazione: jest.fn(async () => ({ ok: true })),
  nuovaProva: jest.fn(() => 'prova-1'),
  reinviaCodice: jest.fn(async () => ({ ok: true })),
}));
jest.mock('@/lib/accesso/secondo-fattore', () => ({
  telefoniDaChiedere: jest.fn(async () => []),
  superaCodice: jest.fn(async () => ({ ok: true })),
}));
let mockSessione: object | null = null;
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: mockSessione, caricamento: false, configurato: true }),
}));
const mockSbloccaUscita = jest.fn();
let mockUscita: { bloccata: boolean; tentata?: () => void } = { bloccata: false };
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
    canGoBack: () => true,
    back: jest.fn(),
  },
  Stack: { Screen: () => null },
  Link: ({ children }: { children: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityRole="link">{children}</MockText>;
  },
  Redirect: () => null,
  useIsFocused: () => true,
  usePreventRemove: (bloccata: boolean, tentata?: () => void) => {
    mockUscita = { bloccata, tentata };
    return mockSbloccaUscita;
  },
  useRouter: () => jest.requireMock('expo-router').router,
}));

const { router } = jest.requireMock('expo-router');

beforeEach(() => {
  jest.clearAllMocks();
  mockSessione = null;
});
afterEach(() => jest.useRealTimers());

async function compila(etichetta: string, testo: string) {
  await fireEvent.changeText(screen.getByLabelText(etichetta), testo);
}

describe('Accesso con email', () => {
  it('entra e torna alla scheda da cui si era partiti', async () => {
    await render(<AccessoEmail />);

    await compila('Email', 'anna@example.com');
    await compila('Password', 'forbici2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Accedi' }));

    await waitFor(() => expect(vaiDopoAccesso).toHaveBeenCalledTimes(1));
    expect(accedi).toHaveBeenCalledWith('anna@example.com', 'forbici2026');
  });

  it('con credenziali sbagliate mostra il messaggio e resta qui', async () => {
    jest
      .mocked(accedi)
      .mockResolvedValueOnce({ ok: false, messaggio: 'Email o password non corrette.' });
    await render(<AccessoEmail />);

    await fireEvent.press(screen.getByRole('button', { name: 'Accedi' }));

    expect(await screen.findByText('Email o password non corrette.')).toBeOnTheScreen();
    // Nel piede, sopra il pulsante: con la tastiera aperta resta in vista (prova 0.5.1, P7).
    const piede = within(screen.getByTestId('modulo-piede'));
    expect(piede.getByText('Email o password non corrette.')).toBeOnTheScreen();
    expect(vaiDopoAccesso).not.toHaveBeenCalled();
  });

  it('con l’email non confermata manda un codice nuovo e va a inserirlo', async () => {
    jest.mocked(accedi).mockResolvedValueOnce({
      ok: false,
      messaggio: messaggioErrore({ code: 'email_not_confirmed' }),
      codice: 'email_not_confirmed',
    });
    await render(<AccessoEmail />);

    await compila('Email', 'anna@example.com');
    await compila('Password', 'forbici2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Accedi' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/accesso/codice'));
    expect(reinviaCodice).toHaveBeenCalledWith('anna@example.com');
    expect(emailRicordata()).toBe('anna@example.com');
    // Dopo il codice si salva la password appena scritta (T5-13).
    expect(registrazioneRicordata()).toMatchObject({ password: 'forbici2026', prova: null });
  });

  it('se un codice è partito meno di un minuto fa va comunque a inserirlo', async () => {
    jest.mocked(accedi).mockResolvedValueOnce({
      ok: false,
      messaggio: messaggioErrore({ code: 'email_not_confirmed' }),
      codice: 'email_not_confirmed',
    });
    jest.mocked(reinviaCodice).mockResolvedValueOnce({
      ok: false,
      messaggio: messaggioErrore({ code: 'over_email_send_rate_limit' }),
      codice: 'over_email_send_rate_limit',
    });
    await render(<AccessoEmail />);

    await compila('Email', 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Accedi' }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/accesso/codice'));
    expect(screen.queryByText(/Aspetta qualche minuto/)).toBeNull();
  });

  it('se il nuovo codice non parte per un altro motivo resta qui e lo dice', async () => {
    jest.mocked(accedi).mockResolvedValueOnce({
      ok: false,
      messaggio: messaggioErrore({ code: 'email_not_confirmed' }),
      codice: 'email_not_confirmed',
    });
    jest.mocked(reinviaCodice).mockResolvedValueOnce({
      ok: false,
      messaggio: 'Connessione assente o lenta. Controlla la rete e riprova.',
    });
    await render(<AccessoEmail />);

    await compila('Email', 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Accedi' }));

    expect(await screen.findByText(/Connessione assente/)).toBeOnTheScreen();
    expect(router.push).not.toHaveBeenCalledWith('/accesso/codice');
  });

  it('porta alla registrazione e alla password dimenticata', async () => {
    await render(<AccessoEmail />);

    await fireEvent.press(screen.getByRole('button', { name: 'Crea un account' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Password dimenticata?' }));

    expect(router.push).toHaveBeenCalledWith('/accesso/registrazione');
    expect(router.push).toHaveBeenCalledWith('/accesso/password');
  });

  it('l’email già scritta passa a "Crea un account", una volta sola (prova 0.2.0, P14)', async () => {
    const accesso = await render(<AccessoEmail />);
    await compila('Email', ' mario@esempio.it ');
    await fireEvent.press(screen.getByRole('button', { name: 'Crea un account' }));
    await accesso.unmount();

    const prima = await render(<Registrazione />);
    expect(screen.getByLabelText('Email')).toHaveDisplayValue('mario@esempio.it');
    await prima.unmount();

    // Aperta di nuovo (per esempio dopo essere usciti), riparte vuota.
    await render(<Registrazione />);
    expect(screen.getByLabelText('Email')).toHaveDisplayValue('');
  });

  it('"Indietro" torna alla schermata di prima', async () => {
    await render(<AccessoEmail />);

    await fireEvent.press(screen.getByRole('button', { name: 'Indietro' }));

    expect(router.back).toHaveBeenCalled();
  });
});

describe('Registrazione', () => {
  it('mostra gli errori sotto i campi, non chiama il server e il pulsante resta attivo', async () => {
    await render(<Registrazione />);

    await fireEvent.press(screen.getByRole('button', { name: 'Crea account' }));

    expect(await screen.findByText('Scrivi il tuo nome.')).toBeOnTheScreen();
    expect(screen.getByText('Per registrarti accetta i termini.')).toBeOnTheScreen();
    // La data vuota non è un errore.
    expect(screen.queryByText(/GG\/MM\/AAAA, oppure/)).toBeNull();
    expect(registrati).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Crea account' })).toBeEnabled();
  });

  it('con meno di 14 anni non crea l’account e dice come prenotare', async () => {
    await render(<Registrazione />);

    await compila('Nome', 'Anna');
    await compila('Cognome', 'Rossi');
    await compila('Email', 'anna@example.com');
    await compila('Password', 'forbici2026');
    await compila('Data di nascita', `01/01/${new Date().getFullYear() - 10}`);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Accetto i termini.' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Crea account' }));

    expect(await screen.findByText(/almeno 14 anni. Puoi prenotare in salone/)).toBeOnTheScreen();
    expect(registrati).not.toHaveBeenCalled();
  });

  it('accetta solo i termini, e dice prima del sì che dalle offerte si esce', async () => {
    await render(<Registrazione />);

    expect(screen.getByRole('checkbox', { name: 'Accetto i termini.' })).toBeOnTheScreen();
    expect(screen.queryByText(/[Hh]o letto/)).toBeNull();
    expect(
      screen.getByText('Puoi smettere quando vuoi, dal profilo o da ogni email.'),
    ).toBeOnTheScreen();
  });

  it('l’errore di un campo sparisce appena lo si corregge', async () => {
    await render(<Registrazione />);

    await fireEvent.press(screen.getByRole('button', { name: 'Crea account' }));
    expect(await screen.findByText('Scrivi il tuo nome.')).toBeOnTheScreen();
    await compila('Nome', 'Anna');

    expect(screen.queryByText('Scrivi il tuo nome.')).toBeNull();
    expect(screen.getByText('Scrivi il tuo cognome.')).toBeOnTheScreen();
  });

  it('invia i dati puliti; la data di nascita si può lasciare vuota', async () => {
    await render(<Registrazione />);

    await compila('Nome', 'Anna');
    await compila('Cognome', 'Rossi');
    await compila('Email', 'Anna@Example.com');
    await compila('Password', 'forbici2026');
    await fireEvent.press(
      screen.getByRole('checkbox', {
        name: 'Accetto i termini.',
      }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Crea account' }));

    await waitFor(() =>
      expect(registrati).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'anna@example.com',
          dataNascita: null,
          consensoPromozioni: false,
        }),
      ),
    );
    // L'email passa alla schermata del codice in memoria, non nell'indirizzo.
    expect(emailRicordata()).toBe('anna@example.com');
    // Con la password e i dati, da salvare dopo il codice se l'indirizzo era già di un altro.
    expect(registrati).toHaveBeenCalledWith(expect.objectContaining({ prova: 'prova-1' }));
    expect(registrazioneRicordata()).toEqual({
      password: 'forbici2026',
      prova: 'prova-1',
      profilo: { nome: 'Anna', cognome: 'Rossi', dataNascita: null, consensoPromozioni: false },
    });
    expect(router.push).toHaveBeenCalledWith('/accesso/codice');
  });

  it('la data si scrive con le sole cifre, le barre le mette il campo', async () => {
    await render(<Registrazione />);

    await compila('Data di nascita', '12051990');

    expect(screen.getByLabelText('Data di nascita')).toHaveProp('value', '12/05/1990');
  });

  it('offerte e sorprese partono non spuntate e si possono scegliere', async () => {
    await render(<Registrazione />);
    const promozioni = screen.getByRole('checkbox', { name: /offerte e sorprese/ });

    expect(promozioni).not.toBeChecked();
    await fireEvent.press(promozioni);
    expect(promozioni).toBeChecked();
  });

  it('informativa e termini si aprono dalla registrazione', async () => {
    await render(<Registrazione />);

    expect(screen.getByRole('link', { name: 'informativa' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'termini' })).toBeOnTheScreen();
  });

  it('se il server rifiuta mostra il messaggio e non va al codice', async () => {
    jest.mocked(registrati).mockResolvedValueOnce({
      ok: false,
      messaggio: 'Questa email è già registrata: accedi o recupera la password.',
    });
    await render(<Registrazione />);

    await compila('Nome', 'Anna');
    await compila('Cognome', 'Rossi');
    await compila('Email', 'anna@example.com');
    await compila('Password', 'forbici2026');
    await fireEvent.press(screen.getByRole('checkbox', { name: /accetto i termini/i }));
    await fireEvent.press(screen.getByRole('button', { name: 'Crea account' }));

    expect(await screen.findByText(/già registrata/)).toBeOnTheScreen();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('Codice', () => {
  it("senza l'email in memoria chiede di ripartire dall'accesso", async () => {
    ricordaEmail('');
    await render(<Codice />);

    await fireEvent.press(screen.getByRole('button', { name: "Vai all'accesso" }));
    expect(router.replace).toHaveBeenCalledWith('/accesso/email');
  });

  it('a sei cifre conferma da solo e poi torna alla scheda', async () => {
    ricordaEmail('anna@example.com');
    await render(<Codice />);

    await fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), '123456');

    await waitFor(() => expect(vaiDopoAccesso).toHaveBeenCalledTimes(1));
    expect(confermaEmail).toHaveBeenCalledWith('anna@example.com', '123456');
  });

  describe('dopo il codice, la password (T5-13)', () => {
    const scritto = { password: 'forbici2026', prova: 'prova-1', profilo: null };
    async function confermaConReteCaduta() {
      ricordaEmail('anna@example.com', scritto);
      jest.mocked(completaRegistrazione).mockResolvedValueOnce({
        ok: false,
        messaggio: 'Connessione assente o lenta. Controlla la rete e riprova.',
      });
      await render(<Codice />);
      await fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), '123456');
      await screen.findByText('Manca la password.');
    }

    it('completa la registrazione prima di entrare, e dimentica la password', async () => {
      ricordaEmail('anna@example.com', scritto);
      await render(<Codice />);
      await fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), '123456');

      await waitFor(() => expect(vaiDopoAccesso).toHaveBeenCalledTimes(1));
      expect(completaRegistrazione).toHaveBeenCalledWith(scritto);
      expect(registrazioneRicordata()).toBeNull();
    });

    it('con il codice sbagliato non completa niente', async () => {
      ricordaEmail('anna@example.com', scritto);
      jest.mocked(confermaEmail).mockResolvedValueOnce({ ok: false, messaggio: 'Codice scaduto.' });
      await render(<Codice />);
      await fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), '000000');

      await screen.findByText('Codice scaduto.');
      expect(completaRegistrazione).not.toHaveBeenCalled();
    });

    it('se la rete cade in mezzo, "Riprova" ripete solo la password e non il codice', async () => {
      await confermaConReteCaduta();
      expect(vaiDopoAccesso).not.toHaveBeenCalled();
      expect(screen.getByText(/Connessione assente/)).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));

      await waitFor(() => expect(vaiDopoAccesso).toHaveBeenCalledTimes(1));
      expect(confermaEmail).toHaveBeenCalledTimes(1);
      expect(completaRegistrazione).toHaveBeenCalledTimes(2);
    });

    it('"Continua senza" entra lo stesso e dimentica la password', async () => {
      await confermaConReteCaduta();
      await fireEvent.press(screen.getByRole('button', { name: 'Continua senza' }));

      await waitFor(() => expect(vaiDopoAccesso).toHaveBeenCalledTimes(1));
      expect(completaRegistrazione).toHaveBeenCalledTimes(1);
      expect(registrazioneRicordata()).toBeNull();
    });

    it('il gesto indietro entra, non torna alla registrazione', async () => {
      await confermaConReteCaduta();
      expect(mockUscita.bloccata).toBe(true);
      await act(async () => mockUscita.tentata?.());

      expect(mockSbloccaUscita).toHaveBeenCalledTimes(1);
      expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
      expect(mockUscita.bloccata).toBe(false);
      expect(registrazioneRicordata()).toBeNull();
    });
  });

  it('pagina ricaricata quando si è già dentro: esce dall’accesso, niente "Ricominciamo"', async () => {
    ricordaEmail('');
    mockSessione = { user: { email: 'anna@example.com' } };
    await render(<Codice />);
    await waitFor(() => expect(vaiDopoAccesso).toHaveBeenCalledTimes(1));
  });

  describe('se si perde la risposta alla conferma (T5-13)', () => {
    const reteCaduta = {
      ok: false as const,
      rete: true as const,
      messaggio: 'Connessione assente.',
    };
    const usato = { ok: false as const, codice: 'otp_expired', messaggio: 'Codice scaduto.' };
    const scrivi = (codice: string) =>
      fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), codice);

    it('al codice già usato propone di scegliere la password, con l’email già scritta', async () => {
      ricordaEmail('anna@example.com', { password: 'forbici2026', prova: 'p', profilo: null });
      jest.mocked(confermaEmail).mockResolvedValueOnce(reteCaduta).mockResolvedValueOnce(usato);
      await render(<Codice />);
      await scrivi('123456');
      await screen.findByText('Connessione assente.');
      expect(screen.queryByRole('button', { name: 'Scegli la password' })).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));

      await fireEvent.press(await screen.findByRole('button', { name: 'Scegli la password' }));
      expect(router.replace).toHaveBeenCalledWith('/accesso/password');
      expect(registrazioneRicordata()).toBeNull();

      await render(<PasswordDimenticata />);
      expect(screen.getByDisplayValue('anna@example.com')).toBeOnTheScreen();
    });

    it('dopo "Invia di nuovo" non promette un codice che non parte', async () => {
      jest.useFakeTimers();
      ricordaEmail('anna@example.com');
      jest.mocked(confermaEmail).mockResolvedValueOnce(reteCaduta);
      await render(<Codice />);
      await scrivi('123456');
      await act(() => jest.advanceTimersByTime(60_000));
      await fireEvent.press(screen.getByRole('button', { name: 'Invia di nuovo il codice' }));

      expect(await screen.findByText(/Forse la tua email è già confermata/)).toBeOnTheScreen();
      expect(screen.queryByText(/Ti abbiamo mandato un codice nuovo/)).toBeNull();
    });
  });

  it('un codice sbagliato mostra il messaggio sotto le caselle', async () => {
    ricordaEmail('anna@example.com');
    jest.mocked(confermaEmail).mockResolvedValueOnce({
      ok: false,
      messaggio: 'Il codice è scaduto o non è corretto. Chiedine uno nuovo.',
    });
    await render(<Codice />);

    await fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), '000000');

    expect(await screen.findByText(/scaduto o non è corretto/)).toBeOnTheScreen();
    expect(vaiDopoAccesso).not.toHaveBeenCalled();
  });

  it('"Invia di nuovo" si accende dopo 60 secondi e poi riparte da capo', async () => {
    jest.useFakeTimers();
    ricordaEmail('anna@example.com');
    await render(<Codice />);

    expect(screen.getByText('Invia di nuovo tra 1:00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Invia di nuovo il codice' })).toBeNull();
    await act(() => jest.advanceTimersByTime(59_000));
    expect(screen.getByText('Invia di nuovo tra 0:01')).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTime(1_000));

    await fireEvent.press(screen.getByRole('button', { name: 'Invia di nuovo il codice' }));

    expect(reinviaCodice).toHaveBeenCalledWith('anna@example.com');
    expect(await screen.findByText(/codice nuovo/)).toBeOnTheScreen();
    expect(screen.getByText('Invia di nuovo tra 1:00')).toBeOnTheScreen();
  });

  it('se il nuovo invio non riesce, il conto non riparte', async () => {
    jest.useFakeTimers();
    ricordaEmail('anna@example.com');
    jest.mocked(reinviaCodice).mockResolvedValueOnce({
      ok: false,
      messaggio: 'Aspetta qualche minuto prima di chiedere un altro codice.',
    });
    await render(<Codice />);
    await act(() => jest.advanceTimersByTime(60_000));

    await fireEvent.press(screen.getByRole('button', { name: 'Invia di nuovo il codice' }));

    expect(await screen.findByText(/Aspetta qualche minuto/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Invia di nuovo il codice' })).toBeOnTheScreen();
  });
});

describe('Password dimenticata', () => {
  it("con un'email non valida non chiama il server", async () => {
    await render(<PasswordDimenticata />);

    await compila('Email', 'anna@');
    await fireEvent.press(screen.getByRole('button', { name: 'Mandami il codice' }));

    expect(await screen.findByText('Scrivi un indirizzo email valido.')).toBeOnTheScreen();
    expect(recuperaPassword).not.toHaveBeenCalled();
  });

  it("dopo l'invio chiede codice e nuova password; si può cambiare email", async () => {
    await render(<PasswordDimenticata />);

    await compila('Email', 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Mandami il codice' }));

    expect(await screen.findByLabelText('Codice di 6 cifre')).toBeOnTheScreen();
    expect(recuperaPassword).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Email')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: "Usa un'altra email" }));
    expect(screen.getByLabelText('Email')).toBeOnTheScreen();
  });

  it('senza codice o con una password debole non chiama il server', async () => {
    await render(<PasswordDimenticata />);
    await compila('Email', 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Mandami il codice' }));
    await screen.findByLabelText('Codice di 6 cifre');

    await compila('Nuova password', 'abc');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));

    expect(await screen.findByText(/codice di 6 cifre che ti abbiamo mandato/)).toBeOnTheScreen();
    expect(screen.getByText('La password deve avere almeno 8 caratteri.')).toBeOnTheScreen();
    expect(verificaCodiceRecupero).not.toHaveBeenCalled();
  });

  it('se il salvataggio fallisce, riprova senza riusare il codice', async () => {
    jest
      .mocked(cambiaPassword)
      .mockResolvedValueOnce({ ok: false, messaggio: 'Riprova tra poco.' });
    await render(<PasswordDimenticata />);

    await compila('Email', 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Mandami il codice' }));
    await fireEvent.changeText(await screen.findByLabelText('Codice di 6 cifre'), '123456');
    await compila('Nuova password', 'nuova2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));
    expect(await screen.findByText('Riprova tra poco.')).toBeOnTheScreen();
    // Il codice è già usato: sparisce, resta solo la password.
    expect(screen.queryByLabelText('Codice di 6 cifre')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));
    await waitFor(() => expect(cambiaPassword).toHaveBeenCalledTimes(2));
    expect(verificaCodiceRecupero).toHaveBeenCalledTimes(1);
    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });

  it('chi lavora in salone scrive anche il codice di accesso, poi la password si salva', async () => {
    jest
      .mocked(telefoniDaChiedere)
      .mockResolvedValueOnce([{ id: 'f1', nome: 'Telefono principale', dal: '2027-01-03' }]);
    await render(<PasswordDimenticata />);
    await compila('Email', 'dario@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Mandami il codice' }));
    await fireEvent.changeText(await screen.findByLabelText('Codice di 6 cifre'), '123456');
    await compila('Nuova password', 'nuova2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));

    // Auth rifiuterebbe la password: prima il codice dell'app.
    expect(await screen.findByText('Il tuo codice.')).toBeOnTheScreen();
    expect(cambiaPassword).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), '654321');
    await waitFor(() => expect(cambiaPassword).toHaveBeenCalledWith('nuova2026'));
    expect(superaCodice).toHaveBeenCalledWith('f1', '654321');
    await waitFor(() => expect(vaiDopoAccesso).toHaveBeenCalledTimes(1));
  });

  it('troppi codici sbagliati mentre si cambia la password: si torna all’accesso', async () => {
    jest
      .mocked(telefoniDaChiedere)
      .mockResolvedValueOnce([{ id: 'f1', nome: 'Telefono principale', dal: '2027-01-03' }]);
    jest.mocked(superaCodice).mockResolvedValueOnce({ ok: false, messaggio: 'x', uscito: true });
    await render(<PasswordDimenticata />);
    await compila('Email', 'dario@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Mandami il codice' }));
    await fireEvent.changeText(await screen.findByLabelText('Codice di 6 cifre'), '123456');
    await compila('Nuova password', 'nuova2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));
    await screen.findByText('Il tuo codice.');
    await fireEvent.changeText(screen.getByLabelText('Codice di 6 cifre'), '000000');
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/accesso',
        params: { motivo: 'sessione' },
      }),
    );
    expect(cambiaPassword).not.toHaveBeenCalled();
  });

  it('un codice sbagliato resta sotto le caselle e non salva la password', async () => {
    jest.mocked(verificaCodiceRecupero).mockResolvedValueOnce({
      ok: false,
      messaggio: 'Il codice è scaduto o non è corretto. Chiedine uno nuovo.',
    });
    await render(<PasswordDimenticata />);

    await compila('Email', 'anna@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Mandami il codice' }));
    await fireEvent.changeText(await screen.findByLabelText('Codice di 6 cifre'), '000000');
    await compila('Nuova password', 'nuova2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva la nuova password' }));

    expect(await screen.findByText(/scaduto o non è corretto/)).toBeOnTheScreen();
    expect(cambiaPassword).not.toHaveBeenCalled();
  });
});
