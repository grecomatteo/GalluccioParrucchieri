// Deviazioni per ruolo con il router vero e i layout veri dei gruppi: il cliente non apre il
// gestionale nemmeno scrivendo l'indirizzo, lo staff non vede le schermate del cliente, il barbiere
// non ha Avvisi, il ruolo tolto mentre l'app è aperta riporta alla Home.
import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { segnaUscitaVoluta } from '@/lib/accesso/uscita';
import * as LayoutCliente from '@/app/(cliente)/_layout';
import * as LayoutGestionale from '@/app/(gestionale)/_layout';
import * as LayoutAgenda from '@/app/(gestionale)/agenda/_layout';
import * as LayoutAvvisi from '@/app/(gestionale)/avvisi/_layout';
import * as LayoutSalone from '@/app/(gestionale)/salone/_layout';
import * as Salone from '@/app/(gestionale)/salone/index';
import * as LayoutAppuntamenti from '@/app/appuntamenti/_layout';
import type { StatoRuolo } from '@/lib/ruolo';
import type { Fascia } from '@/theme';

// Il ruolo come lo darebbe il database, cambiabile durante il test (ruolo tolto con l'app aperta).
let mockStato: StatoRuolo = { stato: 'attesa' };
const mockAscoltatori = new Set<() => void>();
// Il canale del tempo reale sta nel layout dell'agenda: qui non serve (ha i suoi test).
jest.mock('@/lib/gestionale/tempo-reale', () => ({
  ...jest.requireActual('@/lib/gestionale/tempo-reale'),
  useAgendaInTempoReale: () => undefined,
}));
jest.mock('@/lib/ruolo', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  return {
    ...jest.requireActual('@/lib/ruolo'),
    useRuolo: () =>
      useSyncExternalStore(
        (ascolta: () => void) => {
          mockAscoltatori.add(ascolta);
          return () => mockAscoltatori.delete(ascolta);
        },
        () => mockStato,
      ),
  };
});
// La card "Fine giornata" ha i suoi test (schermata-fine-giornata.test.tsx).
jest.mock('@/components/fine-giornata', () => ({ CardFineGiornata: () => null }));
jest.mock('@/lib/accesso/provider', () => ({ usePrecaricaProvider: () => undefined }));
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u' } }, caricamento: false, configurato: true }),
}));
// Il salone (fuso) per il mini calendario: Roma, sempre letto.
jest.mock('@/lib/salone', () => ({
  ...jest.requireActual('@/lib/salone'),
  useSalone: () => ({ data: { fuso: 'Europe/Rome' }, isError: false }),
}));
const mockFascia = jest.fn<Fascia, []>(() => 'compatta');
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => mockFascia(),
}));

const proprietario: StatoRuolo = {
  stato: 'staff',
  ruolo: { proprietario: true, barbiereId: 'b-luigi' },
};
const barbiere: StatoRuolo = { stato: 'staff', ruolo: { proprietario: false, barbiereId: 'b-d' } };
const cliente: StatoRuolo = { stato: 'cliente', ruolo: { proprietario: false, barbiereId: null } };

function ruolo(stato: StatoRuolo) {
  mockStato = stato;
  mockAscoltatori.forEach((ascolta) => ascolta());
}

const schermata = (nome: string) =>
  function Schermata() {
    return <Text>{nome}</Text>;
  };

const app = {
  '(cliente)/_layout': LayoutCliente,
  '(cliente)/index': schermata('schermata Home'),
  '(cliente)/prenota': schermata('schermata Prenota'),
  '(cliente)/carta': schermata('schermata Carta'),
  '(cliente)/profilo': schermata('schermata Profilo'),
  'appuntamenti/_layout': LayoutAppuntamenti,
  'appuntamenti/index': schermata('schermata Appuntamenti'),
  'accesso/index': schermata('schermata Benvenuto'),
  privacy: schermata('schermata Informativa'),
  '(gestionale)/_layout': LayoutGestionale,
  '(gestionale)/agenda/_layout': LayoutAgenda,
  '(gestionale)/agenda/index': schermata('schermata Agenda'),
  '(gestionale)/clienti': schermata('schermata Clienti'),
  '(gestionale)/avvisi/_layout': LayoutAvvisi,
  '(gestionale)/avvisi/index': schermata('schermata Avvisi'),
  '(gestionale)/avvisi/pronti/[tipo]': schermata('schermata Avviso'),
  '(gestionale)/salone/_layout': LayoutSalone,
  '(gestionale)/salone/index': Salone,
  '(gestionale)/salone/account': schermata('schermata Account'),
};

beforeEach(() => mockFascia.mockReturnValue('compatta'));

describe('chi non è staff', () => {
  it.each(['/agenda', '/salone', '/salone/account', '/avvisi', '/clienti'])(
    'un cliente che apre %s va alla Home',
    async (indirizzo) => {
      ruolo(cliente);
      await renderRouter(app, { initialUrl: indirizzo });
      expect(await screen.findByText('schermata Home')).toBeOnTheScreen();
      expect(screen).toHavePathname('/');
    },
  );

  it('un visitatore che apre il gestionale va alla Home', async () => {
    ruolo({ stato: 'visitatore' });
    await renderRouter(app, { initialUrl: '/agenda' });
    expect(await screen.findByText('schermata Home')).toBeOnTheScreen();
  });

  it('mentre il ruolo si legge, il gestionale mostra lo skeleton e la Home si vede subito', async () => {
    ruolo({ stato: 'attesa' });
    await renderRouter(app, { initialUrl: '/agenda' });
    expect(screen.getByTestId('attesa-gestionale')).toBeOnTheScreen();
    expect(screen.queryByText('schermata Agenda')).toBeNull();

    await renderRouter(app, { initialUrl: '/' });
    expect(await screen.findByText('schermata Home')).toBeOnTheScreen();
  });

  it('se il ruolo non si legge, il gestionale offre di riprovare', async () => {
    const riprova = jest.fn();
    ruolo({ stato: 'errore', riprova });
    await renderRouter(app, { initialUrl: '/salone' });
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    expect(riprova).toHaveBeenCalled();
  });
});

describe('la sessione dello staff finisce con il gestionale aperto', () => {
  it('da sola: accesso, con il motivo (prova 0.3.0, P4)', async () => {
    ruolo(barbiere);
    await renderRouter(app, { initialUrl: '/agenda' });
    expect(await screen.findByText('schermata Agenda')).toBeOnTheScreen();
    await act(async () => ruolo({ stato: 'visitatore' }));
    expect(await screen.findByText('schermata Benvenuto')).toBeOnTheScreen();
    expect(screen).toHavePathnameWithParams('/accesso?motivo=sessione');
  });

  it('perché è uscito: alla Home', async () => {
    ruolo(proprietario);
    await renderRouter(app, { initialUrl: '/agenda' });
    expect(await screen.findByText('schermata Agenda')).toBeOnTheScreen();
    segnaUscitaVoluta();
    await act(async () => ruolo({ stato: 'visitatore' }));
    expect(await screen.findByText('schermata Home')).toBeOnTheScreen();
  });

  it('con una pagina pubblica aperta sopra: ci si resta, e al ritorno c’è l’accesso', async () => {
    ruolo(barbiere);
    // Il layout radice vero è uno Stack: il gestionale resta montato sotto.
    await renderRouter({ ...app, _layout: () => <Stack /> }, { initialUrl: '/agenda' });
    expect(await screen.findByText('schermata Agenda')).toBeOnTheScreen();
    await act(async () => router.push('/privacy'));
    await act(async () => ruolo({ stato: 'visitatore' }));
    expect(screen).toHavePathname('/privacy');
    await act(async () => router.back());
    expect(screen).toHavePathnameWithParams('/accesso?motivo=sessione');
  });
});

describe('lo staff', () => {
  it.each([
    ['la Home', '/'],
    ['un appuntamento del cliente', '/appuntamenti'],
    ['la carta', '/carta'],
  ])('che apre %s va all’agenda', async (_nome, indirizzo) => {
    ruolo(barbiere);
    await renderRouter(app, { initialUrl: indirizzo });
    expect(await screen.findByText('schermata Agenda')).toBeOnTheScreen();
    expect(screen).toHavePathname('/agenda');
  });

  it('il proprietario ha quattro voci, con Avvisi', async () => {
    ruolo(proprietario);
    await renderRouter(app, { initialUrl: '/agenda' });
    expect(await screen.findByText('schermata Agenda')).toBeOnTheScreen();
    for (const voce of ['Agenda', 'Clienti', 'Avvisi', 'Salone']) {
      expect(screen.getByRole('tab', { name: voce })).toBeOnTheScreen();
    }
    await fireEvent.press(screen.getByRole('tab', { name: 'Avvisi' }));
    expect(await screen.findByText('schermata Avvisi')).toBeOnTheScreen();
    expect(screen).toHavePathname('/avvisi');
  });

  it('il barbiere non ha Avvisi, e se ne apre l’indirizzo va all’agenda', async () => {
    ruolo(barbiere);
    await renderRouter(app, { initialUrl: '/agenda' });
    expect(await screen.findByRole('tab', { name: 'Salone' })).toBeOnTheScreen();
    expect(screen.queryByRole('tab', { name: 'Avvisi' })).toBeNull();

    for (const indirizzo of ['/avvisi', '/avvisi/pronti/natale']) {
      await act(() => jest.requireActual('expo-router').router.push(indirizzo));
      expect(await screen.findByText('schermata Agenda')).toBeOnTheScreen();
      expect(screen.queryByText(/schermata Avvis/)).toBeNull();
    }
  });

  it('dal menu porta a Salone e da lì al proprio account', async () => {
    ruolo(barbiere);
    await renderRouter(app, { initialUrl: '/agenda' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Salone' }));
    await fireEvent.press(await screen.findByRole('button', { name: /Il mio account/ }));
    expect(await screen.findByText('schermata Account')).toBeOnTheScreen();
    expect(screen).toHavePathname('/salone/account');
  });

  it('ruolo tolto mentre è nel gestionale: torna alla Home', async () => {
    ruolo(barbiere);
    await renderRouter(app, { initialUrl: '/salone' });
    expect(await screen.findByTestId('salone')).toBeOnTheScreen();

    await act(() => ruolo(cliente));
    expect(await screen.findByText('schermata Home')).toBeOnTheScreen();
  });

  it('da 900 punti il menu è la barra laterale con il mini calendario', async () => {
    mockFascia.mockReturnValue('larga');
    ruolo(proprietario);
    await renderRouter(app, { initialUrl: '/agenda' });
    expect(await screen.findByTestId('barra-laterale')).toBeOnTheScreen();
    expect(screen.queryByTestId('barra-menu')).toBeNull();
    expect(screen.getByTestId('mini-calendario')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('barra-laterale-salone'));
    expect(screen).toHavePathname('/salone');

    // Un giorno del mini calendario apre l'agenda su quel giorno.
    await fireEvent.press(screen.getByTestId('giorno-15'));
    expect(screen).toHavePathname('/agenda');
    expect(screen).toHaveSearchParams({ giorno: expect.stringMatching(/^\d{4}-\d{2}-15$/) });
  });

  it('il mini calendario sfoglia i mesi e torna sul mese del giorno aperto in agenda', async () => {
    mockFascia.mockReturnValue('larga');
    ruolo(proprietario);
    await renderRouter(app, { initialUrl: '/agenda?giorno=2026-12-10' });
    expect(await screen.findByText('Dicembre 2026')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Mese successivo' }));
    expect(screen.getByText('Gennaio 2027')).toBeOnTheScreen();

    await act(() => jest.requireActual('expo-router').router.setParams({ giorno: '2027-03-04' }));
    expect(await screen.findByText('Marzo 2027')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Giovedì 4 marzo 2027' })).toBeChecked();
  });

  it('un giorno impossibile nell’indirizzo non rompe il calendario: vale oggi', async () => {
    mockFascia.mockReturnValue('larga');
    ruolo(proprietario);
    await renderRouter(app, { initialUrl: '/agenda?giorno=2027-02-31' });
    expect(await screen.findByTestId('mini-calendario')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: /, oggi$/ })).toBeChecked();
  });
});
