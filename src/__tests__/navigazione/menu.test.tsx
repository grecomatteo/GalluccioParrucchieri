import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { act, useSyncExternalStore } from 'react';

import Carta from '@/app/(cliente)/carta';
import Informativa from '@/app/informativa';
import Termini from '@/app/termini';
import { segnaUscitaVoluta } from '@/lib/accesso/uscita';
import { MenuCliente } from '@/lib/navigazione/menu-cliente';
import { consumaRitorno, dimenticaRitorno } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';
import type { Fascia } from '@/theme';
import { larghezzaColonna, spazioTraSezioni } from '@/lib/navigazione/colonna-cliente';

// Nell'app sessione e vista sono iscrizioni: quando cambiano, il componente che le legge si
// ridisegna da solo. I finti qui restituiscono solo un valore, e con il React Compiler un
// componente già disegnato non si ridisegna perché il genitore lo fa: ogni cambio passa quindi da
// questo piccolo negozio, che fa ridisegnare chi legge i finti come farebbe l'iscrizione vera.
const ascoltatori = new Set<() => void>();
let versione = 0;
function useVersioneFinta() {
  return useSyncExternalStore(
    (avvisa) => {
      ascoltatori.add(avvisa);
      return () => ascoltatori.delete(avvisa);
    },
    () => versione,
  );
}
function avvisaCambio() {
  versione += 1;
  if (ascoltatori.size > 0) void act(() => ascoltatori.forEach((avvisa) => avvisa()));
}
let inVista = true;
function useInVistaFinta() {
  useVersioneFinta();
  return inVista;
}
/** La schermata entra o esce di vista mentre è montata. */
function inVistaFinta(si: boolean) {
  inVista = si;
  avvisaCambio();
}

const mockInVista = jest.fn<boolean, []>(() => true);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useCanGoBack: () => true,
  useIsFocused: () => mockInVista(),
  useRouter: () => jest.requireMock('expo-router').router,
  Stack: { Screen: () => null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
// Qui si prova la guardia: la schermata della carta e i dati dei termini hanno i loro test.
jest.mock('@/components/carta/schermata', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    SchermataCarta: () => <Text>La tua carta</Text>,
    SchermataCartaSkeleton: () => <Text>Sagoma della carta</Text>,
  };
});
// La campanella legge gli avvisi: qui conta solo che ci sia per chi ha fatto l'accesso.
jest.mock('@/components/miei-avvisi/campanella', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { Campanella: () => <Text>Campanella</Text> };
});
jest.mock('@/lib/carta', () => ({ useRegoleCarta: () => ({ data: undefined }) }));
const mockFascia = jest.fn<Fascia, []>(() => 'compatta');
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia(),
}));

function collegato(si: boolean, caricamento = false) {
  const valore = {
    sessione: si ? ({ user: { id: 'anna', email: 'anna@example.com' } } as never) : null,
    caricamento,
    configurato: true,
  };
  jest.mocked(useSessione).mockImplementation(function useSessioneFinta() {
    useVersioneFinta();
    return valore;
  });
  avvisaCambio();
}

const schede = ['index', 'prenota', 'carta', 'profilo'] as const;

async function mostraMenu(attiva: (typeof schede)[number]) {
  const navigateToTab = jest.fn();
  const props = {
    state: {
      index: schede.indexOf(attiva),
      routes: schede.map((name) => ({ name, key: `${name}-chiave` })),
    },
    navigateToTab,
    insets: { top: 0, bottom: 0, left: 0, right: 0 },
  } as unknown as BottomTabBarProps;
  await render(<MenuCliente {...props} />);
  return navigateToTab;
}

beforeEach(() => {
  jest.clearAllMocks();
  inVista = true;
  mockInVista.mockImplementation(useInVistaFinta);
  mockFascia.mockReturnValue('compatta');
  dimenticaRitorno();
});

describe('menu del cliente', () => {
  it('ha le quattro voci con il nome e segna quella attiva', async () => {
    collegato(true);
    await mostraMenu('carta');

    for (const nome of ['Home', 'Prenota', 'Carta', 'Profilo']) {
      expect(screen.getByRole('tab', { name: nome })).toBeOnTheScreen();
    }
    expect(screen.getByRole('tab', { name: 'Carta' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Home' })).not.toBeSelected();
  });

  it('da collegati cambia scheda', async () => {
    collegato(true);
    const navigateToTab = await mostraMenu('index');

    await fireEvent.press(screen.getByRole('tab', { name: 'Profilo' }));

    expect(navigateToTab).toHaveBeenCalledWith('profilo-chiave');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('non fa nulla toccando la scheda già attiva', async () => {
    collegato(true);
    const navigateToTab = await mostraMenu('carta');

    await fireEvent.press(screen.getByRole('tab', { name: 'Carta' }));

    expect(navigateToTab).not.toHaveBeenCalled();
  });

  it('durante i passi della prenotazione il menu in basso non c’è', async () => {
    collegato(true);
    await mostraMenu('prenota');
    expect(screen.queryByTestId('barra-menu')).toBeNull();
  });

  it.each([
    ['Prenota', 'prenota'],
    ['Carta', 'carta'],
    ['Profilo', 'profilo'],
  ])('senza accesso, %s porta al benvenuto e ricorda la scheda', async (nome, chiave) => {
    collegato(false);
    const navigateToTab = await mostraMenu('index');

    await fireEvent.press(screen.getByRole('tab', { name: nome }));

    expect(router.push).toHaveBeenCalledWith('/accesso');
    expect(navigateToTab).not.toHaveBeenCalled();
    expect(consumaRitorno()).toBe(chiave);
  });

  it('mentre legge la sessione salvata cambia solo scheda', async () => {
    collegato(false, true);
    const navigateToTab = await mostraMenu('index');

    await fireEvent.press(screen.getByRole('tab', { name: 'Carta' }));

    expect(navigateToTab).toHaveBeenCalledWith('carta-chiave');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('senza accesso la Home resta aperta a tutti', async () => {
    collegato(false);
    const navigateToTab = await mostraMenu('carta');

    await fireEvent.press(screen.getByRole('tab', { name: 'Home' }));

    expect(navigateToTab).toHaveBeenCalledWith('index-chiave');
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('guardia delle schede', () => {
  it('mostra la scheda a chi è collegato', async () => {
    collegato(true);
    await render(<Carta />);

    expect(screen.getByText('La tua carta')).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('mentre legge la sessione mostra lo skeleton e non sposta nessuno', async () => {
    collegato(false, true);
    await render(<Carta />);

    expect(screen.getByText('Sagoma della carta')).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('chi arriva da un indirizzo senza accesso va al benvenuto, con il ritorno', async () => {
    collegato(false);
    await render(<Carta />);

    expect(router.replace).toHaveBeenCalledWith('/accesso');
    expect(consumaRitorno()).toBe('carta');
  });

  it('chi esce mentre è sulla scheda torna alla Home, senza ritorno', async () => {
    collegato(true);
    const vista = await render(<Carta />);

    segnaUscitaVoluta();
    collegato(false);
    await vista.rerender(<Carta />);

    expect(router.replace).toHaveBeenCalledWith('/');
    expect(router.replace).not.toHaveBeenCalledWith('/accesso');
    expect(consumaRitorno()).toBeNull();
  });
});

describe('guardia delle schede rimaste montate', () => {
  it('fuori vista non sposta nessuno quando l’account esce', async () => {
    collegato(true);
    inVistaFinta(false);
    const vista = await render(<Carta />);

    collegato(false);
    await vista.rerender(<Carta />);

    expect(router.replace).not.toHaveBeenCalled();
  });

  it('tornata in vista dopo un’uscita avvenuta altrove porta al benvenuto, non allo skeleton', async () => {
    collegato(true);
    inVistaFinta(false);
    const vista = await render(<Carta />);
    collegato(false);
    await vista.rerender(<Carta />);

    inVistaFinta(true);
    await vista.rerender(<Carta />);

    expect(router.replace).toHaveBeenCalledWith('/accesso');
    expect(consumaRitorno()).toBe('carta');
  });

  it('dopo un’uscita in vista, un nuovo arrivo senza accesso porta al benvenuto', async () => {
    collegato(true);
    const vista = await render(<Carta />);
    segnaUscitaVoluta();
    collegato(false);
    await vista.rerender(<Carta />);
    expect(router.replace).toHaveBeenLastCalledWith('/');

    inVistaFinta(false);
    await vista.rerender(<Carta />);
    inVistaFinta(true);
    await vista.rerender(<Carta />);

    expect(router.replace).toHaveBeenLastCalledWith('/accesso');
  });
});

describe('pagine legali', () => {
  it.each([
    ['informativa', Informativa, 'Informativa privacy'],
    ['termini', Termini, "Termini d'uso"],
  ])('%s si legge senza account e dice che il testo è provvisorio', async (_n, Pagina, titolo) => {
    collegato(false);
    await render(<Pagina />);

    expect(screen.getByRole('header', { name: `${titolo}.` })).toBeOnTheScreen();
    expect(screen.getByText(/Testo provvisorio/)).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('menu su schermo largo (SW-01)', () => {
  beforeEach(() => mockFascia.mockReturnValue('larga'));

  it('da 900 punti è la barra in alto, con le stesse voci', async () => {
    collegato(true);
    await mostraMenu('prenota');

    expect(screen.getByTestId('barra-alta')).toBeOnTheScreen();
    expect(screen.queryByTestId('barra-menu')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Prenota' })).toBeSelected();
  });

  it('senza accesso mostra "Accedi", che porta al benvenuto senza scheda da ricordare', async () => {
    collegato(false);
    await mostraMenu('index');

    await fireEvent.press(screen.getByRole('button', { name: 'Accedi' }));

    expect(router.push).toHaveBeenCalledWith('/accesso');
    expect(consumaRitorno()).toBeNull();
  });

  it('da collegati non mostra "Accedi"; il marchio porta alla Home', async () => {
    collegato(true);
    const navigateToTab = await mostraMenu('carta');

    expect(screen.queryByRole('button', { name: 'Accedi' })).toBeNull();
    expect(screen.getByText('Campanella')).toBeOnTheScreen();
    // Il logo è decorativo: il nome lo dice già il collegamento che lo contiene.
    expect(screen.queryByRole('image', { name: 'Galluccio Parrucchieri' })).toBeNull();
    await fireEvent.press(
      screen.getByRole('link', { name: 'Galluccio Parrucchieri, vai alla Home' }),
    );
    expect(navigateToTab).toHaveBeenCalledWith('index-chiave');
  });

  it('le voci protette chiedono l’accesso anche dalla barra in alto', async () => {
    collegato(false);
    await mostraMenu('index');

    await fireEvent.press(screen.getByRole('tab', { name: 'Carta' }));

    expect(router.push).toHaveBeenCalledWith('/accesso');
    expect(consumaRitorno()).toBe('carta');
  });

  it('nella fascia media il menu resta in basso', async () => {
    mockFascia.mockReturnValue('media');
    collegato(true);
    await mostraMenu('index');

    expect(screen.getByTestId('barra-menu')).toBeOnTheScreen();
    expect(screen.queryByTestId('barra-alta')).toBeNull();
  });
});

describe('larghezza della colonna', () => {
  it.each([
    ['compatta', 'contenuto', undefined],
    ['compatta', 'lettura', undefined],
    ['media', 'contenuto', 720],
    ['media', 'lettura', 640],
    ['larga', 'contenuto', 1200],
    ['larga', 'lettura', 640],
  ] as const)('%s, %s: %s', (fascia, tipo, attesa) => {
    expect(larghezzaColonna(fascia, tipo)).toBe(attesa);
  });
});

describe('spazio tra le sezioni', () => {
  it.each([
    [false, undefined, 24],
    [false, 'cliente', 24],
    [false, 'pubblica', 24],
    [true, undefined, 24],
    [true, 'cliente', 72],
    [true, 'pubblica', 96],
  ] as const)('larga %s, sezioni %s: %s', (larga, sezioni, attesa) => {
    expect(spazioTraSezioni(larga, sezioni)).toBe(attesa);
  });
});
