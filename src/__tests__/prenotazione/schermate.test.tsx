import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import Confermato from '@/app/(cliente)/prenota/confermato';
import Prenota from '@/app/(cliente)/prenota/index';
import Orario from '@/app/(cliente)/prenota/orario';
import { aggiungiAlCalendario } from '@/lib/calendario';
import { creaClientDati } from '@/lib/dati/client';
import { dimenticaEsitiMostrati, mostraInPrimoPiano } from '@/lib/notifiche/tipi';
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
    dismiss: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: jest.fn(() => ({})),
  useIsFocused: jest.fn(() => true),
  // Il blocco dell'uscita durante l'invio: restituisce la funzione che lo toglie.
  usePreventRemove: jest.fn(() => jest.fn()),
  // Come sul telefono: l'effetto parte quando la schermata è in vista.
  useFocusEffect: (effetto: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effetto, [effetto]),
  useRouter: () => jest.requireMock('expo-router').router,
  useNavigation: () => ({ setOptions: jest.fn(), getParent: () => undefined }),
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
// Il modulo del calendario ha i suoi test: qui conta cosa la schermata gli passa e cosa mostra.
jest.mock('@/lib/calendario', () => ({
  ...jest.requireActual('@/lib/calendario/evento'),
  aggiungiAlCalendario: jest.fn(async () => 'fatto'),
}));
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
    orari_settimanali: { data: [], error: null },
    'rpc:orari_salone': { data: [], error: null },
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
  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retry: false, retryDelay: 0 },
  });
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
      name: 'Sfumatura, 40 min, 22 €, Bassa, media o alta',
    });
    expect(screen.queryByText('Colore')).toBeNull();
    const continua = screen.getByTestId('continua');
    expect(continua).toBeDisabled();

    await fireEvent.press(sfumatura);
    expect(sfumatura).toBeChecked();
    expect(screen.getByRole('button', { name: 'Continua · 22 €' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Continua · 22 €' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/prenota/orario',
      params: { servizio: S_SFUMATURA, barbiere: 'chiunque' },
    });
  });

  it('da "Prenota con Luigi": lo dice, lo porta al passo 2, e si può cambiare idea', async () => {
    parametri({ barbiere: LUIGI });
    const { Contenitore } = prepara();
    await render(<Prenota />, { wrapper: Contenitore });
    expect(await screen.findByText('Con Luigi')).toBeTruthy();
    await fireEvent.press(await screen.findByRole('radio', { name: /^Sfumatura/ }));
    await fireEvent.press(screen.getByTestId('continua'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/prenota/orario',
      params: { servizio: S_SFUMATURA, barbiere: LUIGI },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Va bene chiunque' }));
    expect(router.setParams).toHaveBeenCalledWith({ barbiere: undefined });
  });

  it.each(['chiunque', "' or 1=1", '99999999-9999-4999-8999-999999999999'])(
    'un barbiere che non c’è nell’indirizzo non si mostra: %s',
    async (barbiere) => {
      parametri({ barbiere });
      const { Contenitore } = prepara();
      await render(<Prenota />, { wrapper: Contenitore });
      await screen.findByRole('radio', { name: /^Sfumatura/ });
      expect(screen.queryByTestId('con-barbiere')).toBeNull();
    },
  );

  it('due tocchi veloci su "Continua" aprono un solo passo 2', async () => {
    const { Contenitore } = prepara();
    await render(<Prenota />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: /^Sfumatura/ }));
    const continua = screen.getByTestId('continua');
    await fireEvent.press(continua);
    await fireEvent.press(continua);
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('un servizio già prenotato lo dice e non porta al passo 2', async () => {
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [barbaPrenotata], error: null },
    });
    await render(<Prenota />, { wrapper: Contenitore });
    const barba = await screen.findByRole('button', {
      name: 'Barba, 20 min, 12 €, Ne hai già uno: Gio 10 · 17:30',
    });
    await fireEvent.press(barba);
    expect(await screen.findByText('Ne hai già uno')).toBeTruthy();
    expect(screen.getByTestId('continua')).toBeDisabled();
    expect(router.push).not.toHaveBeenCalled();

    // "Vedi l'appuntamento" apre proprio quello.
    await fireEvent.press(screen.getByRole('button', { name: 'Vedi l’appuntamento' }));
    expect(router.push).toHaveBeenCalledWith('/appuntamenti/app-1', { withAnchor: true });
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('se i servizi non si caricano dice di riprovare', async () => {
    const { Contenitore } = prepara({ servizi: { data: null, error: new Error('rete') } });
    await render(<Prenota />, { wrapper: Contenitore });
    expect(await screen.findByText('Il problema è nostro. Riprova tra poco.')).toBeTruthy();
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
    expect(screen.getByText('Sfumatura con Luigi, 40\u00a0min')).toBeTruthy();

    const conferma = screen.getByRole('button', { name: 'Conferma' });
    await fireEvent.press(conferma);
    await fireEvent.press(conferma);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/prenota/confermato',
        params: { id: 'nuovo' },
      }),
    );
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
    expect(router.replace).not.toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/prenota/confermato' }),
    );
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
    // Gli appuntamenti riletti non dicono quale: il pulsante lo dice e apre l'elenco.
    await fireEvent.press(await screen.findByRole('button', { name: 'I tuoi appuntamenti' }));
    expect(router.push).toHaveBeenCalledWith('/appuntamenti');
    expect(screen.queryByRole('button', { name: 'Vedi l’appuntamento' })).toBeNull();
  });

  it('"Vedi l’appuntamento" apre quello che si sovrappone all’orario scelto', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      // La barba alle 17:30 (16:30 UTC) tocca la sfumatura delle 17:30; un'altra il 20 no.
      'rpc:miei_appuntamenti': {
        data: [
          {
            ...barbaPrenotata,
            id: 'lontano',
            inizio: '2026-12-20T09:00:00+00:00',
            fine: '2026-12-20T09:20:00+00:00',
          },
          barbaPrenotata,
        ],
        error: null,
      },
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
    const vedi = await screen.findByRole('button', { name: 'Vedi l’appuntamento' });
    await fireEvent.press(vedi);
    await fireEvent.press(vedi);
    expect(router.push).toHaveBeenCalledWith('/appuntamenti/app-1', { withAnchor: true });
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Hai già un appuntamento a quell’ora')).toBeNull();
  });

  it('gia_prenotato: "Vedi l’appuntamento" apre quello dello stesso servizio', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          barbaPrenotata,
          {
            ...barbaPrenotata,
            id: 'sfumatura-20',
            servizio_id: S_SFUMATURA,
            servizio_nome: 'Sfumatura',
            inizio: '2026-12-20T09:00:00+00:00',
            fine: '2026-12-20T09:40:00+00:00',
          },
        ],
        error: null,
      },
      appuntamenti: { data: null, error: { code: 'P0001', hint: 'gia_prenotato' } },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Hai già un appuntamento per questo servizio')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Vedi l’appuntamento' }));
    expect(router.push).toHaveBeenCalledWith('/appuntamenti/sfumatura-20', { withAnchor: true });
  });

  it('l’orario rifiutato sparisce dagli orari riletti: si trova lo stesso, senza "non è più libero"', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    let rifiutato = false;
    const { Contenitore } = prepara({
      // Come il server: dopo il rifiuto la barba delle 17:30 c'è e l'orario non è più libero.
      'rpc:miei_appuntamenti': () => ({ data: rifiutato ? [barbaPrenotata] : [], error: null }),
      'rpc:orari_liberi': (r: { valori?: Record<string, unknown> }) => ({
        data: orari.filter(
          (o) =>
            (!r.valori?.barbiere || o.barbiere_id === r.valori.barbiere) &&
            !(rifiutato && o.inizio === '2026-12-10T16:30:00+00:00'),
        ),
        error: null,
      }),
      appuntamenti: () => {
        rifiutato = true;
        return {
          data: null,
          error: {
            code: '23P01',
            message: 'violates exclusion constraint "niente_sovrapposizioni_cliente"',
          },
        };
      },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Hai già un appuntamento a quell’ora')).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.queryByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
      ).toBeNull(),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Vedi l’appuntamento' }));
    expect(router.push).toHaveBeenCalledWith('/appuntamenti/app-1', { withAnchor: true });
    expect(
      screen.queryByText('L’orario che avevi scelto non è più libero: scegline un altro.'),
    ).toBeNull();
    // La scelta è tolta: "Conferma" non ripete lo stesso rifiuto.
    expect(screen.queryByRole('button', { name: 'Conferma' })).toBeNull();
  });

  it('troppe modifiche con il solo WhatsApp: è lui il pulsante principale', async () => {
    const apri = jest.spyOn(ReactNative.Linking, 'openURL').mockResolvedValue(undefined);
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      impostazioni_salone: {
        data: {
          fuso_orario: 'Europe/Rome',
          giorni_prenotabili: 60,
          ore_limite_modifica: 3,
          whatsapp: '+390984123456',
        },
        error: null,
      },
      appuntamenti: { data: null, error: { code: 'P0001', hint: 'troppe_modifiche' } },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Troppe modifiche oggi')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chiama il salone' })).toBeNull();
    await fireEvent.press(screen.getByTestId('whatsapp-salone'));
    expect(apri).toHaveBeenCalledWith('https://wa.me/390984123456');
  });

  it('troppe modifiche: i contatti del salone nel pannello, se ci sono', async () => {
    const apri = jest.spyOn(ReactNative.Linking, 'openURL').mockResolvedValue(undefined);
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      impostazioni_salone: {
        data: {
          fuso_orario: 'Europe/Rome',
          giorni_prenotabili: 60,
          ore_limite_modifica: 3,
          telefono: '+390984123456',
        },
        error: null,
      },
      appuntamenti: { data: null, error: { code: 'P0001', hint: 'troppe_modifiche' } },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Troppe modifiche oggi')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Chiama il salone' }));
    expect(apri).toHaveBeenCalledWith('tel:+390984123456');
    // WhatsApp non c'è: niente pulsante.
    expect(screen.queryByRole('button', { name: 'Scrivi al salone su WhatsApp' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ho capito' }));
    expect(screen.queryByText('Troppe modifiche oggi')).toBeNull();
  });

  it('troppe modifiche senza contatti letti: solo "Ho capito"', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      appuntamenti: { data: null, error: { code: 'P0001', hint: 'troppe_modifiche' } },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByText('Troppe modifiche oggi')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chiama il salone' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ho capito' })).toBeTruthy();
  });

  it('con "Chiunque": i primi posti liberi e "Scegli tu giorno e ora"', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: 'chiunque' });
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    expect(await screen.findByRole('radio', { name: 'Chiunque' })).toBeChecked();
    const dario = await screen.findByRole('button', {
      name: 'Prendilo: Domani alle 17:30, con Dario',
    });
    expect(
      screen.getByRole('button', { name: 'Prendilo: Domani alle 9:30, con Luigi' }),
    ).toBeTruthy();
    await fireEvent.press(dario);
    expect(screen.getByText('Sfumatura con Dario, 40\u00a0min')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Scegli tu giorno e ora' }));
    expect(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 2 orari liberi' }),
    ).toBeTruthy();
    expect(screen.queryByText('Sfumatura con Dario, 40\u00a0min')).toBeNull();
  });

  it('la durata è quella del barbiere (0040), e con "Chiunque" l’intervallo se cambia', async () => {
    // Dario fa la sfumatura in 55 minuti, Luigi nei 40 del servizio.
    const conFine = orari.map((o) => {
      const minuti = o.barbiere_id === DARIO ? 55 : 40;
      return { ...o, fine: new Date(Date.parse(o.inizio) + minuti * 60_000).toISOString() };
    });
    parametri({ servizio: S_SFUMATURA, barbiere: 'chiunque' });
    const { Contenitore } = prepara({
      'rpc:orari_liberi': { data: conFine, error: null },
      'rpc:primi_posti_liberi': { data: [conFine[0], conFine[2]], error: null },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Prendilo: Domani alle 17:30, con Dario' }),
    );
    expect(screen.getByText('Sfumatura con Dario, 55\u00a0min')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Scegli tu giorno e ora' }));
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    expect(screen.getByText('Sfumatura con chiunque, 40\u2013\u206055\u00a0min')).toBeTruthy();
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
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/prenota/confermato',
        params: { id: 'arrivata' },
      }),
    );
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
    expect(router.replace).not.toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/prenota/confermato' }),
    );
  });

  it('sessione scaduta (token rifiutato): la chiude qui, e la guardia porta all’accesso', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const { Contenitore } = prepara({
      appuntamenti: { data: null, error: { code: 'PGRST303', message: 'JWT expired' } },
    });
    const signOut = jest.fn(async () => ({ error: null }));
    Object.assign(supabase(), { auth: { signOut } });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Accedi di nuovo' }));
    // Con la sessione ancora lì l'accesso rimandava indietro (report di prova 0.3.0, P4).
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(router.replace).not.toHaveBeenCalledWith('/accesso');
  });

  it('se i barbieri non si caricano non dice "nessun posto libero"', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: 'chiunque' });
    const { Contenitore } = prepara({ barbieri: { data: null, error: new Error('rete') } });
    await render(<Orario />, { wrapper: Contenitore });
    expect(await screen.findByText('Il problema è nostro. Riprova tra poco.')).toBeTruthy();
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

  it.each(['ios', 'android'] as const)(
    'l’avviso della scelta persa si annuncia una volta sola (%s)',
    async (sistema) => {
      const vero = ReactNative.Platform.OS;
      ReactNative.Platform.OS = sistema;
      try {
        const annuncia = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility');
        parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
        let liberi = orari;
        const { Contenitore, client } = prepara({
          'rpc:orari_liberi': () => ({ data: liberi, error: null }),
        });
        await render(<Orario />, { wrapper: Contenitore });
        await fireEvent.press(
          await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
        );
        liberi = orari.filter((o) => o.inizio !== '2026-12-10T16:30:00+00:00');
        await act(() => client.refetchQueries({ queryKey: ['prenotazione', 'orari'] }));
        const testo = 'L’orario che avevi scelto non è più libero: scegline un altro.';
        expect(await screen.findByText(testo)).toBeTruthy();
        expect(annuncia.mock.calls.filter(([t]) => t === testo)).toHaveLength(1);
      } finally {
        ReactNative.Platform.OS = vero;
      }
    },
  );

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

describe('passo 2: indietro durante l’invio', () => {
  const NUOVO = 'c0000000-0000-4000-8000-000000000009';
  beforeEach(() => dimenticaEsitiMostrati());

  /** Un inserimento che risponde quando lo decide il test. */
  function inserimentoInAttesa() {
    let rispondi: (v: unknown) => void = () => undefined;
    const promessa = new Promise((r) => {
      rispondi = r;
    });
    return { risposta: (() => promessa) as unknown as Risposta, rispondi: () => rispondi };
  }

  it('mentre "Conferma" è in corso l’uscita è bloccata; si sblocca prima della conferma', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const attesa = inserimentoInAttesa();
    const { Contenitore } = prepara({ appuntamenti: attesa.risposta });
    const sblocca = jest.fn();
    jest.mocked(usePreventRemove).mockReturnValue(sblocca);
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    expect(jest.mocked(usePreventRemove).mock.lastCall?.[0]).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    // Freccia, tasto indietro di Android e gesto di iPhone: la schermata non si toglie.
    await waitFor(() => expect(jest.mocked(usePreventRemove).mock.lastCall?.[0]).toBe(true));
    expect(screen.getByRole('button', { name: 'Conferma' })).toBeBusy();
    await act(async () => {
      attesa.rispondi()({ data: { id: NUOVO }, error: null });
    });
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/prenota/confermato',
        params: { id: NUOVO },
      }),
    );
    // La conferma sostituisce il passo: il blocco è già tolto.
    expect(sblocca).toHaveBeenCalledTimes(1);
    expect(sblocca.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(router.replace).mock.invocationCallOrder[0]!,
    );
    // L'esito si è visto: la notifica "confermata" con l'app aperta non lo ripete.
    expect(mostraInPrimoPiano({ tipo: 'confermata', appuntamento_id: NUOVO })).toBe(false);
  });

  it('se il passo si smonta lo stesso prima della risposta: cache aggiornata e notifica mostrata', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    const attesa = inserimentoInAttesa();
    const { Contenitore, client, chiamate } = prepara({ appuntamenti: attesa.risposta });
    client.setQueryData(['appuntamenti', 'miei', 'u1'], []);
    const vista = await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    await vista.unmount();
    await act(async () => {
      attesa.rispondi()({ data: { id: NUOVO }, error: null });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(
      chiamate.filter((c) => c.tabella === 'appuntamenti' && c.metodo === 'insert'),
    ).toHaveLength(1);
    // La schermata non c'è più: niente conferma...
    expect(router.replace).not.toHaveBeenCalled();
    // ...ma l'appuntamento è nella cache (elenco e card della Home)...
    expect(
      client.getQueryData<{ id: string }[]>(['appuntamenti', 'miei', 'u1'])?.map((a) => a.id),
    ).toEqual([NUOVO]);
    // ...e la notifica di conferma, l'unico modo di saperlo, si mostra.
    expect(mostraInPrimoPiano({ tipo: 'confermata', appuntamento_id: NUOVO })).toBe(true);
  });
});

describe('passo 2: orario dentro il limite', () => {
  it('avvisa prima di "Conferma" che poi non si potrà spostare né disdire', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    // Oggi alle 13:00 a Roma (12:00 UTC): fra due ore, con limite 3.
    const vicino = [{ barbiere_id: LUIGI, inizio: '2026-12-09T12:00:00+00:00' }, ...orari];
    const { Contenitore } = prepara({
      'rpc:orari_liberi': { data: vicino, error: null },
      'rpc:primi_posti_liberi': { data: vicino.slice(0, 1), error: null },
    });
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Mercoledì 9 dicembre, 13:00, libero' }),
    );
    expect(
      screen.getByText(
        'Mancano meno di 3 ore: una volta confermato, non potrai spostarlo o disdirlo dall’app.',
      ),
    ).toBeTruthy();
    // Un orario lontano non ha l'avviso.
    await fireEvent.press(screen.getByRole('radio', { name: /^Giovedì 10 dicembre/ }));
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    expect(screen.queryByText(/Mancano meno di/)).toBeNull();
  });
});

describe('passo 3: la conferma', () => {
  const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const prenotata = { ...barbaPrenotata, id: ID };
  const conIndirizzo = {
    impostazioni_salone: {
      data: {
        fuso_orario: 'Europe/Rome',
        giorni_prenotabili: 60,
        ore_limite_modifica: 3,
        indirizzo: 'Via Roma 12',
        citta: 'Cosenza',
      },
      error: null,
    },
  };

  it('giorno, servizio, barbiere, ora, prezzo e limite dal database; "Fine" alla Home', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    expect(await screen.findByRole('header', { name: 'Ci vediamo domani.' })).toBeTruthy();
    // La spunta non è decorativa: è la prima cosa che lo screen reader dice.
    expect(screen.getByRole('image', { name: 'Prenotazione confermata' })).toBeTruthy();
    expect(screen.getByText('Barba con Luigi, giovedì 10 dicembre alle 17:30.')).toBeTruthy();
    expect(screen.getByLabelText('Da pagare in salone: 12 €')).toBeTruthy();
    expect(screen.getByLabelText('Disdici o sposta: fino a 3 ore prima')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Fine, torna alla Home' }));
    expect(router.dismissAll).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith('/');
  });

  it('il limite cambiato nel database cambia la frase senza aggiornare l’app', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
      impostazioni_salone: {
        data: { fuso_orario: 'Europe/Rome', giorni_prenotabili: 60, ore_limite_modifica: 5 },
        error: null,
      },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    expect(await screen.findByLabelText('Disdici o sposta: fino a 5 ore prima')).toBeTruthy();
  });

  it('già dentro il limite secondo il server: solo contattando il salone', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [{ ...prenotata, modificabile_fino: '2026-12-09T09:00:00+00:00' }],
        error: null,
      },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    expect(
      await screen.findByLabelText('Disdici o sposta: solo contattando il salone'),
    ).toBeTruthy();
  });

  it('aggiunge al calendario senza il nome del cliente, una volta sola con due tocchi', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
      ...conIndirizzo,
    });
    await render(<Confermato />, { wrapper: Contenitore });
    // Il modulo del sistema resta aperto finché il cliente non lo chiude.
    let chiudi: (esito: 'fatto') => void = () => undefined;
    jest
      .mocked(aggiungiAlCalendario)
      .mockImplementationOnce(() => new Promise((risolvi) => (chiudi = risolvi)));
    const pulsante = await screen.findByRole('button', { name: 'Aggiungi al calendario' });
    await fireEvent.press(pulsante);
    await fireEvent.press(pulsante);
    expect(aggiungiAlCalendario).toHaveBeenCalledTimes(1);
    await act(async () => chiudi('fatto'));
    expect(aggiungiAlCalendario).toHaveBeenCalledWith(
      {
        id: ID,
        titolo: 'Barba da Galluccio Parrucchieri',
        inizio: new Date('2026-12-10T16:30:00Z'),
        fine: new Date('2026-12-10T16:50:00Z'),
        luogo: 'Via Roma 12, Cosenza',
        note: 'Con Luigi',
      },
      'Europe/Rome',
    );
  });

  it('permesso negato: lo spiega e offre le Impostazioni', async () => {
    jest.mocked(aggiungiAlCalendario).mockResolvedValueOnce('negato');
    const apri = jest.spyOn(ReactNative.Linking, 'openSettings').mockResolvedValue(undefined);
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Aggiungi al calendario' }));
    expect(await screen.findByText(/consenti all’app di usare il calendario/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Apri le impostazioni' }));
    expect(apri).toHaveBeenCalled();
  });

  it('errore del calendario: lo dice, e il pulsante resta usabile', async () => {
    jest.mocked(aggiungiAlCalendario).mockResolvedValueOnce('errore');
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    const pulsante = await screen.findByRole('button', { name: 'Aggiungi al calendario' });
    await fireEvent.press(pulsante);
    expect(
      await screen.findByText('Non riusciamo ad aprire il calendario del telefono.'),
    ).toBeTruthy();
    await fireEvent.press(pulsante);
    await waitFor(() => expect(aggiungiAlCalendario).toHaveBeenCalledTimes(2));
  });

  it('"Indicazioni" apre la mappa del salone', async () => {
    const apri = jest.spyOn(ReactNative.Linking, 'openURL').mockResolvedValue(undefined);
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
      ...conIndirizzo,
    });
    await render(<Confermato />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Indicazioni per il salone' }));
    expect(apri).toHaveBeenCalledWith(expect.stringContaining('Via%20Roma%2012'));
  });

  it('senza indirizzo né posizione "Indicazioni" non c’è', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    await screen.findByRole('button', { name: 'Aggiungi al calendario' });
    expect(screen.queryByRole('button', { name: 'Indicazioni per il salone' })).toBeNull();
  });

  it('dice quanti timbri mancano allo sconto, o che lo sconto è pronto', async () => {
    const carta = {
      numero: 482,
      timbri: 8,
      timbri_totali: 10,
      sconto_percento: 20,
      premio_testo: 'su un prodotto',
      premi_pronti: [] as unknown[],
      timbri_ricevuti: 8,
    };
    const conCarta = (data: unknown) =>
      prepara({
        'rpc:miei_appuntamenti': { data: [prenotata], error: null },
        'rpc:mia_carta': { data, error: null },
      });
    parametri({ id: ID });
    const vista = await render(<Confermato />, { wrapper: conCarta(carta).Contenitore });
    expect(await screen.findByText('Ancora 2 timbri allo sconto.')).toBeTruthy();
    await vista.unmount();
    const premi_pronti = [{ id: 'p', sconto_percento: 20, testo: 'su un prodotto' }];
    const piena = conCarta({ ...carta, timbri: 0, premi_pronti });
    await render(<Confermato />, { wrapper: piena.Contenitore });
    expect(await screen.findByText('Hai uno sconto pronto: usalo in salone.')).toBeTruthy();
  });

  it('non aspetta la carta: se non risponde o non si legge, la riga non c’è', async () => {
    parametri({ id: ID });
    const { client, Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    jest.mocked(supabase).mockReturnValue(
      new Proxy(supabase(), {
        get: (vero, nome) =>
          nome === 'rpc'
            ? (funzione: string, ...resto: []) =>
                funzione === 'mia_carta'
                  ? new Promise(() => undefined)
                  : vero.rpc(funzione as never, ...resto)
            : Reflect.get(vero, nome),
      }),
    );
    const vista = await render(<Confermato />, { wrapper: Contenitore });
    expect(await screen.findByRole('button', { name: 'Aggiungi al calendario' })).toBeTruthy();
    expect(client.getQueryState(['carta', 'u1'])?.fetchStatus).toBe('fetching');
    expect(screen.queryByTestId('conferma-carta')).toBeNull();
    await vista.unmount();
    const rotta = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
      'rpc:mia_carta': { data: { numero: 'x' }, error: null },
    });
    await render(<Confermato />, { wrapper: rotta.Contenitore });
    await waitFor(() => expect(rotta.client.getQueryState(['carta', 'u1'])?.status).toBe('error'));
    expect(screen.getByRole('button', { name: 'Aggiungi al calendario' })).toBeTruthy();
    expect(screen.queryByTestId('conferma-carta')).toBeNull();
  });

  it('un appuntamento altrui, inesistente o già annullato non si mostra', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [{ ...prenotata, stato: 'annullato' }], error: null },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    await waitFor(() => expect(screen.queryByTestId('skeleton')).toBeNull());
    expect(await screen.findByRole('header', { name: 'Appuntamento non trovato.' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aggiungi al calendario' })).toBeNull();
    // Nessuna spunta: non c'è niente di confermato da mostrare.
    expect(screen.queryByTestId('icona-spunta')).toBeNull();
    // Porta all'elenco dei suoi appuntamenti (sta nel profilo, non nella Home).
    await fireEvent.press(screen.getByRole('button', { name: 'I tuoi appuntamenti' }));
    expect(router.navigate).toHaveBeenCalledWith('/appuntamenti');
  });

  it('lettura fallita: errore con "Riprova", che rilegge', async () => {
    parametri({ id: ID });
    let volte = 0;
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': () => {
        volte += 1;
        // La prima lettura e i due tentativi automatici falliscono; il "Riprova" va.
        return volte <= 3
          ? { data: null, error: { message: 'TypeError: Network request failed' } }
          : { data: [prenotata], error: null };
      },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    // Prima dell'errore la lettura riprova da sola (riprovaSeServe): due attese brevi.
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Riprova' }, { timeout: 8000 }),
    );
    expect(await screen.findByRole('header', { name: 'Ci vediamo domani.' })).toBeTruthy();
  }, 15000);

  it('un id che non è un uuid riporta al passo 1', async () => {
    parametri({ id: "1' or '1'='1" });
    const { Contenitore } = prepara();
    await render(<Confermato />, { wrapper: Contenitore });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/prenota'));
  });

  it('al confine del limite (modificabile_fino adesso) si può ancora spostare, come sul server', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [{ ...prenotata, modificabile_fino: '2026-12-09T10:00:00+00:00' }],
        error: null,
      },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    expect(await screen.findByLabelText('Disdici o sposta: fino a 3 ore prima')).toBeTruthy();
  });

  it('oltre il limite offre di chiamare il salone', async () => {
    const apri = jest.spyOn(ReactNative.Linking, 'openURL').mockResolvedValue(undefined);
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [{ ...prenotata, modificabile_fino: '2026-12-09T09:00:00+00:00' }],
        error: null,
      },
      impostazioni_salone: {
        data: {
          fuso_orario: 'Europe/Rome',
          giorni_prenotabili: 60,
          ore_limite_modifica: 3,
          telefono: '+390984123456',
        },
        error: null,
      },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Chiama il salone' }));
    expect(apri).toHaveBeenCalledWith('tel:+390984123456');
  });

  it('un appuntamento già finito non si conferma più', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          { ...prenotata, inizio: '2026-12-08T09:00:00+00:00', fine: '2026-12-08T09:20:00+00:00' },
        ],
        error: null,
      },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    expect(await screen.findByRole('header', { name: 'È già passato.' })).toBeTruthy();
    expect(screen.queryByTestId('icona-spunta')).toBeNull();
  });

  it('con una cache vecchia senza il nuovo appuntamento aspetta la rilettura, mai "Non la trovo."', async () => {
    parametri({ id: ID });
    const { Contenitore, client } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    client.setQueryData(['appuntamenti', 'miei', 'u1'], []);
    await render(<Confermato />, { wrapper: Contenitore });
    expect(screen.queryByRole('header', { name: 'Appuntamento non trovato.' })).toBeNull();
    expect(await screen.findByRole('header', { name: 'Ci vediamo domani.' })).toBeTruthy();
  });

  it('"Fine" toccato due volte naviga una volta sola', async () => {
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    const fine = await screen.findByRole('button', { name: 'Fine, torna alla Home' });
    await fireEvent.press(fine);
    await fireEvent.press(fine);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('il tasto indietro di Android porta alla Home, non al passo 2', async () => {
    const ascolta = jest.spyOn(ReactNative.BackHandler, 'addEventListener');
    parametri({ id: ID });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [prenotata], error: null },
    });
    await render(<Confermato />, { wrapper: Contenitore });
    await screen.findByRole('header', { name: 'Ci vediamo domani.' });
    const chiamata = ascolta.mock.calls.find(([evento]) => evento === 'hardwareBackPress');
    expect(chiamata).toBeDefined();
    const gestore = chiamata?.[1] as () => boolean;
    let gestito = false;
    await act(async () => {
      gestito = gestore();
    });
    expect(gestito).toBe(true);
    expect(router.navigate).toHaveBeenCalledWith('/');
  });

  it('dopo "Conferma" nel passo 2 il nuovo appuntamento è subito nella cache, da rileggere', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: LUIGI });
    let prenotato = false;
    const { Contenitore, client } = prepara({
      appuntamenti: () => {
        prenotato = true;
        return { data: { id: ID }, error: null };
      },
      'rpc:miei_appuntamenti': () =>
        prenotato
          ? { data: null, error: { message: 'TypeError: Network request failed' } }
          : { data: [], error: null },
    });
    // Il passo 1 ha già letto gli appuntamenti del cliente.
    client.setQueryData(['appuntamenti', 'miei', 'u1'], []);
    await render(<Orario />, { wrapper: Contenitore });
    await fireEvent.press(
      await screen.findByRole('radio', { name: 'Giovedì 10 dicembre, 17:30, libero' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Conferma' }));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/prenota/confermato',
        params: { id: ID },
      }),
    );
    const chiave = ['appuntamenti', 'miei', 'u1'];
    const miei = client.getQueryData<{ id: string; prezzoCentesimi: number }[]>(chiave);
    expect(miei?.map((a) => [a.id, a.prezzoCentesimi])).toEqual([[ID, 2200]]);
    expect(client.getQueryState(chiave)?.isInvalidated).toBe(true);
  });
});
