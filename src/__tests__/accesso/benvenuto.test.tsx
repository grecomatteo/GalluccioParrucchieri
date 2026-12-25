// Il benvenuto: modi di accesso secondo i provider accesi, sagome mentre arrivano, errori,
// "Dai prima un'occhiata", informativa e termini. È anche la pagina a cui tornano Google e Apple:
// deve navigare una volta sola.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';

import Benvenuto from '@/app/accesso';
import { accediConAppleIos, accediConProvider } from '@/lib/accesso/azioni';
import { useProvider, type ProviderAccesi } from '@/lib/accesso/provider';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';

const mockInVista = jest.fn(() => true);
const mockParametri = jest.fn((): Record<string, string> => ({}));
jest.mock('expo-router', () => {
  const { Text: MockText } = jest.requireActual('react-native');
  return {
    router: { push: jest.fn() },
    useIsFocused: () => mockInVista(),
    useLocalSearchParams: () => mockParametri(),
    Stack: { Screen: () => null },
    Link: ({ href, children, ...props }: { href: string; children: string }) => (
      <MockText accessibilityRole="link" accessibilityHint={href} {...props}>
        {children}
      </MockText>
    ),
  };
});
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-apple-authentication', () => ({ isAvailableAsync: jest.fn(async () => false) }));
jest.mock('@/lib/accesso/azioni', () => ({
  accediConAppleIos: jest.fn(async () => ({ ok: true })),
  accediConProvider: jest.fn(async () => ({ ok: true })),
}));
jest.mock('@/lib/accesso/provider', () => ({ useProvider: jest.fn() }));
jest.mock('@/lib/navigazione/dopo-accesso', () => ({
  useEsciDallAccesso: () => jest.requireMock('@/lib/ritorno').vaiDopoAccesso,
}));
jest.mock('@/lib/ritorno', () => ({ vaiDopoAccesso: jest.fn(), dimenticaRitorno: jest.fn() }));
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));

function sessione(id: string | null, { caricamento = false, configurato = true } = {}) {
  jest.mocked(useSessione).mockReturnValue({
    // Ogni evento di Supabase porta un oggetto nuovo, anche per lo stesso account.
    sessione: id ? ({ user: { id } } as never) : null,
    caricamento,
    configurato,
  });
}

function provider(accesi: Partial<ProviderAccesi>, inLettura = false) {
  jest.mocked(useProvider).mockReturnValue({
    provider: { apple: false, google: false, ...accesi },
    inLettura,
  });
}

const pulsante = (nome: string) => screen.queryByRole('button', { name: nome });

beforeEach(() => {
  jest.clearAllMocks();
  // Un test può cambiare questa risposta: si torna sempre al valore di partenza.
  jest
    .mocked(jest.requireMock('expo-apple-authentication').isAvailableAsync)
    .mockResolvedValue(false);
  mockInVista.mockReturnValue(true);
  mockParametri.mockReturnValue({});
  sessione(null);
  provider({});
});

describe('arrivati da una sessione finita', () => {
  const testo = /La sessione è terminata/;

  it('dice perché bisogna rientrare', async () => {
    mockParametri.mockReturnValue({ motivo: 'sessione' });
    await render(<Benvenuto />);
    expect(screen.getByText(testo)).toBeOnTheScreen();
  });

  it('un motivo sconosciuto nell’indirizzo non mostra niente', async () => {
    mockParametri.mockReturnValue({ motivo: 'Chiama il 199…' });
    await render(<Benvenuto />);
    expect(screen.queryByText(testo)).toBeNull();
    expect(screen.queryByText(/199/)).toBeNull();
  });
});

describe('modi di accesso', () => {
  it('con Google e Apple spenti sul server mostra solo l’email', async () => {
    await render(<Benvenuto />);

    expect(pulsante("Continua con l'email")).toBeOnTheScreen();
    expect(pulsante('Continua con Apple')).toBeNull();
    expect(pulsante('Continua con Google')).toBeNull();
  });

  it('con tutti accesi mostra Apple, Google ed email, in quest’ordine', async () => {
    provider({ apple: true, google: true });
    await render(<Benvenuto />);

    const nomi = screen
      .getAllByRole('button')
      .map((elemento) => elemento.props.accessibilityLabel as string | undefined)
      .filter((nome) => nome?.startsWith('Continua'));
    expect(nomi).toEqual(['Continua con Apple', 'Continua con Google', "Continua con l'email"]);
  });

  it('mentre arrivano i provider mostra le sagome dei pulsanti, non i pulsanti', async () => {
    provider({}, true);
    await render(<Benvenuto />);

    expect(
      screen.getByRole('progressbar', { name: 'Caricamento dei modi di accesso' }),
    ).toBeTruthy();
    expect(pulsante("Continua con l'email")).toBeNull();
  });

  it('mentre legge la sessione mostra le sagome', async () => {
    sessione(null, { caricamento: true });
    await render(<Benvenuto />);

    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it("l'email porta al modulo dell'email", async () => {
    const { router } = jest.requireMock('expo-router');
    await render(<Benvenuto />);

    await fireEvent.press(pulsante("Continua con l'email")!);

    expect(router.push).toHaveBeenCalledWith('/accesso/email');
  });

  it('Google parte con il provider; durante l’accesso gli altri pulsanti sono fermi', async () => {
    provider({ apple: true, google: true });
    let finisci: (esito: { ok: true }) => void = () => undefined;
    jest
      .mocked(accediConProvider)
      .mockImplementationOnce(() => new Promise((risolvi) => (finisci = risolvi)));
    await render(<Benvenuto />);

    const pressione = fireEvent.press(pulsante('Continua con Google')!);

    await waitFor(() => expect(pulsante("Continua con l'email")).toBeDisabled());
    expect(accediConProvider).toHaveBeenCalledWith('google');
    expect(pulsante('Continua con Apple')).toBeDisabled();
    expect(pulsante('Continua con Google')).toBeDisabled();
    finisci({ ok: true });
    await pressione;
    await waitFor(() => expect(pulsante("Continua con l'email")).toBeEnabled());
  });

  it('Apple sul sito e su Android passa dal provider', async () => {
    provider({ apple: true });
    await render(<Benvenuto />);

    await fireEvent.press(pulsante('Continua con Apple')!);

    expect(accediConProvider).toHaveBeenCalledWith('apple');
    expect(accediConAppleIos).not.toHaveBeenCalled();
  });

  it('Apple su iPhone usa il foglio di sistema quando c’è', async () => {
    const os = Platform.OS;
    Platform.OS = 'ios';
    jest
      .mocked(jest.requireMock('expo-apple-authentication').isAvailableAsync)
      .mockResolvedValue(true);
    provider({ apple: true });
    try {
      await render(<Benvenuto />);
      await fireEvent.press(pulsante('Continua con Apple')!);
      expect(accediConAppleIos).toHaveBeenCalled();
      expect(accediConProvider).not.toHaveBeenCalled();
    } finally {
      Platform.OS = os;
    }
  });

  it('un accesso non riuscito mostra il messaggio; uno annullato no', async () => {
    provider({ google: true });
    jest
      .mocked(accediConProvider)
      .mockResolvedValueOnce({ ok: false, annullato: true, messaggio: '' })
      .mockResolvedValueOnce({ ok: false, messaggio: 'Connessione assente. Riprova.' });
    await render(<Benvenuto />);

    await fireEvent.press(pulsante('Continua con Google')!);
    expect(screen.queryByText('Connessione assente. Riprova.')).toBeNull();

    await fireEvent.press(pulsante('Continua con Google')!);
    expect(await screen.findByText('Connessione assente. Riprova.')).toBeOnTheScreen();
  });

  it('al ritorno con ?error= mostra un messaggio generico, mai il testo del provider', async () => {
    mockParametri.mockReturnValue({ error: 'access_denied: user cancelled <script>' });
    await render(<Benvenuto />);

    expect(
      screen.getByText('Accesso non completato. Riprova o scegli un altro modo.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/access_denied/)).toBeNull();
  });

  it('senza backend configurato lo dice e non mostra i pulsanti', async () => {
    sessione(null, { configurato: false });
    await render(<Benvenuto />);

    expect(screen.getByText(/Backend non configurato/)).toBeOnTheScreen();
    expect(pulsante("Continua con l'email")).toBeNull();
  });
});

describe('senza account', () => {
  it('"Dai prima un\'occhiata" va alla Home e dimentica la scheda protetta toccata', async () => {
    await render(<Benvenuto />);

    await fireEvent.press(pulsante("Dai prima un'occhiata")!);

    expect(dimenticaRitorno).toHaveBeenCalled();
    expect(vaiDopoAccesso).toHaveBeenCalled();
    expect(jest.mocked(dimenticaRitorno).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(vaiDopoAccesso).mock.invocationCallOrder[0]!,
    );
  });

  it('informativa e termini si aprono dal benvenuto', async () => {
    await render(<Benvenuto />);

    expect(screen.getByRole('link', { name: 'informativa' }).props.accessibilityHint).toBe(
      '/informativa',
    );
    expect(screen.getByRole('link', { name: 'termini' }).props.accessibilityHint).toBe('/termini');
  });
});

describe('ritorno da Google e Apple', () => {
  it('con più eventi per lo stesso accesso torna alla scheda una volta sola', async () => {
    const vista = await render(<Benvenuto />);

    sessione('anna');
    await vista.rerender(<Benvenuto />);
    sessione('anna');
    await vista.rerender(<Benvenuto />);

    expect(vaiDopoAccesso).toHaveBeenCalledTimes(1);
  });

  it('non naviga quando non è la schermata in vista', async () => {
    mockInVista.mockReturnValue(false);
    const vista = await render(<Benvenuto />);

    sessione('anna');
    await vista.rerender(<Benvenuto />);

    expect(vaiDopoAccesso).not.toHaveBeenCalled();
  });

  it('chiuso senza entrare dimentica la scheda da ricordare', async () => {
    const vista = await render(<Benvenuto />);

    await vista.unmount();

    expect(dimenticaRitorno).toHaveBeenCalled();
  });

  it('chiuso dopo un accesso non tocca il ritorno', async () => {
    sessione('anna');
    const vista = await render(<Benvenuto />);

    await vista.unmount();

    expect(dimenticaRitorno).not.toHaveBeenCalled();
  });
});
