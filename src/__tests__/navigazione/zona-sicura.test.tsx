// Zone di sistema (DESIGN.md, "Zone di sistema"): la zona che scorre comincia sotto la barra di
// stato, e dietro il menu in basso c'è il velo. Il controllo visivo è in `npm run schermate`
// (grandezza "android"); qui le misure.
import { render, renderHook, screen } from '@testing-library/react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { HeaderShownContext } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { SchermataModulo } from '@/components/modulo';
import { sfumaturaVelo, useMargineInAlto } from '@/components/zona-sicura';
import { ColonnaCliente } from '@/lib/navigazione/colonna-cliente';
import { MenuCliente, useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { useSessione } from '@/lib/sessione';
import { tema, type Fascia } from '@/theme';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/sessione', () => ({ useSessione: jest.fn() }));
const mockFascia = jest.fn<Fascia, []>(() => 'compatta');
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia(),
}));

// Un Pixel 6: barra di stato 40, barra dei gesti 24.
const metriche = {
  frame: { x: 0, y: 0, width: 412, height: 915 },
  insets: { top: 40, left: 0, right: 0, bottom: 24 },
};
const conBarre = ({ children }: { children: ReactNode }) => (
  <SafeAreaProvider initialMetrics={metriche}>{children}</SafeAreaProvider>
);

/** Il primo contenitore sopra `el` che dichiara un margine interno in alto. */
function margineInAltoSopra(el: ReturnType<typeof screen.getByTestId> | null): unknown {
  for (let a = el?.parent; a; a = a.parent) {
    const stile = [a.props.style].flat(Infinity) as ({ paddingTop?: number } | null)[];
    const trovato = stile.find((s) => s && 'paddingTop' in s);
    if (trovato) return trovato.paddingTop;
  }
  return undefined;
}

function menu(attiva: 'index' | 'prenota') {
  const schede = ['index', 'prenota', 'carta', 'profilo'];
  const props = {
    state: {
      index: schede.indexOf(attiva),
      routes: schede.map((name) => ({ name, key: `${name}-chiave` })),
    },
    navigateToTab: jest.fn(),
    insets: metriche.insets,
  } as unknown as BottomTabBarProps;
  return render(<MenuCliente {...props} />, { wrapper: conBarre });
}

beforeEach(() => {
  mockFascia.mockReturnValue('compatta');
  jest
    .mocked(useSessione)
    .mockReturnValue({ sessione: null, caricamento: false, configurato: true });
});

describe('margine in alto', () => {
  it("è l'altezza della barra di stato", async () => {
    const { result } = await renderHook(() => useMargineInAlto(), { wrapper: conBarre });
    expect(result.current).toBe(40);
  });

  it("è zero sotto l'intestazione del navigatore, che copre già la barra di stato", async () => {
    const { result } = await renderHook(() => useMargineInAlto(), {
      wrapper: ({ children }) =>
        conBarre({
          children: <HeaderShownContext.Provider value>{children}</HeaderShownContext.Provider>,
        }),
    });
    expect(result.current).toBe(0);
  });
});

describe('ColonnaCliente', () => {
  it('sul telefono la zona che scorre comincia sotto la barra di stato', async () => {
    await render(
      <ColonnaCliente testID="colonna">
        <Text>Contenuto</Text>
      </ColonnaCliente>,
      { wrapper: conBarre },
    );
    const zona = screen.getByTestId('colonna');
    expect(margineInAltoSopra(zona)).toBe(40);
    expect(zona.props.contentContainerStyle).toMatchObject({ paddingTop: tema.spazio.m });
  });

  it('su schermo largo la barra in alto occupa già quella zona', async () => {
    mockFascia.mockReturnValue('larga');
    await render(
      <ColonnaCliente testID="colonna">
        <Text>Contenuto</Text>
      </ColonnaCliente>,
      { wrapper: conBarre },
    );
    expect(margineInAltoSopra(screen.getByTestId('colonna'))).toBe(0);
  });
});

describe('velo dietro il menu in basso', () => {
  const metaMenu = tema.misura.barraMenu / 2;

  it('fondo pieno dal bordo dello schermo a metà del menu, nascosto ai lettori di schermo', async () => {
    await menu('index');
    // Il menu sta a 24 dal bordo (la barra dei gesti): il pieno arriva a metà del menu.
    const pieno = screen.getByTestId('velo-in-fondo', { includeHiddenElements: true });
    expect(pieno).toHaveStyle({ height: 24 + metaMenu, backgroundColor: tema.colori.sfondo });
    expect(screen.queryByTestId('velo-in-fondo')).toBeNull();
  });

  it("l'ultima riga si ferma dove comincia la sfumatura del velo", async () => {
    const { result } = await renderHook(() => useSpazioSottoIlMenu(), { wrapper: conBarre });
    expect(result.current).toBe(24 + tema.misura.barraMenu + sfumaturaVelo);
  });

  it('senza menu in basso non c’è velo: passi della prenotazione e schermo largo', async () => {
    await menu('prenota');
    expect(screen.queryByTestId('velo-in-fondo', { includeHiddenElements: true })).toBeNull();
    mockFascia.mockReturnValue('larga');
    await menu('index');
    expect(screen.queryByTestId('velo-in-fondo', { includeHiddenElements: true })).toBeNull();
  });
});

describe('SchermataModulo', () => {
  it('i campi scorrono sotto il bordo della barra di stato', async () => {
    await render(
      <SchermataModulo>
        <Text>Campi</Text>
      </SchermataModulo>,
      { wrapper: conBarre },
    );
    // Il primo margine sopra i campi è quello del contenuto (24), poi quello della schermata.
    const margini: unknown[] = [];
    for (let a = screen.getByText('Campi').parent; a; a = a.parent) {
      for (const s of [a.props.style, a.props.contentContainerStyle].flat(Infinity)) {
        if (s && typeof s === 'object' && 'paddingTop' in s) margini.push(s.paddingTop);
      }
    }
    expect(margini).toContain(40);
  });
});

describe('Margini laterali (telefono girato)', () => {
  it("tiene tutta l'app fuori dalla tacca e dai tasti di sistema ai lati", async () => {
    const { MarginiLaterali } = jest.requireActual<typeof import('@/components/zona-sicura')>(
      '@/components/zona-sicura',
    );
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 844, height: 390 },
          insets: { top: 0, left: 47, right: 48, bottom: 21 },
        }}
      >
        <MarginiLaterali>
          <Text testID="dentro">App</Text>
          <MarginiDentro />
        </MarginiLaterali>
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId('dentro').parent).toHaveStyle({
      paddingLeft: 47,
      paddingRight: 48,
      backgroundColor: tema.colori.sfondo,
    });
    // Dentro i margini laterali risultano già presi: nessuno li aggiunge una seconda volta.
    expect(screen.getByTestId('margini-dentro').props.children).toBe('0,0,0,21');
  });
});

function MarginiDentro() {
  const { top, left, right, bottom } = useSafeAreaInsets();
  return <Text testID="margini-dentro">{[top, left, right, bottom].join(',')}</Text>;
}
