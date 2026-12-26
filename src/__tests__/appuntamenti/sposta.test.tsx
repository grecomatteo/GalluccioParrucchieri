// Spostare e riprenotare (PR 9): il passo 2 da solo con "Stai spostando", la conferma oro dello
// spostamento e i pulsanti "Sposta" e "Riprenota" del dettaglio. Stesso client finto delle altre
// schermate: le regole vere le controlla il database (test pgTAP di sposta_appuntamento).
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Risposta } from '@/aiuti-test/client-supabase-finto';
import Prenota from '@/app/(cliente)/prenota/index';
import Orario from '@/app/(cliente)/prenota/orario';
import Appuntamento from '@/app/appuntamenti/[id]';
import Sposta from '@/app/appuntamenti/sposta';
import Spostato from '@/app/appuntamenti/spostato';
import { daRigaMiei } from '@/lib/appuntamenti';
import { creaClientDati } from '@/lib/dati/client';
import { mostraInPrimoPiano } from '@/lib/notifiche/tipi';
import { supabase } from '@/lib/supabase';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    setParams: jest.fn(),
    dismissTo: jest.fn(),
    dismissAll: jest.fn(),
    canDismiss: jest.fn(() => true),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: jest.fn(() => ({})),
  useIsFocused: jest.fn(() => true),
  // Il blocco dell'uscita durante l'invio: restituisce la funzione che lo toglie.
  usePreventRemove: jest.fn(() => jest.fn()),
  useFocusEffect: (effetto: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effetto, [effetto]),
  useRouter: () => jest.requireMock('expo-router').router,
  navigazione: { setParams: jest.fn(), getParent: () => undefined },
  useNavigation: () => jest.requireMock('expo-router').navigazione,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({ sessione: { user: { id: 'u1' } }, caricamento: false, configurato: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/calendario', () => ({
  ...jest.requireActual('@/lib/calendario/evento'),
  aggiungiAlCalendario: jest.fn(async () => 'fatto'),
}));
// Mercoledì 9 dicembre 2026, 11:00 a Roma.
jest.mock('@/lib/orologio', () => ({
  ...jest.requireActual('@/lib/orologio'),
  adessoServer: () => new Date('2026-12-09T10:00:00Z'),
}));

const S_SFUMATURA = '11111111-1111-4111-8111-111111111111';
const S_SPENTO = '33333333-3333-4333-8333-333333333333';
const LUIGI = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DARIO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const VECCHIO = 'c0000000-0000-4000-8000-000000000001';
const NUOVO = 'c0000000-0000-4000-8000-000000000002';
const PASSATO = 'c0000000-0000-4000-8000-000000000003';

const servizi = [
  {
    id: S_SFUMATURA,
    nome: 'Sfumatura',
    descrizione: '',
    durata_minuti: 40,
    prezzo_centesimi: 2200,
  },
];
const barbieri = [
  { id: LUIGI, nome: 'Luigi', specialita: '', foto_percorso: null },
  { id: DARIO, nome: 'Dario', specialita: '', foto_percorso: null },
];
const barbieriServizi = [
  { barbiere_id: LUIGI, servizio_id: S_SFUMATURA },
  { barbiere_id: DARIO, servizio_id: S_SFUMATURA },
];
const orari = [
  { barbiere_id: LUIGI, inizio: '2026-12-10T08:30:00+00:00' },
  // L'orario dell'appuntamento da spostare: libero perché si legge "ignorandolo".
  { barbiere_id: LUIGI, inizio: '2026-12-10T16:30:00+00:00' },
  { barbiere_id: DARIO, inizio: '2026-12-10T16:30:00+00:00' },
];

function riga(extra: Record<string, unknown> = {}) {
  return {
    id: VECCHIO,
    inizio: '2026-12-10T16:30:00+00:00',
    fine: '2026-12-10T17:10:00+00:00',
    stato: 'prenotato',
    motivo_annullamento: null,
    sostituisce_id: null,
    prezzo_centesimi: 2000,
    servizio_id: S_SFUMATURA,
    servizio_nome: 'Sfumatura',
    servizio_attivo: true,
    barbiere_id: LUIGI,
    barbiere_nome: 'Luigi',
    barbiere_attivo: true,
    modificabile_fino: '2026-12-10T13:30:00+00:00',
    ...extra,
  };
}

function risposte(sovrascrivi: Record<string, Risposta> = {}) {
  return {
    servizi: { data: servizi, error: null },
    barbieri: { data: barbieri, error: null },
    barbieri_servizi: { data: barbieriServizi, error: null },
    impostazioni_salone: {
      data: { fuso_orario: 'Europe/Rome', giorni_prenotabili: 60, ore_limite_modifica: 3 },
      error: null,
    },
    'rpc:orari_salone': { data: [], error: null },
    'rpc:miei_appuntamenti': { data: [riga()], error: null },
    'rpc:orari_liberi': (r: { valori?: Record<string, unknown> }) => ({
      data: orari.filter((o) => !r.valori?.barbiere || o.barbiere_id === r.valori.barbiere),
      error: null,
    }),
    'rpc:primi_posti_liberi': (r: { valori?: Record<string, unknown> }) => ({
      data: orari
        .filter((o) => !r.valori?.barbiere || o.barbiere_id === r.valori.barbiere)
        .slice(0, 1),
      error: null,
    }),
    'rpc:sposta_appuntamento': { data: NUOVO, error: null },
    ...sovrascrivi,
  } as Record<string, Risposta>;
}

const clientiAperti: QueryClient[] = [];

function prepara(sovrascrivi?: Record<string, Risposta>) {
  const finto = clientFinto(risposte(sovrascrivi));
  jest.mocked(supabase).mockReturnValue(finto.client);
  const client = creaClientDati();
  const vere = client.getDefaultOptions();
  client.setDefaultOptions({
    queries: { ...vere.queries, retry: false },
    mutations: { ...vere.mutations, retry: false },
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
afterEach(() => {
  for (const c of clientiAperti.splice(0)) c.clear();
  jest.restoreAllMocks();
});

const orarioNuovo = 'Giovedì 10 dicembre, 9:30, libero';
const orarioVecchio = 'Giovedì 10 dicembre, 17:30, libero';

describe('spostare', () => {
  it('dice cosa sta spostando, legge gli orari ignorando il vecchio e sposta', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore, chiamate } = prepara();
    await render(<Sposta />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Stai spostando l’appuntamento di giovedì 10 dicembre alle 17:30 con Luigi.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Sposta')).toBeTruthy();
    // Niente "Passo 2 di 3": lo spostamento non è un percorso di tre passi.
    expect(screen.queryByText('Passo 2 di 3')).toBeNull();
    const lettura = chiamate.find((c) => c.tabella === 'rpc:orari_liberi');
    expect(lettura?.argomenti[0]).toMatchObject({ ignora: VECCHIO, barbiere: LUIGI });

    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/appuntamenti/spostato',
        params: { id: NUOVO, da: VECCHIO },
      }),
    );
    const sposta = chiamate.find((c) => c.tabella === 'rpc:sposta_appuntamento');
    expect(sposta?.argomenti[0]).toEqual({
      appuntamento_id: VECCHIO,
      nuovo_inizio: '2026-12-10T08:30:00.000Z',
      nuovo_barbiere: LUIGI,
    });
    // L'esito si è visto: la notifica "spostata" (id del nuovo) con l'app aperta non lo ripete.
    expect(mostraInPrimoPiano({ tipo: 'spostata', appuntamento_id: NUOVO })).toBe(false);
    // Dopo lo spostamento il passo non rilegge più gli orari "ignorando" il vecchio, ormai
    // annullato: il server le rifiuterebbe (report di prova 0.2.0, P8). Il segnale che le
    // riletture dopo la modifica sono partite è la nuova lettura degli appuntamenti.
    const dopo = chiamate.indexOf(sposta!);
    await waitFor(() =>
      expect(chiamate.slice(dopo).some((c) => c.tabella === 'rpc:miei_appuntamenti')).toBe(true),
    );
    const conIlVecchio = chiamate
      .slice(dopo)
      .filter(
        (c) =>
          (c.tabella === 'rpc:orari_liberi' || c.tabella === 'rpc:primi_posti_liberi') &&
          (c.argomenti[0] as { ignora?: string } | undefined)?.ignora === VECCHIO,
      );
    expect(conIlVecchio).toEqual([]);
  });

  it('il proprio orario con lo stesso barbiere non si mostra: il primo posto è quello dopo', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      // Il primo posto di Luigi sarebbe proprio l'orario di adesso.
      'rpc:primi_posti_liberi': {
        data: [{ barbiere_id: LUIGI, inizio: '2026-12-10T16:30:00+00:00' }],
        error: null,
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    expect(await screen.findByRole('radio', { name: orarioNuovo })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: orarioVecchio })).toBeNull();
    // Il riquadro c'è lo stesso: giorni e orari non salgono a fine caricamento (0.3.0-P25).
    expect(screen.getByText(/Primo posto libero/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Prendilo: Luigi, .*17:30/ })).toBeNull();
  });

  it('si apre sul giorno dell’appuntamento, non sul primo giorno libero (prova 0.2.0, P14)', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      // L'appuntamento è venerdì 11; giovedì 10 è il primo giorno con orari liberi.
      'rpc:miei_appuntamenti': {
        data: [riga({ inizio: '2026-12-11T16:30:00+00:00', fine: '2026-12-11T17:10:00+00:00' })],
        error: null,
      },
      'rpc:orari_liberi': {
        data: [
          { barbiere_id: LUIGI, inizio: '2026-12-10T08:30:00+00:00' },
          { barbiere_id: LUIGI, inizio: '2026-12-11T08:00:00+00:00' },
        ],
        error: null,
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    expect(
      await screen.findByRole('radio', { name: 'Venerdì 11 dicembre, 9:00, libero' }),
    ).toBeTruthy();
    expect(screen.queryByRole('radio', { name: orarioNuovo })).toBeNull();
  });

  it('con l’appuntamento fra un mese legge i blocchi fino a lui e lì resta', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore, chiamate } = prepara({
      // Venerdì 8 gennaio: nel terzo blocco di 14 giorni (9 dicembre, 22 dicembre, 4 gennaio).
      'rpc:miei_appuntamenti': {
        data: [riga({ inizio: '2027-01-08T16:30:00+00:00', fine: '2027-01-08T17:10:00+00:00' })],
        error: null,
      },
      'rpc:orari_liberi': (r: { valori?: Record<string, unknown> }) => {
        const dal = r.valori?.dal as string | undefined;
        if (!dal)
          return {
            data: [{ barbiere_id: LUIGI, inizio: '2026-12-10T08:30:00+00:00' }],
            error: null,
          };
        // Il blocco dal 4 gennaio comprende l'8.
        if (dal >= '2027-01-01')
          return {
            data: [{ barbiere_id: LUIGI, inizio: '2027-01-08T08:00:00+00:00' }],
            error: null,
          };
        return { data: [], error: null };
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    expect(
      await screen.findByRole('radio', { name: 'Venerdì 8 gennaio, 9:00, libero' }),
    ).toBeTruthy();
    expect(screen.queryByRole('radio', { name: orarioNuovo })).toBeNull();
    // Tre blocchi letti, non di più.
    expect(chiamate.filter((c) => c.tabella === 'rpc:orari_liberi')).toHaveLength(3);
  });

  it('dopo lo spostamento riuscito non torna anche al dettaglio del vecchio', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara();
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    // La rilettura dopo lo spostamento trova il vecchio annullato: la schermata resta ferma.
    await new Promise((r) => setTimeout(r, 50));
    expect(router.dismissTo).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).toHaveBeenCalledWith('/appuntamenti');
  });

  it('con "Chiunque" sposta sul primo barbiere libero a quell’ora', async () => {
    parametri({ id: VECCHIO, barbiere: 'chiunque' });
    const { Contenitore, chiamate } = prepara();
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByText('Scegli tu giorno e ora'));
    await fireEvent.press(await screen.findByRole('radio', { name: orarioVecchio }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    // Alle 17:30 Luigi è l'orario di adesso: resta Dario.
    const sposta = chiamate.find((c) => c.tabella === 'rpc:sposta_appuntamento');
    expect(sposta?.argomenti[0]).toMatchObject({ nuovo_barbiere: DARIO });
  });

  it('troppe modifiche: il pannello lo dice e si resta qui', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      'rpc:sposta_appuntamento': {
        data: null,
        error: { code: 'P0001', hint: 'troppe_modifiche', message: 'x' },
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    expect(await screen.findByText('Troppe modifiche oggi')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ho capito' }));
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('un altro appuntamento a quell’ora: "Vedi l’appuntamento" apre quello, non il vecchio', async () => {
    parametri({ id: VECCHIO });
    const ALTRO = 'c0000000-0000-4000-8000-000000000009';
    const { Contenitore } = prepara({
      // La barba delle 9:30 tocca il nuovo orario; il vecchio (17:30) non conta.
      'rpc:miei_appuntamenti': {
        data: [
          riga(),
          riga({
            id: ALTRO,
            inizio: '2026-12-10T08:30:00+00:00',
            fine: '2026-12-10T08:50:00+00:00',
            servizio_id: 'b0000000-0000-4000-8000-000000000099',
            servizio_nome: 'Barba',
          }),
        ],
        error: null,
      },
      'rpc:sposta_appuntamento': {
        data: null,
        error: {
          code: '23P01',
          message: 'violates exclusion constraint "niente_sovrapposizioni_cliente"',
        },
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    expect(await screen.findByText('Hai già un appuntamento a quell’ora')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Vedi l’appuntamento' }));
    expect(router.push).toHaveBeenCalledWith(`/appuntamenti/${ALTRO}`);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('spostando, se non si trova quello che si sovrappone non c’è "Vedi": si resta a spostare', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      'rpc:sposta_appuntamento': {
        data: null,
        error: {
          code: '23P01',
          message: 'violates exclusion constraint "niente_sovrapposizioni_cliente"',
        },
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    expect(await screen.findByText('Hai già un appuntamento a quell’ora')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('vedi-appuntamento')).toBeNull());
    expect(screen.queryByRole('button', { name: 'I tuoi appuntamenti' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ho capito' }));
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('la stessa schermata con un altro id riparte da capo: sposta quello nuovo', async () => {
    const ALTRO = 'c0000000-0000-4000-8000-000000000009';
    parametri({ id: VECCHIO });
    const { Contenitore, chiamate } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          riga(),
          riga({
            id: ALTRO,
            inizio: '2026-12-12T09:00:00+00:00',
            fine: '2026-12-12T09:40:00+00:00',
          }),
        ],
        error: null,
      },
    });
    const schermata = await render(<Sposta />, { wrapper: Contenitore });
    expect(await screen.findByText(/giovedì 10 dicembre alle 17:30/)).toBeTruthy();
    parametri({ id: ALTRO });
    await schermata.rerender(<Sposta />);
    expect(await screen.findByText(/sabato 12 dicembre alle 10:00/)).toBeTruthy();
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    await waitFor(() =>
      expect(
        chiamate.find((c) => c.tabella === 'rpc:sposta_appuntamento')?.argomenti[0],
      ).toMatchObject({
        appuntamento_id: ALTRO,
      }),
    );
  });

  it('la card della Home passa al nuovo orario anche se la rilettura fallisce', async () => {
    parametri({ id: VECCHIO });
    let letture = 0;
    const { Contenitore, client } = prepara({
      'rpc:miei_appuntamenti': () => {
        letture += 1;
        return letture === 1
          ? { data: [riga()], error: null }
          : { data: null, error: { code: 'P0001', message: 'giù' } };
      },
    });
    client.setQueryData(['appuntamenti', 'prossimo', 'u1'], { id: VECCHIO });
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(
      client.getQueryData<{ id: string; inizio: Date }>(['appuntamenti', 'prossimo', 'u1']),
    ).toMatchObject({ id: NUOVO, inizio: new Date('2026-12-10T08:30:00Z') });
  });

  it('cambiare barbiere resta nei parametri della schermata', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara();
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: 'Dario' }));
    const { navigazione } = jest.requireMock<{ navigazione: { setParams: jest.Mock } }>(
      'expo-router',
    );
    expect(navigazione.setParams).toHaveBeenCalledWith({ barbiere: DARIO });
  });

  it('orario preso a metà: il pannello lo dice e il vecchio resta prenotato', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore, client } = prepara({
      'rpc:sposta_appuntamento': {
        data: null,
        error: {
          code: '23P01',
          message: 'conflicting key value violates exclusion constraint "niente_sovrapposizioni"',
        },
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    expect(await screen.findByText('Questo orario è appena stato preso')).toBeTruthy();
    const cache = client.getQueryData<{ id: string; stato: string }[]>([
      'appuntamenti',
      'miei',
      'u1',
    ]);
    expect(cache?.find((a) => a.id === VECCHIO)?.stato).toBe('prenotato');
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('oltre il limite secondo il server: si torna al dettaglio, che mostra i contatti', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      'rpc:sposta_appuntamento': {
        data: null,
        error: { code: 'P0001', hint: 'oltre_limite', message: 'x' },
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Ho capito' }));
    expect(router.dismissTo).toHaveBeenCalledWith(`/appuntamenti/${VECCHIO}`);
  });

  it('risposta persa ma spostamento fatto: è un successo', async () => {
    parametri({ id: VECCHIO });
    let letture = 0;
    const { Contenitore } = prepara({
      'rpc:sposta_appuntamento': {
        data: null,
        error: { message: 'TypeError: Network request failed' },
      },
      'rpc:miei_appuntamenti': () => {
        letture += 1;
        return letture === 1
          ? { data: [riga()], error: null }
          : {
              data: [
                riga({ stato: 'annullato', motivo_annullamento: 'spostato' }),
                riga({ id: NUOVO, inizio: '2026-12-10T08:30:00+00:00', sostituisce_id: VECCHIO }),
              ],
              error: null,
            };
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('radio', { name: orarioNuovo }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sposta' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/appuntamenti/spostato',
        params: { id: NUOVO, da: VECCHIO },
      }),
    );
  });

  it('un appuntamento oltre il limite, annullato o altrui riporta al dettaglio', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [riga({ modificabile_fino: '2026-12-09T09:00:00+00:00' })],
        error: null,
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith(`/appuntamenti/${VECCHIO}`));
    expect(router.dismissTo).toHaveBeenCalledTimes(1);
  });

  it('con la cache vecchia aspetta la rilettura: annullato nel frattempo dal salone, al dettaglio', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore, client } = prepara({
      'rpc:miei_appuntamenti': {
        data: [riga({ stato: 'annullato', motivo_annullamento: 'annullato_salone' })],
        error: null,
      },
    });
    // In cache ancora prenotato, ma vecchia (invalidata al ritorno in primo piano).
    client.setQueryData(['appuntamenti', 'miei', 'u1'], [daRigaMiei(riga() as never)]);
    await client.invalidateQueries({ queryKey: ['appuntamenti'], refetchType: 'none' });
    await render(<Sposta />, { wrapper: Contenitore });
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith(`/appuntamenti/${VECCHIO}`));
    expect(screen.queryByText(/Stai spostando/)).toBeNull();
  });

  it('un id manomesso torna all’elenco', async () => {
    parametri({ id: 'non-un-uuid' });
    const { Contenitore } = prepara();
    await render(<Sposta />, { wrapper: Contenitore });
    expect(router.replace).toHaveBeenCalledWith('/appuntamenti');
  });
});

describe('conferma dello spostamento', () => {
  it('dice dov’era, il prezzo cambiato e "Fine" torna agli appuntamenti', async () => {
    parametri({ id: NUOVO, da: VECCHIO });
    const carta = {
      numero: 1,
      timbri: 8,
      timbri_totali: 10,
      sconto_percento: 20,
      premio_testo: 'su un prodotto',
      premi_pronti: [],
      timbri_ricevuti: 8,
    };
    const { client, Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          riga({ stato: 'annullato', motivo_annullamento: 'spostato' }),
          riga({
            id: NUOVO,
            inizio: '2026-12-10T08:30:00+00:00',
            fine: '2026-12-10T09:10:00+00:00',
            sostituisce_id: VECCHIO,
            prezzo_centesimi: 2200,
            modificabile_fino: '2026-12-10T05:30:00+00:00',
          }),
        ],
        error: null,
      },
      'rpc:mia_carta': { data: carta, error: null },
    });
    await render(<Spostato />, { wrapper: Contenitore });
    expect(await screen.findByRole('image', { name: 'Spostamento confermato' })).toBeTruthy();
    expect(screen.getByTestId('conferma-spostato')).toHaveTextContent(
      'Spostato da giovedì 10 dicembre alle 17:30. Il prezzo ora è 22 €. Se l’avevi nel calendario, togli l’evento vecchio.',
    );
    // I timbri si dicono prenotando: uno spostamento non ne aggiunge.
    await waitFor(() => expect(client.getQueryState(['carta', 'u1'])?.status).toBe('success'));
    expect(screen.queryByTestId('conferma-carta')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Fine, torna ai tuoi appuntamenti' }));
    expect(router.dismissTo).toHaveBeenCalledWith('/appuntamenti');
  });

  it('con lo stesso prezzo non parla di prezzo', async () => {
    parametri({ id: NUOVO, da: VECCHIO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          riga({ stato: 'annullato', motivo_annullamento: 'spostato' }),
          riga({
            id: NUOVO,
            inizio: '2026-12-10T08:30:00+00:00',
            fine: '2026-12-10T09:10:00+00:00',
            sostituisce_id: VECCHIO,
          }),
        ],
        error: null,
      },
    });
    await render(<Spostato />, { wrapper: Contenitore });
    expect(await screen.findByTestId('conferma-spostato')).not.toHaveTextContent(/prezzo/);
  });

  it('un `da` che il nuovo non sostituisce (indirizzo manomesso) non dice "Spostato da"', async () => {
    parametri({ id: NUOVO, da: PASSATO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          riga({ id: PASSATO, stato: 'svolto', modificabile_fino: null }),
          riga({
            id: NUOVO,
            inizio: '2026-12-10T08:30:00+00:00',
            fine: '2026-12-10T09:10:00+00:00',
            sostituisce_id: VECCHIO,
          }),
        ],
        error: null,
      },
    });
    await render(<Spostato />, { wrapper: Contenitore });
    expect(await screen.findByRole('image', { name: 'Spostamento confermato' })).toBeTruthy();
    expect(screen.queryByTestId('conferma-spostato')).toBeNull();
    expect(screen.queryByText(/Spostato da/)).toBeNull();
  });
});

describe('dettaglio: Sposta e Riprenota', () => {
  it('"Sposta" apre lo spostamento di quell’appuntamento', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara();
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Sposta l’appuntamento' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/appuntamenti/sposta',
      params: { id: VECCHIO },
    });
    expect(screen.getByTestId('disdici')).toBeTruthy();
  });

  it('con il servizio spento non si sposta, si disdice', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [riga({ servizio_attivo: false })], error: null },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByTestId('disdici')).toBeTruthy();
    expect(screen.queryByTestId('sposta')).toBeNull();
  });

  const passato = {
    id: PASSATO,
    inizio: '2026-11-20T16:30:00+00:00',
    fine: '2026-11-20T17:10:00+00:00',
    stato: 'svolto',
    modificabile_fino: null,
  };

  it('"Riprenota" da un passato va al passo 2 con servizio e barbiere', async () => {
    parametri({ id: PASSATO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [riga(passato)], error: null },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Riprenota' }));
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/prenota/orario',
      params: { servizio: S_SFUMATURA, barbiere: LUIGI },
    });
  });

  it('"Riprenota" con il servizio spento va al passo 1', async () => {
    parametri({ id: PASSATO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [riga({ ...passato, servizio_attivo: false })],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Riprenota' }));
    expect(router.navigate).toHaveBeenCalledWith('/prenota');
  });

  it('"Riprenota" con lo stesso servizio già in programma va al passo 1, che lo segna', async () => {
    parametri({ id: PASSATO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': { data: [riga(passato), riga()], error: null },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Riprenota' }));
    expect(router.navigate).toHaveBeenCalledWith('/prenota');
  });

  it('un altro servizio in programma non blocca "Riprenota"', async () => {
    parametri({ id: PASSATO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [riga(passato), riga({ servizio_id: S_SPENTO })],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await fireEvent.press(await screen.findByRole('button', { name: 'Riprenota' }));
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/prenota/orario',
      params: { servizio: S_SFUMATURA, barbiere: LUIGI },
    });
  });

  it('anche uno concluso (finito, non ancora segnato dal salone) si riprenota', async () => {
    parametri({ id: PASSATO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [
          riga({ ...passato, stato: 'prenotato', modificabile_fino: '2026-11-20T13:30:00+00:00' }),
        ],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    expect(await screen.findByTestId('stato')).toHaveTextContent('Concluso');
    expect(screen.getByTestId('riprenota')).toBeTruthy();
  });

  it('il vecchio di uno spostamento non si riprenota', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      'rpc:miei_appuntamenti': {
        data: [riga({ stato: 'annullato', motivo_annullamento: 'spostato' })],
        error: null,
      },
    });
    await render(<Appuntamento />, { wrapper: Contenitore });
    await screen.findByTestId('stato');
    expect(screen.queryByTestId('riprenota')).toBeNull();
  });
});

// Un barbiere disattivato resta in `barbieri_servizi` (la RLS lo lascia leggere a tutti): solo il
// filtro su `barbieri.attivo` della lettura lo toglie. Qui il server finto lo applica se c'è.
const SPENTO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const S_SOLO_SPENTO = '22222222-2222-4222-8222-222222222222';
function conDisattivato() {
  return {
    servizi: {
      data: [
        ...servizi,
        {
          id: S_SOLO_SPENTO,
          nome: 'Colore',
          descrizione: '',
          durata_minuti: 60,
          prezzo_centesimi: 4000,
        },
      ],
      error: null,
    },
    barbieri_servizi: (r: { filtri?: [string, unknown][] }) => {
      const tutte = [
        ...barbieriServizi,
        { barbiere_id: SPENTO, servizio_id: S_SFUMATURA },
        { barbiere_id: SPENTO, servizio_id: S_SOLO_SPENTO },
      ];
      const soloAttivi = r.filtri?.some(([c, v]) => c === 'barbieri.attivo' && v === true);
      return {
        data: soloAttivi ? tutte.filter((b) => b.barbiere_id !== SPENTO) : tutte,
        error: null,
      };
    },
  } as Record<string, Risposta>;
}

describe('barbiere disattivato', () => {
  it('"Riprenota" con il barbiere disattivato: vale "Chiunque" e lo dice', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: SPENTO });
    const { Contenitore } = prepara(conDisattivato());
    await render(<Orario />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Il barbiere di prima non è disponibile per questo servizio: scegline un altro o Chiunque.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Chiunque' })).toBeChecked();
    expect(screen.queryByText(/Nessun posto libero/)).toBeNull();
  });

  it('passo 1: un servizio fatto solo da un barbiere disattivato non si mostra', async () => {
    const { Contenitore } = prepara({
      ...conDisattivato(),
      'rpc:miei_appuntamenti': { data: [], error: null },
    });
    await render(<Prenota />, { wrapper: Contenitore });
    expect(await screen.findByRole('radio', { name: /^Sfumatura/ })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /^Colore/ })).toBeNull();
  });

  it('passo 2 con un servizio fatto solo da un disattivato: si torna al passo 1', async () => {
    parametri({ servizio: S_SOLO_SPENTO, barbiere: 'chiunque' });
    const { Contenitore } = prepara(conDisattivato());
    await render(<Orario />, { wrapper: Contenitore });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/prenota'));
  });

  it('spostando, un altro barbiere nell’indirizzo che non fa il servizio non parla del barbiere dell’appuntamento', async () => {
    parametri({ id: VECCHIO, barbiere: SPENTO });
    const { Contenitore } = prepara(conDisattivato());
    await render(<Sposta />, { wrapper: Contenitore });
    expect(await screen.findByText(/Stai spostando/)).toBeTruthy();
    expect(await screen.findByRole('radio', { name: 'Chiunque' })).toBeChecked();
    expect(screen.queryByText(/non fa più questo servizio/)).toBeNull();
  });

  it('spostando, se il barbiere dell’appuntamento è disattivato lo dice', async () => {
    parametri({ id: VECCHIO });
    const { Contenitore } = prepara({
      ...conDisattivato(),
      'rpc:miei_appuntamenti': {
        data: [riga({ barbiere_id: SPENTO, barbiere_nome: 'Gino', barbiere_attivo: false })],
        error: null,
      },
    });
    await render(<Sposta />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Gino non fa più questo servizio: scegli un altro barbiere o Chiunque.',
      ),
    ).toBeTruthy();
  });
});

describe('riprenotare con un barbiere che non c’è più', () => {
  it('il passo 2 vale "Chiunque" e lo dice', async () => {
    parametri({ servizio: S_SFUMATURA, barbiere: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' });
    const { Contenitore } = prepara();
    await render(<Orario />, { wrapper: Contenitore });
    expect(
      await screen.findByText(
        'Il barbiere di prima non è disponibile per questo servizio: scegline un altro o Chiunque.',
      ),
    ).toBeTruthy();
  });
});
