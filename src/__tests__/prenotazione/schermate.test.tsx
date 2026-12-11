import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import Prenota from '@/app/(cliente)/prenota/index';
import Orario from '@/app/(cliente)/prenota/orario';
import { creaClientDati } from '@/lib/dati/client';
import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    setParams: jest.fn(),
    dismissAll: jest.fn(),
    canDismiss: jest.fn(() => true),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: jest.fn(() => ({})),
  useIsFocused: jest.fn(() => true),
  useRouter: () => jest.requireMock('expo-router').router,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u1' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
// L'ora del salone fissa; Date.now resta vero, altrimenti le attese dei test non scadrebbero mai.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-09T10:00:00Z'),
}));

const S_SFUMATURA = '11111111-1111-4111-8111-111111111111';
const S_BARBA = '22222222-2222-4222-8222-222222222222';
const S_SENZA_BARBIERE = '33333333-3333-4333-8333-333333333333';
const LUIGI = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DARIO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const servizi = [
  {
    id: S_SFUMATURA,
    nome: 'Sfumatura',
    descrizione: 'Bassa, media o alta',
    durata_minuti: 40,
    prezzo_centesimi: 2200,
  },
  { id: S_BARBA, nome: 'Barba', descrizione: '', durata_minuti: 20, prezzo_centesimi: 1200 },
  {
    id: S_SENZA_BARBIERE,
    nome: 'Colore',
    descrizione: '',
    durata_minuti: 60,
    prezzo_centesimi: 4000,
  },
];

const barbieri = [
  { id: LUIGI, nome: 'Luigi', specialita: '', foto_percorso: null },
  { id: DARIO, nome: 'Dario', specialita: '', foto_percorso: null },
];

const barbieriServizi = [
  { barbiere_id: LUIGI, servizio_id: S_SFUMATURA },
  { barbiere_id: DARIO, servizio_id: S_SFUMATURA },
  { barbiere_id: LUIGI, servizio_id: S_BARBA },
];

const orari = [
  { barbiere_id: LUIGI, inizio: '2026-12-10T08:30:00+00:00' },
  { barbiere_id: LUIGI, inizio: '2026-12-10T16:30:00+00:00' },
  { barbiere_id: DARIO, inizio: '2026-12-10T16:30:00+00:00' },
  { barbiere_id: LUIGI, inizio: '2026-12-11T14:00:00+00:00' },
];

const barbaPrenotata = {
  id: 'app-1',
  inizio: '2026-12-10T16:30:00+00:00',
  fine: '2026-12-10T16:50:00+00:00',
  stato: 'prenotato',
  motivo_annullamento: null,
  sostituisce_id: null,
  prezzo_centesimi: 1200,
  servizio_id: S_BARBA,
  servizio_nome: 'Barba',
  servizio_attivo: true,
  barbiere_id: LUIGI,
  barbiere_nome: 'Luigi',
  barbiere_attivo: true,
  modificabile_fino: '2026-12-10T13:30:00+00:00',
};

function risposte(sovrascrivi: Record<string, Risposta> = {}) {
  return {
    servizi: { data: servizi, error: null },
    barbieri: { data: barbieri, error: null },
    barbieri_servizi: { data: barbieriServizi, error: null },
    impostazioni_salone: {
      data: { fuso_orario: 'Europe/Rome', giorni_prenotabili: 60, ore_limite_modifica: 3 },
      error: null,
    },
    'rpc:miei_appuntamenti': { data: [], error: null },
    'rpc:orari_liberi': (r: { valori?: Record<string, unknown> }) => ({
      data: orari.filter((o) => !r.valori?.barbiere || o.barbiere_id === r.valori.barbiere),
      error: null,
    }),
    'rpc:primi_posti_liberi': (r: { valori?: Record<string, unknown> }) => ({
      data: r.valori?.barbiere
        ? orari.filter((o) => o.barbiere_id === r.valori?.barbiere).slice(0, 1)
        : [orari[0], orari[2]],
      error: null,
    }),
    appuntamenti: { data: { id: 'nuovo' }, error: null },
    ...sovrascrivi,
  } as Record<string, Risposta>;
}

const clientiAperti: QueryClient[] = [];

function prepara(sovrascrivi?: Record<string, Risposta>) {
  const finto = clientFinto(risposte(sovrascrivi));
  jest.mocked(supabase).mockReturnValue(finto.client);
  const client = creaClientDati();
  client.setDefaultOptions({ queries: { retry: false } });
  clientiAperti.push(client);
  function Contenitore({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { ...finto, client, Contenitore };
}

function parametri(p: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(p);
}

beforeEach(() => {
  jest.clearAllMocks();
  parametri({});
});
// Senza la pulizia le cache (e i loro timer) terrebbero vivo Jest dopo i test.
afterEach(() => {
  for (const c of clientiAperti.splice(0)) c.clear();
  jest.restoreAllMocks();
});

describe('passo 1: il servizio', () => {
  it('mostra i servizi, nasconde quelli senza barbiere e accende "Continua" con il prezzo', async () => {
    const { Contenitore } = prepara();
    await render(<Prenota />, { wrapper: Contenitore });
    expect(screen.getByLabelText('Caricamento dei servizi')).toBeTruthy();

    const sfumatura = await screen.findByRole('radio', {
      name: 'Sfumatura, 40 min, 22€, Bassa, media o alta',
    });
    expect(screen.queryByText('Colore')).toBeNull();
    const continua = screen.getByTestId('continua');
    expect(continua).toBeDisabled();

    await fireEvent.press(sfumatura);
    expect(sfumatura).toBeChecked();
    expect(screen.getByRole('button', { name: 'Continua · 22€' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Continua · 22€' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/prenota/orario',
      params: { servizio: S_SFUMATURA, barbiere: 'chiunque' },
    });
  });

  it('un servizio già prenotato lo dice e non porta al passo 2', async () => {
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [barbaPrenotata], error: null },
    });
    await render(<Prenota />, { wrapper: Contenitore });
    const barba = await screen.findByRole('button', {
      name: 'Barba, 20 min, 12€, Ne hai già uno: Gio 10 · 17:30',
    });
    await fireEvent.press(barba);
    expect(await screen.findByText('Ne hai già uno')).toBeTruthy();
    expect(screen.getByTestId('continua')).toBeDisabled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('se i servizi non si caricano dice di riprovare', async () => {
    const { Contenitore } = prepara({ servizi: { data: null, error: new Error('rete') } });
    await render(<Prenota />, { wrapper: Contenitore });
    expect(await screen.findByText('Non riesco a caricare, riprova.')).toBeTruthy();
  });
});

describe('passo 2: barbiere e orario', () => {
  it('con un barbiere: primo posto libero, giorni, orari e conferma', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore, chiamate } = prepara();
    await render(<Orario />, { wrapper: Contenitore });

    expect(
      await screen.findByRole('button', { name: 'Prendilo: Luigi, domani alle 9:30' }),
    ).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Luigi' })).toBeChecked();
    const giovedi = await screen.findByRole('radio', {
      name: 'Giovedì 10 dicembre, 2 orari liberi',
    });
    expect(giovedi).toBeChecked();
    expect(screen.getByText('2 posti liberi giovedì')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    expect(screen.getByText('Gio 10 · 17:30')).toBeTruthy();
    expect(screen.getByText('Sfumatura · Luigi · 40\u00a0min')).toBeTruthy();

    const conferma = screen.getByRole('button', { name: 'Conferma' });
    await fireEvent.press(conferma);
    await fireEvent.press(conferma);
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith('/'));
    const inserimenti = chiamate.filter(
      (c) => c.tabella === 'appuntamenti' && c.metodo === 'insert',
    );
    expect(inserimenti).toHaveLength(1);
    expect(inserimenti[0]?.argomenti[0]).toMatchObject({
      servizio_id: S_SFUMATURA,
      barbiere_id: LUIGI,
      periodo: '[2026-12-10T16:30:00.000Z,)',
    });
  });

  it('"Prendilo" sceglie il primo posto libero', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Prendilo: Luigi, domani alle 9:30' }),
    );
    expect(screen.getByText('Gio 10 · 9:30')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Giovedì 10 dicembre, 9:30, libero' })).toBeChecked();
  });

  it('orario appena preso: lo dice, rilegge gli orari e toglie la scelta', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore, chiamate } = prepara({
      appuntamenti: {
        data: null,
        error: {
          code: '23P01',
          message: 'conflicting key value violates exclusion constraint "niente_sovrapposizioni"',
        },
      },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    const lettureprima = chiamate.filter((c) => c.tabella === 'rpc:orari_liberi').length;
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Questo orario è appena stato preso')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Scegli un altro orario' }));
    await waitFor(() =>
      expect(chiamate.filter((c) => c.tabella === 'rpc:orari_liberi').length).toBeGreaterThan(
        lettureprima,
      ),
    );
    expect(screen.queryByRole('button', { name: 'Conferma' })).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('un altro appuntamento del cliente a quell’ora non è un orario preso da altri', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      appuntamenti: {
        data: null,
        error: {
          code: '23P01',
          message: 'violates exclusion constraint "niente_sovrapposizioni_cliente"',
        },
      },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Hai già un appuntamento a quell’ora')).toBeTruthy();
  });

  it('con "Chiunque": i primi posti liberi e "Scegli tu giorno e ora"', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: 'chiunque' });
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    expect(await screen.findByRole('radio', { name: 'Chiunque' })).toBeChecked();
    const dario = await screen.findByRole('button', {
      name: 'Prendilo: Domani, giovedì · 17:30, con Dario',
    });
    expect(
      screen.getByRole('button', { name: 'Prendilo: Domani, giovedì · 9:30, con Luigi' }),
    ).toBeTruthy();
    await fireEvent.press(dario);
    expect(screen.getByText('Sfumatura · Dario · 40\u00a0min')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Scegli tu giorno e ora' }));
    expect(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 2 orari liberi' }),
    ).toBeTruthy();
    expect(screen.queryByText('Sfumatura · Dario · 40\u00a0min')).toBeNull();
  });

  it('cambiare barbiere aggiorna il parametro della rotta', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: 'chiunque' });
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: 'Dario' }));
    expect(router.setParams).toHaveBeenCalledWith({ barbiere: DARIO });
  });

  it('un barbiere senza posti lo dice e propone "Chiunque"', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: DARIO });
    const { Contenitore } = prepara({
      'rpc:orari_liberi': { data: [], error: null },
      'rpc:primi_posti_liberi': { data: [], error: null },
    });
    await render(<Orario />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Nessun posto libero nei prossimi 60 giorni. Prova con un altro barbiere o con Chiunque.',
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Prova con Chiunque' }));
    expect(router.setParams).toHaveBeenCalledWith({ barbiere: 'chiunque' });
  });

  it.each([
    ['manomesso', { servizio: 'abc; drop table', barbiere: LUIGI }],
    ['inesistente', { servizio: '99999999-9999-4999-8999-999999999999', barbiere: LUIGI }],
    ['senza barbieri', { servizio: S_SENZA_BARBIERE, barbiere: 'chiunque' }],
    ['mancante', {}],
  ])('un servizio %s riporta al passo 1', async (_caso, p) => {
    parametri(p);
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/prenota'));
  });

  it('un barbiere che non fa il servizio vale "Chiunque"', async () => {
    parametri({ servizio: S_BARBA, barbiere: DARIO });
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    expect(await screen.findByRole('radio', { name: 'Chiunque' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Dario' })).toBeNull();
  });

  it('risposta persa dopo una prenotazione riuscita: il cliente vede il successo', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const presa = {
      ...barbaPrenotata,
      id: 'arrivata',
      servizio_id: S_SFUMATURA,
      servizio_nome: 'Sfumatura',
      inizio: '2026-12-10T16:30:00+00:00',
      fine: '2026-12-10T17:10:00+00:00',
    };
    let inserita = false;
    const { Contenitore } = prepara({
      appuntamenti: () => {
        inserita = true;
        return { data: null, error: { message: 'TypeError: Network request failed' } };
      },
      'rpc:miei_appuntamenti': () => ({ data: inserita ? [presa] : [], error: null }),
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith('/'));
    expect(screen.queryByText('Connessione assente o lenta')).toBeNull();
  });

  it('senza rete e senza prenotazione: lo dice e "Riprova" rimanda la stessa', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore, chiamate } = prepara({
      appuntamenti: { data: null, error: { message: 'TypeError: Network request failed' } },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Connessione assente o lenta')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Riprova' }));
    await waitFor(() =>
      expect(
        chiamate.filter((c) => c.tabella === 'appuntamenti' && c.metodo === 'insert'),
      ).toHaveLength(2),
    );
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('sessione scaduta (token rifiutato): porta all’accesso', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      appuntamenti: { data: null, error: { code: 'PGRST303', message: 'JWT expired' } },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Accedi di nuovo' }));
    expect(router.replace).toHaveBeenCalledWith('/accesso');
  });

  it('se i barbieri non si caricano non dice "nessun posto libero"', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: 'chiunque' });
    const { Contenitore } = prepara({ barbieri: { data: null, error: new Error('rete') } });
    await render(<Orario />, { wrapper: Contenitore });
    expect(await screen.findByText('Non riesco a caricare, riprova.')).toBeTruthy();
    expect(screen.queryByText(/Nessun posto libero/)).toBeNull();
  });

  it('una rilettura fallita lascia gli orari e lo dice', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    let rete = true;
    const { Contenitore, client } = prepara({
      'rpc:orari_liberi': () =>
        rete ? { data: orari, error: null } : { data: null, error: new Error('Network') },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' });
    rete = false;
    await act(() => client.refetchQueries({ queryKey: ['prenotazione', 'orari'] }));
    expect(await screen.findByText('Orari non aggiornati: controlla la connessione.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' })).toBeTruthy();
  });

  it('un orario scelto che non è più libero si toglie e lo si dice', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    let liberi = orari;
    const { Contenitore, client } = prepara({
      'rpc:orari_liberi': () => ({ data: liberi, error: null }),
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    expect(screen.getByRole('button', { name: 'Conferma' })).toBeTruthy();
    liberi = orari.filter((o) => o.inizio !== '2026-12-10T16:30:00+00:00');
    await act(() => client.refetchQueries({ queryKey: ['prenotazione', 'orari'] }));
    expect(
      await screen.findByText('L’orario che avevi scelto non è più libero: scegline un altro.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Conferma' })).toBeNull();
    // Se torna libero, la scelta non ricompare da sola.
    liberi = orari;
    await act(() => client.refetchQueries({ queryKey: ['prenotazione', 'orari'] }));
    expect(screen.queryByRole('button', { name: 'Conferma' })).toBeNull();
  });

  it('con il testo al 200% la barra di riepilogo va in colonna', async () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 2,
    });
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    expect(screen.getByTestId('barra-riepilogo')).toHaveStyle({ flexDirection: 'column' });
  });
});
